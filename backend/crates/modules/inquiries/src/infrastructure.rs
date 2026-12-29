use async_trait::async_trait;
use chrono::{DateTime, Utc};
use sqlx::{FromRow, PgPool};
use uuid::Uuid;

use crate::domain::{
    InquiryAnalytics, InquiryDailyBucket, InquiryRecord, InquiryRepository, NewInquiry,
};

#[derive(Clone)]
pub struct PgInquiryRepository {
    pool: PgPool,
}

impl PgInquiryRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

#[derive(FromRow)]
struct InquiryRow {
    id: Uuid,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
    name: String,
    phone: String,
    email: String,
    interest: String,
    request: String,
    message: String,
    consent_at: DateTime<Utc>,
    status: String,
    assigned_to: Option<Uuid>,
    notes: String,
}

impl From<InquiryRow> for InquiryRecord {
    fn from(r: InquiryRow) -> Self {
        Self {
            id: r.id,
            created_at: r.created_at,
            updated_at: r.updated_at,
            name: r.name,
            phone: r.phone,
            email: r.email,
            interest: r.interest,
            request: r.request,
            message: r.message,
            consent_at: r.consent_at,
            status: r.status,
            assigned_to: r.assigned_to,
            notes: r.notes,
        }
    }
}

#[async_trait]
impl InquiryRepository for PgInquiryRepository {
    async fn insert(&self, inquiry: &NewInquiry) -> Result<(), String> {
        sqlx::query(
            "INSERT INTO inquiries.inquiries \
             (id, created_at, name, phone, email, interest, request, message, notes, consent_at) \
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)",
        )
        .bind(inquiry.id)
        .bind(inquiry.consent_at)
        .bind(&inquiry.name)
        .bind(&inquiry.phone)
        .bind(&inquiry.email)
        .bind(&inquiry.interest)
        .bind(&inquiry.request)
        .bind(&inquiry.message)
        .bind(&inquiry.notes)
        .bind(inquiry.consent_at)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn list(
        &self,
        status: Option<&str>,
        limit: i64,
        before: Option<DateTime<Utc>>,
    ) -> Result<Vec<InquiryRecord>, String> {
        self.list_cursor(status, limit, before, None).await
    }

    async fn list_cursor(
        &self,
        status: Option<&str>,
        limit: i64,
        before: Option<DateTime<Utc>>,
        before_id: Option<Uuid>,
    ) -> Result<Vec<InquiryRecord>, String> {
        let rows: Vec<InquiryRow> = sqlx::query_as(
            "SELECT id, created_at, updated_at, name, phone, email, interest, request, message, \
                    consent_at, status, assigned_to, notes \
             FROM inquiries.inquiries \
             WHERE ($1::text IS NULL OR status = $1) \
               AND ($2::timestamptz IS NULL OR created_at < $2 \
                    OR ($3::uuid IS NOT NULL AND created_at = $2 AND id < $3)) \
             ORDER BY created_at DESC, id DESC \
             LIMIT $4",
        )
        .bind(status)
        .bind(before)
        .bind(before_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows.into_iter().map(Into::into).collect())
    }

    async fn list_cursor_search(
        &self,
        status: Option<&str>,
        q: Option<&str>,
        limit: i64,
        before: Option<DateTime<Utc>>,
        before_id: Option<Uuid>,
    ) -> Result<Vec<InquiryRecord>, String> {
        let pattern = tki_http_common::escape_ilike_pattern(q);
        let rows: Vec<InquiryRow> = sqlx::query_as(
            "SELECT id, created_at, updated_at, name, phone, email, interest, request, message, \
                    consent_at, status, assigned_to, notes \
             FROM inquiries.inquiries \
             WHERE ($1::text IS NULL OR status = $1) \
               AND ($2::text IS NULL OR (name ILIKE $2 ESCAPE '\\' OR phone ILIKE $2 ESCAPE '\\' OR email ILIKE $2 ESCAPE '\\' OR interest ILIKE $2 ESCAPE '\\' OR message ILIKE $2 ESCAPE '\\')) \
               AND ($3::timestamptz IS NULL OR created_at < $3 \
                    OR ($4::uuid IS NOT NULL AND created_at = $3 AND id < $4)) \
             ORDER BY created_at DESC, id DESC \
             LIMIT $5",
        )
        .bind(status)
        .bind(pattern)
        .bind(before)
        .bind(before_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows.into_iter().map(Into::into).collect())
    }

    async fn analytics(&self) -> Result<InquiryAnalytics, String> {
        let (total, new_c, contacted_c, scheduled_c, closed_c): (i64, i64, i64, i64, i64) =
            sqlx::query_as(
                "SELECT COUNT(*), \
                        COUNT(*) FILTER (WHERE status = 'new'), \
                        COUNT(*) FILTER (WHERE status = 'contacted'), \
                        COUNT(*) FILTER (WHERE status = 'scheduled'), \
                        COUNT(*) FILTER (WHERE status = 'closed') \
                 FROM inquiries.inquiries",
            )
            .fetch_one(&self.pool)
            .await
            .map_err(|e| e.to_string())?;

        let trend_rows: Vec<(String, i64)> = sqlx::query_as(
            "WITH bounds AS ( \
                 SELECT (NOW() AT TIME ZONE 'Asia/Jakarta')::date AS today_jkt \
             ), days AS ( \
                 SELECT generate_series( \
                     (SELECT today_jkt - 6 FROM bounds), \
                     (SELECT today_jkt FROM bounds), \
                     INTERVAL '1 day' \
                 )::date AS d \
             ), recent AS ( \
                 SELECT (i.created_at AT TIME ZONE 'Asia/Jakarta')::date AS d \
                 FROM inquiries.inquiries i, bounds b \
                 WHERE i.created_at >= ((b.today_jkt - 6)::timestamp AT TIME ZONE 'Asia/Jakarta') \
             ) \
             SELECT to_char(days.d, 'YYYY-MM-DD') AS day_key, \
                    COUNT(recent.d)::bigint AS cnt \
             FROM days \
             LEFT JOIN recent ON recent.d = days.d \
             GROUP BY days.d \
             ORDER BY days.d ASC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;

        let to_usize = |v: i64| usize::try_from(v.max(0)).unwrap_or(0);
        Ok(InquiryAnalytics {
            total: to_usize(total),
            new_count: to_usize(new_c),
            contacted_count: to_usize(contacted_c),
            scheduled_count: to_usize(scheduled_c),
            closed_count: to_usize(closed_c),
            daily_7d: trend_rows
                .into_iter()
                .map(|(date, cnt)| InquiryDailyBucket {
                    date,
                    total: to_usize(cnt),
                })
                .collect(),
        })
    }

    async fn count_stats(&self) -> Result<(usize, usize), String> {
        let (total, new_cnt): (i64, i64) = sqlx::query_as(
            "SELECT COUNT(*), COUNT(*) FILTER (WHERE status = 'new') FROM inquiries.inquiries",
        )
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok((
            usize::try_from(total.max(0)).unwrap_or(0),
            usize::try_from(new_cnt.max(0)).unwrap_or(0),
        ))
    }

    async fn update_workflow(
        &self,
        id: Uuid,
        status: Option<&str>,
        assigned_to: Option<Option<Uuid>>,
        notes: Option<&str>,
    ) -> Result<Option<InquiryRecord>, String> {
        let set_assigned = assigned_to.is_some();
        let assigned_val = assigned_to.flatten();
        let row: Option<InquiryRow> = sqlx::query_as(
            "UPDATE inquiries.inquiries \
             SET status = COALESCE($2, status), \
                 assigned_to = CASE WHEN $3 THEN $4 ELSE assigned_to END, \
                 notes = COALESCE($5, notes) \
             WHERE id = $1 \
             RETURNING id, created_at, updated_at, name, phone, email, interest, request, message, \
                       consent_at, status, assigned_to, notes",
        )
        .bind(id)
        .bind(status)
        .bind(set_assigned)
        .bind(assigned_val)
        .bind(notes)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(row.map(Into::into))
    }
}
