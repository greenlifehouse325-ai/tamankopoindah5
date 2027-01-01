use std::collections::HashMap;
use std::net::{IpAddr, SocketAddr};
use std::str::FromStr;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use axum::extract::ConnectInfo;
use http::HeaderMap;

const SHARD_COUNT: usize = 64;
const SHARD_MAX_BUCKETS: usize = 1_024;
#[cfg(test)]
const MAX_BUCKETS: usize = SHARD_COUNT * SHARD_MAX_BUCKETS;
const MAX_PRUNE_INTERVAL: Duration = Duration::from_secs(1);

#[derive(Clone)]
pub struct RateLimiter {
    max_requests: u32,
    window: Duration,
    prune_interval: Duration,
    shards: Arc<Vec<Mutex<ShardState>>>,
}

struct ShardState {
    buckets: HashMap<String, WindowBucket>,
    last_prune: Instant,
}

struct WindowBucket {
    count: u32,
    window_start: Instant,
}

impl RateLimiter {
    #[must_use]
    pub fn new(max_requests: u32, window: Duration) -> Self {
        let now = Instant::now();
        let mut shards = Vec::with_capacity(SHARD_COUNT);
        for _ in 0..SHARD_COUNT {
            shards.push(Mutex::new(ShardState {
                buckets: HashMap::new(),
                last_prune: now,
            }));
        }
        Self {
            max_requests,
            window,
            prune_interval: window.min(MAX_PRUNE_INTERVAL),
            shards: Arc::new(shards),
        }
    }

    /// Returns `true` when the request is allowed, `false` when the client exceeded the quota.
    /// Sharded across 64 independent locks with throttled expiry pruning to prevent lock
    /// contention and O(N) scan collapse under rotating-IP floods.
    #[must_use]
    pub fn check(&self, key: &str) -> bool {
        self.check_retry_after(key).is_ok()
    }

    /// Returns `Ok(())` when allowed, or `Err(wait)` indicating when the caller may retry.
    pub fn check_retry_after(&self, key: &str) -> Result<(), Duration> {
        let now = Instant::now();
        let shard_idx = shard_index(key);
        let Ok(mut shard) = self.shards[shard_idx].lock() else {
            // Fail closed on lock poison so rate limiting cannot be bypassed.
            return Err(self.window);
        };

        let mut pruned = false;
        if shard.buckets.len() > SHARD_MAX_BUCKETS / 2
            && now.duration_since(shard.last_prune) >= self.prune_interval
        {
            let window = self.window;
            shard
                .buckets
                .retain(|_, bucket| now.duration_since(bucket.window_start) < window);
            shard.last_prune = now;
            pruned = true;
        }

        // Fast zero-allocation path for existing keys.
        if let Some(bucket) = shard.buckets.get_mut(key) {
            let elapsed = now.duration_since(bucket.window_start);
            if elapsed >= self.window {
                bucket.count = 0;
                bucket.window_start = now;
            }
            if bucket.count >= self.max_requests {
                let remaining = self.window.saturating_sub(elapsed);
                return Err(remaining.max(Duration::from_secs(1)));
            }
            bucket.count += 1;
            return Ok(());
        }

        if shard.buckets.len() >= SHARD_MAX_BUCKETS {
            if !pruned {
                let window = self.window;
                shard
                    .buckets
                    .retain(|_, bucket| now.duration_since(bucket.window_start) < window);
                shard.last_prune = now;
            }
            if shard.buckets.len() >= SHARD_MAX_BUCKETS {
                // Fail closed on the saturated shard to keep memory strictly bounded.
                return Err(self.window);
            }
        }

        shard.buckets.insert(
            key.to_owned(),
            WindowBucket {
                count: 1,
                window_start: now,
            },
        );
        Ok(())
    }
}

fn shard_index(key: &str) -> usize {
    // Fast FNV-1a 64-bit hash to distribute keys uniformly across power-of-two shards.
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for byte in key.as_bytes() {
        hash ^= u64::from(*byte);
        hash = hash.wrapping_mul(0x0100_0000_01b3);
    }
    (hash as usize) & (SHARD_COUNT - 1)
}

fn parse_valid_ip(raw: &str) -> Option<IpAddr> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 64 {
        return None;
    }
    IpAddr::from_str(trimmed).ok()
}

