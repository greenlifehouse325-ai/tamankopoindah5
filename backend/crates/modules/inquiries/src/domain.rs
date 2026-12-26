use async_trait::async_trait;
use chrono::{DateTime, Utc};
use serde::Serialize;
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Debug, Clone)]
pub struct NewInquiry {
    pub id: Uuid,
    pub name: String,
    pub phone: String,
    pub email: String,
    pub interest: String,
    pub request: String,
    pub message: String,
    pub notes: String,
    pub consent_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct InquiryDailyBucket {
    pub date: String,
    pub total: usize,
}

#[derive(Debug, Clone, Default, Serialize, ToSchema)]
pub struct InquiryAnalytics {
    pub total: usize,
    pub new_count: usize,
    pub contacted_count: usize,
    pub scheduled_count: usize,
    pub closed_count: usize,
    pub daily_7d: Vec<InquiryDailyBucket>,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct InquiryReceipt {
    pub id: Uuid,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, ToSchema)]
pub struct InquiryRecord {
    pub id: Uuid,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub name: String,
    pub phone: String,
    pub email: String,
    pub interest: String,
    pub request: String,
    pub message: String,
    pub consent_at: DateTime<Utc>,
    pub status: String,
    pub assigned_to: Option<Uuid>,
    pub notes: String,
}

#[async_trait]
pub trait InquiryRepository: Send + Sync {
    async fn insert(&self, inquiry: &NewInquiry) -> Result<(), String>;
    async fn list(
        &self,
        status: Option<&str>,
        limit: i64,
        before: Option<DateTime<Utc>>,
    ) -> Result<Vec<InquiryRecord>, String>;
    async fn list_cursor(
        &self,
        status: Option<&str>,
        limit: i64,
        before: Option<DateTime<Utc>>,
        _before_id: Option<Uuid>,
    ) -> Result<Vec<InquiryRecord>, String> {
        self.list(status, limit, before).await
    }
    async fn list_cursor_search(
        &self,
        status: Option<&str>,
        q: Option<&str>,
        limit: i64,
        before: Option<DateTime<Utc>>,
        before_id: Option<Uuid>,
    ) -> Result<Vec<InquiryRecord>, String> {
        let _ = q;
        self.list_cursor(status, limit, before, before_id).await
    }
    async fn analytics(&self) -> Result<InquiryAnalytics, String> {
        let (total, new_cnt) = self.count_stats().await?;
        Ok(InquiryAnalytics {
            total,
            new_count: new_cnt,
            ..Default::default()
        })
    }
    async fn count_stats(&self) -> Result<(usize, usize), String> {
        let items = self.list(None, 1000, None).await?;
        let new_cnt = items.iter().filter(|i| i.status == "new").count();
        Ok((items.len(), new_cnt))
    }
    async fn update_workflow(
        &self,
        id: Uuid,
        status: Option<&str>,
        assigned_to: Option<Option<Uuid>>,
        notes: Option<&str>,
    ) -> Result<Option<InquiryRecord>, String>;
}
