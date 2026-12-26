use serde::{Deserialize, Serialize};
use utoipa::{IntoParams, ToSchema};

#[derive(Debug, Clone, Deserialize, IntoParams)]
pub struct CursorQuery {
    pub limit: Option<i64>,
    pub cursor: Option<String>,
}

impl CursorQuery {
    /// Clamp page size safely between 1 and `max_limit`.
    #[must_use]
    pub fn resolved_limit(&self, default_limit: i64, max_limit: i64) -> i64 {
        self.limit.unwrap_or(default_limit).clamp(1, max_limit)
    }
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct CursorPage<T> {
    pub items: Vec<T>,
    pub next_cursor: Option<String>,
    pub has_more: bool,
}

impl<T> CursorPage<T> {
    #[must_use]
    pub fn from_rows<F>(mut rows: Vec<T>, limit: i64, cursor_fn: F) -> Self
    where
        F: Fn(&T) -> String,
    {
        let limit_usize = usize::try_from(limit.max(1)).unwrap_or(1);
        let has_more = rows.len() > limit_usize;
        if has_more {
            rows.truncate(limit_usize);
        }
        let next_cursor = if has_more {
            rows.last().map(cursor_fn)
        } else {
            None
        };
        Self {
            items: rows,
            next_cursor,
            has_more,
        }
    }
}
