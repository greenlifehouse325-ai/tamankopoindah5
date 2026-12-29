/// Check lowercase ASCII slug format (`[a-z0-9]+(?:-[a-z0-9]+)*`).
#[must_use]
pub fn is_valid_slug(slug: &str) -> bool {
    if slug.is_empty() || slug.len() > 120 {
        return false;
    }
    let bytes = slug.as_bytes();
    if bytes.first() == Some(&b'-') || bytes.last() == Some(&b'-') {
        return false;
    }
    let mut prev_dash = false;
    for &b in bytes {
        if b == b'-' {
            if prev_dash {
                return false;
            }
            prev_dash = true;
        } else if b.is_ascii_lowercase() || b.is_ascii_digit() {
            prev_dash = false;
        } else {
            return false;
        }
    }
    true
}

/// Check whether text contains an embedded NUL byte (`\0`), which PostgreSQL TEXT rejects with 500.
#[must_use]
pub fn has_null_byte(input: &str) -> bool {
    input.as_bytes().contains(&0)
}

/// Validate a caller-supplied `X-Request-ID` header value for safe audit logging.
#[must_use]
pub fn is_valid_request_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 64
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}

/// Validate URL / href values stored in CMS fields to block `javascript:` / `data:` XSS schemes.
/// Allows `#anchor`, single-slash relative paths (`/path`), `https://`, `http://`, `tel:`, or `mailto:`.
#[must_use]
pub fn is_safe_href(raw: &str, allow_empty: bool) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return allow_empty;
    }
    if has_null_byte(trimmed)
        || trimmed.len() > 1024
        || trimmed.contains('\\')
        || trimmed.bytes().any(|b| b < 0x20 || b == 0x7f)
    {
        return false;
    }
    if trimmed.starts_with('#') {
        return trimmed.len() > 1 && !trimmed.chars().any(char::is_whitespace);
    }
    if trimmed.starts_with('/') {
        // Block protocol-relative URLs like `//evil.example`.
        return !trimmed.starts_with("//");
    }
    let lower = trimmed.to_ascii_lowercase();
    if let Some(rest) = lower
        .strip_prefix("https://")
        .or_else(|| lower.strip_prefix("http://"))
    {
        let host = rest.split(['/', '?', '#']).next().unwrap_or("");
        return !host.is_empty() && !host.chars().any(char::is_whitespace);
    }
    if let Some(rest) = lower.strip_prefix("tel:") {
        return !rest.is_empty()
            && rest
                .chars()
                .all(|c| c.is_ascii_digit() || matches!(c, '+' | '-' | ' ' | '(' | ')'));
    }
    if let Some(rest) = lower.strip_prefix("mailto:") {
        let addr = rest.split('?').next().unwrap_or("");
        return is_valid_email(addr);
    }
    false
}

/// Basic RFC-practical email check matching the existing backend contract.
/// Enforces max length (254), ASCII-safe local/domain chars, and rejects empty/hyphen-edged domain labels.
#[must_use]
pub fn is_valid_email(email: &str) -> bool {
    if email.is_empty() || email.len() > 254 || has_null_byte(email) {
        return false;
    }
    if email.bytes().any(|b| b < 0x21 || b == 0x7f) {
        return false;
    }
    let mut parts = email.split('@');
    let (Some(local), Some(domain), None) = (parts.next(), parts.next(), parts.next()) else {
        return false;
    };
    if local.is_empty()
        || local.len() > 64
        || local.starts_with('.')
        || local.ends_with('.')
        || local.contains("..")
        || !local.bytes().all(|b| {
            b.is_ascii_alphanumeric()
                || matches!(
                    b,
                    b'.' | b'_'
                        | b'-'
                        | b'+'
                        | b'%'
                        | b'!'
                        | b'#'
                        | b'$'
                        | b'&'
                        | b'*'
                        | b'='
                        | b'?'
                        | b'^'
                        | b'`'
                        | b'{'
                        | b'}'
                        | b'|'
                        | b'~'
                )
        })
    {
        return false;
    }
    if domain.is_empty() || domain.len() > 253 {
        return false;
    }
    let labels: Vec<&str> = domain.split('.').collect();
    labels.len() >= 2
        && labels.iter().all(|label| {
            !label.is_empty()
                && label.len() <= 63
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || b == b'-')
        })
}

