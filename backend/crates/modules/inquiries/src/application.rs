use std::sync::{Arc, LazyLock};

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use regex::Regex;
use serde_json::{json, Value};
use tki_audit::{AuditActorType, AuditService, NewAuditEvent};
use tki_http_common::{has_null_byte, is_valid_email, AppError, CursorPage};
use uuid::Uuid;

use crate::domain::{
    InquiryAnalytics, InquiryReceipt, InquiryRecord, InquiryRepository, NewInquiry,
};

static PHONE_REGEX: LazyLock<Option<Regex>> =
    LazyLock::new(|| Regex::new(r"^\+?[0-9][0-9 ()-]{7,21}$").ok());

/// Decoupled trait so `inquiries` never queries the `content` schema directly.
#[async_trait]
pub trait ClusterLookup: Send + Sync {
    async fn has_cluster(&self, slug: &str) -> Result<bool, String>;
}

/// Decoupled trait verifying an assignee user ID exists and is active in `iam`.
#[async_trait]
pub trait UserExistsLookup: Send + Sync {
    async fn is_active_user(&self, id: Uuid) -> Result<bool, String>;
}

struct AllowAnyUserLookup;
#[async_trait]
impl UserExistsLookup for AllowAnyUserLookup {
    async fn is_active_user(&self, _id: Uuid) -> Result<bool, String> {
        Ok(true)
    }
}

#[derive(Clone)]
pub struct InquiriesService {
    repo: Arc<dyn InquiryRepository>,
    clusters: Arc<dyn ClusterLookup>,
    users: Arc<dyn UserExistsLookup>,
    audit: AuditService,
}

impl InquiriesService {
    #[must_use]
    pub fn new(
        repo: Arc<dyn InquiryRepository>,
        clusters: Arc<dyn ClusterLookup>,
        audit: AuditService,
    ) -> Self {
        Self {
            repo,
            clusters,
            users: Arc::new(AllowAnyUserLookup),
            audit,
        }
    }

    #[must_use]
    pub fn with_user_lookup(mut self, users: Arc<dyn UserExistsLookup>) -> Self {
        self.users = users;
        self
    }

    /// Public inquiry creation preserving NestJS rules with RFC 5321 email length (254),
    /// optional omitted/null `email`/`interest`, and stale-tab cluster resilience (#1, #61, #83).
    pub async fn create(&self, body: &Value) -> Result<InquiryReceipt, AppError> {
        let obj = body
            .as_object()
            .ok_or_else(|| AppError::BadRequest("Data pesan tidak valid.".to_owned()))?;

        let name = read_field(obj, "name", 2, 100)?;
        let phone = read_field(obj, "phone", 8, 22)?;
        let email = read_optional_field(obj, "email", 254)?;
        let mut interest = read_optional_field(obj, "interest", 80)?;
        let request = read_field(obj, "request", 1, 20)?;
        let message = read_field(obj, "message", 10, 2000)?;

        let phone_ok = PHONE_REGEX.as_ref().is_some_and(|re| re.is_match(&phone))
            && phone.chars().filter(char::is_ascii_digit).count() >= 8;
        if !phone_ok {
            return Err(AppError::BadRequest(
                "Nomor WhatsApp tidak valid.".to_owned(),
            ));
        }

        if !email.is_empty() && !is_valid_email(&email) {
            return Err(AppError::BadRequest("Alamat email tidak valid.".to_owned()));
        }

        let mut notes = String::new();
        if !interest.is_empty()
            && !self
                .clusters
                .has_cluster(&interest)
                .await
                .map_err(AppError::Internal)?
        {
            // Keep leads submitted from stale browser tabs after a cluster rename/draft (#61).
            notes = format!("Klaster tidak lagi aktif saat pesan masuk: {interest}");
            interest.clear();
        }

        if !matches!(request.as_str(), "visit" | "brochure" | "general") {
            return Err(AppError::BadRequest(
                "Jenis permintaan tidak valid.".to_owned(),
            ));
        }

        if obj.get("consent").and_then(Value::as_bool) != Some(true) {
            return Err(AppError::BadRequest(
                "Persetujuan kebijakan privasi diperlukan.".to_owned(),
            ));
        }

        if let Some(website) = obj.get("website") {
            let is_empty = website.is_null() || website.as_str() == Some("");
            if !is_empty {
                return Err(AppError::BadRequest(
                    "Pesan tidak dapat diproses.".to_owned(),
                ));
            }
        }

        let now = Utc::now();
        let inquiry = NewInquiry {
            id: Uuid::new_v4(),
            name,
            phone,
            email: email.to_ascii_lowercase(),
            interest,
            request,
            message,
            notes,
            consent_at: now,
        };

        self.repo
            .insert(&inquiry)
            .await
            .map_err(AppError::Internal)?;

        Ok(InquiryReceipt {
            id: inquiry.id,
            message: "Pesan Anda sudah diterima.".to_owned(),
        })
    }

