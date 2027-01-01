//! Authenticated, read-only MyTKI assistant. No OpenAI credentials are exposed
//! through the resident config, response stream, logs, or mobile application.
mod application;
mod domain;
mod infrastructure;
mod presentation;

pub use domain::AssistantUsage;
pub(crate) use presentation::router;
