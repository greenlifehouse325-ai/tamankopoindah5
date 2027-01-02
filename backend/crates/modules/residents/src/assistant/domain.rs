use async_trait::async_trait;
use uuid::Uuid;

pub(super) const PER_ACCOUNT: i64 = 50;
pub(super) const SEARCH_COST: i64 = 10_000_000;
pub(super) const GLOBAL: i64 = 10_000;
// Conservative upper bound of USD 8 per month before tax and FX adjustments.
pub(super) const MONTHLY_BUDGET: i64 = 8_000_000_000;
pub(super) const MAX_MEDIA_BYTES: usize = 1_310_720;

#[async_trait]
pub trait AssistantUsage: Send + Sync {
    async fn retrieve(&self, _query: &str) -> Result<Vec<String>, String> {
        Ok(Vec::new())
    }
    async fn remaining(&self, profile: Uuid) -> Result<i64, String>;
    async fn reserve(
        &self,
        profile: Uuid,
        id: Uuid,
        model: &str,
        projected_cost: i64,
    ) -> Result<bool, String>;
    async fn settle(
        &self,
        id: Uuid,
        status: &str,
        tokens: Option<(i64, i64)>,
        cost: Option<i64>,
    ) -> Result<(), String>;
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Model {
    Luna,
    Mini,
}

impl Model {
    pub(super) fn name(self) -> &'static str {
        match self {
            Self::Luna => "gpt-6-luna",
            Self::Mini => "gpt-5.4-mini",
        }
    }

    pub(super) fn context(self) -> i64 {
        match self {
            Self::Luna => 1_050_000,
            Self::Mini => 400_000,
        }
    }

    // Prices per token in nano-dollars, ignoring discounts and allowing for
    // cache writes on Luna. Never use a client-provided price or model name.
    pub(super) fn cost(self, input: i64, output: i64) -> i64 {
        match self {
            Self::Luna => input * 125 + output * 500,
            Self::Mini => input * 750 + output * 4500,
        }
    }
}

#[derive(Clone, Copy)]
pub(super) enum Media {
    Photo,
    Pdf,
}

pub(super) struct Question {
    pub(super) message: String,
    pub(super) history: Vec<(String, String)>,
    pub(super) files: Vec<(Media, String)>,
    pub(super) thinking: bool,
    pub(super) web_search: bool,
    pub(super) model: Model,
}

impl Question {
    pub(super) fn max_output(&self) -> i64 {
        if self.thinking {
            2000
        } else {
            850
        }
    }

    pub(super) fn reserve_cost(&self) -> i64 {
        // A small PDF may contain many pages. Reserve the entire context for
        // attachments and release the difference when we get actual usage.
        let input = if self.files.is_empty() && !self.web_search {
            20_000
        } else {
            self.model.context()
        };
        self.model.cost(input, self.max_output()) + if self.web_search { SEARCH_COST } else { 0 }
    }
}

pub(super) struct VerifiedContext {
    pub(super) unit_count: Option<usize>,
    pub(super) checked_at: String,
    pub(super) references: Vec<String>,
}

pub(super) enum ChatEvent {
    Delta(String),
    Searching,
    Source(String, String),
    Finished(i64, i64),
    Failed(&'static str),
}