fn is_internal_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let [a, b, ..] = v4.octets();
            // RFC 6598 Shared Address Space (100.64.0.0/10) used by Railway/Carrier proxy meshes.
            let is_cgnat = a == 100 && (b & 0b1100_0000) == 0b0100_0000;
            v4.is_private()
                || v4.is_loopback()
                || v4.is_link_local()
                || v4.is_unspecified()
                || v4.is_broadcast()
                || is_cgnat
        }
        IpAddr::V6(v6) => {
            if let Some(mapped) = v6.to_ipv4_mapped() {
                return is_internal_ip(IpAddr::V4(mapped));
            }
            let first = v6.segments()[0];
            v6.is_loopback()
                || v6.is_unspecified()
                || (first & 0xfe00) == 0xfc00
                || (first & 0xffc0) == 0xfe80
        }
    }
}

/// Extract a validated client IP key safely using explicit trusted proxy header configuration.
/// Only honors proxy headers when `trust_proxy` is enabled.
#[must_use]
pub fn client_ip_key_with_header(
    headers: &HeaderMap,
    connect_info: Option<&ConnectInfo<SocketAddr>>,
    trust_proxy: bool,
    proxy_header: &str,
) -> String {
    if trust_proxy {
        let mode = proxy_header.trim().to_ascii_lowercase();
        if mode == "cf-connecting-ip" {
            if let Some(ip) = headers
                .get("cf-connecting-ip")
                .and_then(|v| v.to_str().ok())
                .and_then(parse_valid_ip)
            {
                return ip.to_string();
            }
            return connect_info
                .map(|ci| ci.0.ip().to_string())
                .unwrap_or_else(|| "local".to_owned());
        } else if mode == "x-real-ip" {
            if let Some(ip) = headers
                .get("x-real-ip")
                .and_then(|v| v.to_str().ok())
                .and_then(parse_valid_ip)
            {
                return ip.to_string();
            }
            return connect_info
                .map(|ci| ci.0.ip().to_string())
                .unwrap_or_else(|| "local".to_owned());
        }
        let xff_values: Vec<&http::HeaderValue> =
            headers.get_all("x-forwarded-for").iter().collect();
        if !xff_values.is_empty() {
            let mut rightmost_valid = None;
            for val in xff_values.into_iter().rev() {
                let Ok(raw_xff) = val.to_str() else {
                    continue;
                };
                for part in raw_xff.split(',').rev() {
                    let Some(ip) = parse_valid_ip(part) else {
                        continue;
                    };
                    if rightmost_valid.is_none() {
                        rightmost_valid = Some(ip);
                    }
                    if !is_internal_ip(ip) {
                        return ip.to_string();
                    }
                }
            }
            if let Some(ip) = rightmost_valid {
                return ip.to_string();
            }
        }
    }

    connect_info
        .map(|ci| ci.0.ip().to_string())
        .unwrap_or_else(|| "local".to_owned())
}