    pub async fn list_admin(
        &self,
        status: Option<&str>,
        limit: i64,
        cursor: Option<&str>,
    ) -> Result<CursorPage<InquiryRecord>, AppError> {
        self.list_admin_filtered(status, None, limit, cursor).await
    }

    pub async fn list_admin_filtered(
        &self,
        status: Option<&str>,
        q: Option<&str>,
        limit: i64,
        cursor: Option<&str>,
    ) -> Result<CursorPage<InquiryRecord>, AppError> {
        if let Some(st) = status {
            if !matches!(st, "new" | "contacted" | "scheduled" | "closed") {
                return Err(AppError::BadRequest(
                    "Filter status tidak valid.".to_owned(),
                ));
            }
        }
        let (before_ts, before_id) = match cursor {
            Some(raw) if !raw.is_empty() => {
                if let Some((ts_part, id_part)) = raw.split_once('|') {
                    let ts = DateTime::parse_from_rfc3339(ts_part)
                        .map(|dt| dt.with_timezone(&Utc))
                        .map_err(|_| AppError::BadRequest("Cursor tidak valid.".to_owned()))?;
                    let id = Uuid::parse_str(id_part)
                        .map_err(|_| AppError::BadRequest("Cursor tidak valid.".to_owned()))?;
                    (Some(ts), Some(id))
                } else {
                    let ts = DateTime::parse_from_rfc3339(raw)
                        .map(|dt| dt.with_timezone(&Utc))
                        .map_err(|_| AppError::BadRequest("Cursor tidak valid.".to_owned()))?;
                    (Some(ts), None)
                }
            }
            _ => (None, None),
        };

        let rows = self
            .repo
            .list_cursor_search(status, q, limit.saturating_add(1), before_ts, before_id)
            .await
            .map_err(AppError::Internal)?;

        Ok(CursorPage::from_rows(rows, limit, |row| {
            format!("{}|{}", row.created_at.to_rfc3339(), row.id)
        }))
    }

    pub async fn analytics(&self) -> Result<InquiryAnalytics, AppError> {
        self.repo.analytics().await.map_err(AppError::Internal)
    }

    pub async fn count_stats(&self) -> Result<(usize, usize), AppError> {
        self.repo.count_stats().await.map_err(AppError::Internal)
    }

    pub async fn update_workflow(
        &self,
        id: Uuid,
        status: Option<&str>,
        assigned_to: Option<Option<Uuid>>,
        notes: Option<&str>,
        actor_id: Uuid,
        request_id: Option<String>,
    ) -> Result<InquiryRecord, AppError> {
        if let Some(st) = status {
            if !matches!(st, "new" | "contacted" | "scheduled" | "closed") {
                return Err(AppError::BadRequest(
                    "Status tindak lanjut tidak valid.".to_owned(),
                ));
            }
        }
        if let Some(n) = notes {
            if has_null_byte(n) || n.chars().count() > 2000 {
                return Err(AppError::BadRequest(
                    "Catatan terlalu panjang atau tidak valid.".to_owned(),
                ));
            }
        }
        if let Some(Some(assignee_id)) = assigned_to {
            if !self
                .users
                .is_active_user(assignee_id)
                .await
                .map_err(AppError::Internal)?
            {
                return Err(AppError::BadRequest(
                    "Pengguna penanggung jawab tidak ditemukan atau tidak aktif.".to_owned(),
                ));
            }
        }

        let updated = self
            .repo
            .update_workflow(id, status, assigned_to, notes)
            .await
            .map_err(AppError::Internal)?
            .ok_or_else(|| AppError::NotFound("Pesan tidak ditemukan.".to_owned()))?;

        self.audit
            .record(NewAuditEvent {
                actor_id: Some(actor_id),
                actor_type: AuditActorType::User,
                action: "inquiry.update".to_owned(),
                resource_type: "inquiry".to_owned(),
                resource_id: Some(id.to_string()),
                summary: json!({
                    "status": updated.status,
                    "assigned_to": updated.assigned_to,
                }),
                request_id,
            })
            .await;

        Ok(updated)
    }
}

