//! Shared HTTP primitives: standardized error envelopes, rate limiting, and pagination helpers.

pub mod error;
pub mod pagination;
pub mod rate_limit;
pub mod validation;

pub use error::{AppError, ErrorBody};
pub use pagination::{CursorPage, CursorQuery};
pub use rate_limit::{client_ip_key, client_ip_key_with_header, RateLimiter};
pub use validation::{
    escape_ilike_pattern, has_null_byte, is_safe_href, is_valid_email, is_valid_request_id,
    is_valid_slug, normalize_wa_phone, sanitize_filename, strip_tel_prefix, trim_to_chars,
};