/// Default client IP helper honoring only `X-Forwarded-For` when `trust_proxy` is enabled.
/// Prevents spoofing `CF-Connecting-IP` or `X-Real-IP` behind non-Cloudflare local proxies.
#[must_use]
pub fn client_ip_key(
    headers: &HeaderMap,
    connect_info: Option<&ConnectInfo<SocketAddr>>,
    trust_proxy: bool,
) -> String {
    client_ip_key_with_header(headers, connect_info, trust_proxy, "x-forwarded-for")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn enforces_window_limit() {
        let limiter = RateLimiter::new(5, Duration::from_secs(60));
        for _ in 0..5 {
            assert!(limiter.check("127.0.0.1"));
        }
        assert!(!limiter.check("127.0.0.1"));
        assert!(limiter.check("10.0.0.2"));
    }

    #[test]
    fn ignores_forwarded_header_when_proxy_untrusted() {
        let mut headers = HeaderMap::new();
        headers.insert(
            "x-forwarded-for",
            "203.0.113.9, 10.0.0.1".parse().expect("valid header"),
        );
        assert_eq!(client_ip_key(&headers, None, false), "local");
        assert_eq!(client_ip_key(&headers, None, true), "203.0.113.9");
    }

    #[test]
    fn blocks_leftmost_spoofed_xff_and_garbage_strings() {
        let mut spoofed = HeaderMap::new();
        spoofed.insert(
            "x-forwarded-for",
            "1.2.3.4, 203.0.113.9, 10.0.0.1"
                .parse()
                .expect("valid header"),
        );
        assert_eq!(client_ip_key(&spoofed, None, true), "203.0.113.9");

        // Railway CGNAT (100.64.0.0/10) internal hop must be skipped to find real client IP.
        let mut railway_cgnat = HeaderMap::new();
        railway_cgnat.insert(
            "x-forwarded-for",
            "180.252.91.14, 100.64.0.4".parse().expect("valid header"),
        );
        assert_eq!(client_ip_key(&railway_cgnat, None, true), "180.252.91.14");

        // Multi-line X-Forwarded-For must inspect rightmost appended header first.
        let mut multi_xff = HeaderMap::new();
        multi_xff.append("x-forwarded-for", "1.1.1.1".parse().expect("valid"));
        multi_xff.append(
            "x-forwarded-for",
            "180.252.91.15, 100.64.0.2".parse().expect("valid"),
        );
        assert_eq!(client_ip_key(&multi_xff, None, true), "180.252.91.15");

        let mut cf = HeaderMap::new();
        cf.insert("cf-connecting-ip", "198.51.100.7".parse().expect("valid"));
        cf.insert("x-forwarded-for", "1.2.3.4".parse().expect("valid"));
        assert_eq!(client_ip_key(&cf, None, true), "1.2.3.4");
        assert_eq!(
            client_ip_key_with_header(&cf, None, true, "cf-connecting-ip"),
            "198.51.100.7"
        );
        let mut mapped = HeaderMap::new();
        mapped.insert(
            "x-forwarded-for",
            "203.0.113.5, ::ffff:10.0.0.1".parse().expect("valid"),
        );
        assert_eq!(client_ip_key(&mapped, None, true), "203.0.113.5");

        let mut garbage = HeaderMap::new();
        garbage.insert("x-forwarded-for", "not-an-ip".parse().expect("valid"));
        assert_eq!(client_ip_key(&garbage, None, true), "local");

        let mut single_lan = HeaderMap::new();
        single_lan.insert("x-forwarded-for", "10.1.2.3".parse().expect("valid"));
        assert_eq!(client_ip_key(&single_lan, None, true), "10.1.2.3");
    }

    #[test]
    fn caps_bucket_map_under_unique_key_flood() {
        let limiter = RateLimiter::new(5, Duration::from_secs(60));
        // Find enough keys landing in one shard to saturate it deterministically.
        let target_shard = shard_index("ip-overflow");
        let mut inserted = 0_usize;
        let mut candidate = 0_usize;
        while inserted < SHARD_MAX_BUCKETS {
            let key = format!("ip-{candidate}");
            candidate += 1;
            if shard_index(&key) == target_shard {
                assert!(limiter.check(&key));
                inserted += 1;
            }
        }
        const { assert!(MAX_BUCKETS >= SHARD_MAX_BUCKETS) };
        // New unseen key on the saturated shard is rejected within the active window.
        assert!(!limiter.check("ip-overflow"));
        // Keys on non-saturated shards remain unaffected (isolated blast radius).
        let other_key = (0_usize..10_000)
            .map(|i| format!("other-{i}"))
            .find(|k| shard_index(k) != target_shard)
            .expect("other shard key");
        assert!(limiter.check(&other_key));
    }

    #[test]
    fn prunes_expired_entries_and_recovers_capacity() {
        let limiter = RateLimiter::new(5, Duration::from_millis(30));
        let target_shard = shard_index("after-expiry");
        let mut inserted = 0_usize;
        let mut candidate = 0_usize;
        while inserted < SHARD_MAX_BUCKETS {
            let key = format!("exp-{candidate}");
            candidate += 1;
            if shard_index(&key) == target_shard {
                assert!(limiter.check(&key));
                inserted += 1;
            }
        }
        assert!(!limiter.check("after-expiry"));
        std::thread::sleep(Duration::from_millis(50));
        assert!(limiter.check("after-expiry"));
    }
}