fn read_optional_field(
    obj: &serde_json::Map<String, Value>,
    name: &str,
    max: usize,
) -> Result<String, AppError> {
    match obj.get(name) {
        None | Some(Value::Null) => Ok(String::new()),
        Some(_) => read_field(obj, name, 0, max),
    }
}

fn read_field(
    obj: &serde_json::Map<String, Value>,
    name: &str,
    min: usize,
    max: usize,
) -> Result<String, AppError> {
    let raw = obj
        .get(name)
        .and_then(Value::as_str)
        .ok_or_else(|| AppError::BadRequest(format!("Isian {name} tidak valid.")))?;
    let trimmed = raw.trim();
    if has_null_byte(trimmed) {
        return Err(AppError::BadRequest(format!(
            "Isian {name} mengandung karakter terlarang."
        )));
    }
    let len = trimmed.encode_utf16().count();
    if len < min || len > max {
        return Err(AppError::BadRequest(format!(
            "Periksa kembali isian {name}."
        )));
    }
    Ok(trimmed.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    struct MockCluster;
    #[async_trait]
    impl ClusterLookup for MockCluster {
        async fn has_cluster(&self, slug: &str) -> Result<bool, String> {
            Ok(slug == "gardenville")
        }
    }

    #[derive(Default)]
    struct MockRepo(Mutex<Vec<NewInquiry>>);
    #[async_trait]
    impl InquiryRepository for MockRepo {
        async fn insert(&self, inquiry: &NewInquiry) -> Result<(), String> {
            self.0.lock().expect("lock").push(inquiry.clone());
            Ok(())
        }
        async fn list(
            &self,
            _status: Option<&str>,
            _limit: i64,
            _before: Option<DateTime<Utc>>,
        ) -> Result<Vec<InquiryRecord>, String> {
            Ok(Vec::new())
        }
        async fn update_workflow(
            &self,
            _id: Uuid,
            _status: Option<&str>,
            _assigned_to: Option<Option<Uuid>>,
            _notes: Option<&str>,
        ) -> Result<Option<InquiryRecord>, String> {
            Ok(None)
        }
    }

    struct NoopAudit;
    #[async_trait]
    impl tki_audit::AuditRepository for NoopAudit {
        async fn append(&self, _event: &NewAuditEvent) -> Result<(), String> {
            Ok(())
        }
        async fn list_recent(
            &self,
            _limit: i64,
            _before: Option<DateTime<Utc>>,
        ) -> Result<Vec<tki_audit::AuditLogEntry>, String> {
            Ok(Vec::new())
        }
    }

    fn make_service() -> InquiriesService {
        InquiriesService::new(
            Arc::new(MockRepo::default()),
            Arc::new(MockCluster),
            AuditService::new(Arc::new(NoopAudit)),
        )
    }

    #[tokio::test]
    async fn accepts_valid_inquiry_and_rejects_bad_inputs() {
        let svc = make_service();
        let valid = json!({
            "name": "Pengunjung Uji",
            "phone": "081234567890",
            "email": "Test@Example.com",
            "interest": "gardenville",
            "request": "visit",
            "message": "Saya ingin menjadwalkan kunjungan rumah contoh.",
            "consent": true,
            "website": ""
        });
        let receipt = svc.create(&valid).await.expect("valid inquiry");
        assert_eq!(receipt.message, "Pesan Anda sudah diterima.");

        let mut no_consent = valid.clone();
        no_consent["consent"] = json!(false);
        assert!(svc.create(&no_consent).await.is_err());

        let mut bad_phone = valid.clone();
        bad_phone["phone"] = json!("invalid");
        assert!(svc.create(&bad_phone).await.is_err());

        let mut unknown_cluster = valid.clone();
        unknown_cluster["interest"] = json!("unknown-old-cluster");
        assert!(svc.create(&unknown_cluster).await.is_ok());

        let mut omitted_optional = valid.clone();
        omitted_optional
            .as_object_mut()
            .expect("obj")
            .remove("email");
        omitted_optional
            .as_object_mut()
            .expect("obj")
            .remove("interest");
        assert!(svc.create(&omitted_optional).await.is_ok());

        let mut spam = valid;
        spam["website"] = json!("https://spam.example");
        assert!(svc.create(&spam).await.is_err());
    }
}