/// Normalize Indonesian phone numbers for `https://wa.me/<digits>` links.
/// Converts `0812-3456-789` or `+62 812 3456 789` into `628123456789`.
#[must_use]
pub fn normalize_wa_phone(raw: &str) -> String {
    let digits: String = raw.chars().filter(char::is_ascii_digit).collect();
    if let Some(rest) = digits.strip_prefix("00") {
        rest.to_owned()
    } else if let Some(rest) = digits.strip_prefix('0') {
        format!("62{rest}")
    } else {
        digits
    }
}

/// Strip duplicate leading `tel:` scheme so frontend can consistently build `tel:{value}`.
#[must_use]
pub fn strip_tel_prefix(raw: &str) -> String {
    let mut s = raw.trim();
    while let Some(rest) = s
        .strip_prefix("tel:")
        .or_else(|| s.strip_prefix("TEL:"))
        .or_else(|| s.strip_prefix("Tel:"))
    {
        s = rest.trim();
    }
    s.to_owned()
}

/// Strip directory separators, consecutive dots, and unsafe characters from user-supplied filenames.
#[must_use]
pub fn sanitize_filename(name: &str) -> String {
    let base = name.rsplit(['/', '\\']).next().unwrap_or("file");
    let mut cleaned: String = base
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
        .take(120)
        .collect();
    while cleaned.contains("..") {
        cleaned = cleaned.replace("..", ".");
    }
    let trimmed = cleaned.trim_matches('.');
    if trimmed.is_empty() {
        "file".to_owned()
    } else {
        trimmed.to_owned()
    }
}

/// Build a safe bounded PostgreSQL `ILIKE` pattern escaping `\`, `%`, and `_`, and stripping NUL bytes.
#[must_use]
pub fn escape_ilike_pattern(raw: Option<&str>) -> Option<String> {
    let s = raw.map(str::trim).filter(|s| !s.is_empty())?;
    let clean: String = s.chars().filter(|&c| c != '\0').take(120).collect();
    let trimmed = clean.trim();
    if trimmed.is_empty() {
        return None;
    }
    let escaped = trimmed
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    Some(format!("%{escaped}%"))
}

/// Truncate a string by Unicode scalar count.
#[must_use]
pub fn trim_to_chars(input: &str, max_chars: usize) -> &str {
    match input.char_indices().nth(max_chars) {
        Some((idx, _)) => &input[..idx],
        None => input,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_slugs_and_filenames() {
        assert!(is_valid_slug("gardenville"));
        assert!(is_valid_slug("peony-c"));
        assert!(!is_valid_slug("Upper-Case"));
        assert!(!is_valid_slug("-bad"));
        assert!(!is_valid_slug("double--dash"));
        assert_eq!(sanitize_filename("../../evil/flora 3d.bin"), "flora3d.bin");
        assert!(is_valid_email("test@example.com"));
        assert!(!is_valid_email("bad-email"));
        assert!(!is_valid_email("a@b..c"));
        assert!(!is_valid_email(&format!("{}@example.com", "a".repeat(250))));
        assert!(has_null_byte("abc\0def"));
        assert!(!has_null_byte("abcdef"));
        assert!(is_valid_request_id("550e8400-e29b-41d4-a716-446655440000"));
        assert!(!is_valid_request_id("bad id\r\nforged"));
        assert!(!is_valid_request_id(&"a".repeat(65)));
        assert!(is_safe_href("https://tamankopoindah.co.id", false));
        let long_maps_url = format!(
            "https://www.google.com/maps/search/?api=1&query={}",
            "a".repeat(600)
        );
        assert!(is_safe_href(&long_maps_url, false));
        assert!(!is_safe_href(
            &format!("https://example.com/{}", "a".repeat(1024)),
            false
        ));
        assert!(is_safe_href("/images/hero.webp", false));
        assert!(is_safe_href("tel:+62225400000", false));
        assert!(!is_safe_href("//evil.example/x", false));
        assert!(!is_safe_href("/\\evil.example/x", false));
        assert!(!is_safe_href("https://", false));
        assert!(is_safe_href("#peta", false));
        assert!(!is_safe_href("javascript:alert(1)", false));
        assert!(!is_safe_href("data:text/html,<script>", false));
        assert!(!is_valid_email("<script>@a.com"));
        assert!(!is_valid_email("a@-b.com"));
        assert!(!is_valid_email("a..b@c.com"));
        assert_eq!(normalize_wa_phone("0812-3456-7890"), "6281234567890");
        assert_eq!(normalize_wa_phone("+62 812 3456 7890"), "6281234567890");
        assert_eq!(strip_tel_prefix("tel:tel:+62225400000"), "+62225400000");
    }
}
