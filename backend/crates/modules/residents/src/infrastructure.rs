//! PostgreSQL repository for the isolated `residents` and `residents_audit` schemas.
//! Uses 100% parameterized SQLx queries; safe with Supavisor transaction pooling (`cache = 0`).

use async_trait::async_trait;
use chrono::{DateTime, NaiveDate, Utc};
use sqlx::{PgPool, Row};
use uuid::Uuid;

use crate::domain::{
    AdminCreateOccupancyRequest, AdminOccupancyView, AdminUpdateOccupancyRequest, ConsentEvidence,
    CreateUnitClaimRequest, DeletionRequestRecord, DeviceInput, DeviceSessionStatus,
    DeviceSessionView, IdentityChangeRecord, InvitationRecord, InvitationSummary,
    NewResidentAuditEvent, ResidentAuditEntry, ResidentPreferences, ResidentProfileRecord,
    ResidentTier, ResidentUnitView, ResidentsRepository, UnitClaimRecord, UpdateDeviceTokenRequest,
    UpdatePreferencesRequest,
};

#[derive(Clone)]
pub struct PgResidentsRepository {
    pool: PgPool,
}

// Serialize token ownership transfers between accounts and reinstalled devices.
async fn claim_push_token(
    tx: &mut sqlx::Transaction<'_, sqlx::Postgres>,
    token: &str,
    profile: Uuid,
    device: Uuid,
) -> Result<(), String> {
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
        .bind(token)
        .execute(&mut **tx)
        .await
        .map_err(|_| "Gagal mengunci token perangkat".to_owned())?;
    sqlx::query(
        "UPDATE residents.devices SET fcm_token = NULL
         WHERE fcm_token = $1 AND (profile_id <> $2 OR device_id <> $3)",
    )
    .bind(token)
    .bind(profile)
    .bind(device)
    .execute(&mut **tx)
    .await
    .map_err(|_| "Gagal memindahkan token perangkat".to_owned())?;
    Ok(())
}

impl PgResidentsRepository {
    #[must_use]
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    fn map_profile(row: &sqlx::postgres::PgRow) -> ResidentProfileRecord {
        ResidentProfileRecord {
            id: row.get("id"),
            official_resident_code: row.get("official_resident_code"),
            full_name: row.get("full_name"),
            email: row.get("email"),
            phone_e164: row.get("phone_e164"),
            email_verified_at: row.get("email_verified_at"),
            status: row.get("status"),
            tier: row.get("tier"),
            token_revoked_before: row.get("token_revoked_before"),
            deleted_at: row.get("deleted_at"),
            created_at: row.get("created_at"),
            updated_at: row.get("updated_at"),
        }
    }

    fn map_unit_view(row: &sqlx::postgres::PgRow) -> ResidentUnitView {
        ResidentUnitView {
            occupancy_id: row.get("occupancy_id"),
            unit_id: row.get("unit_id"),
            official_unit_code: row.get("official_unit_code"),
            cluster_slug: row.get("cluster_slug"),
            cluster_name: row.get("cluster_name"),
            block: row.get("block"),
            house_number: row.get("house_number"),
            unit_label: row.get("unit_label"),
            relation: row.get("relation"),
            valid_from: row.get("valid_from"),
            valid_to: row.get("valid_to"),
            status: row.get("status"),
        }
    }

    fn map_invitation_summary(row: &sqlx::postgres::PgRow) -> InvitationSummary {
        InvitationSummary {
            id: row.get("id"),
            email: row.get("email"),
            full_name: row.get("full_name"),
            unit_id: row.get("unit_id"),
            relation: row.get("relation"),
            valid_from: row.get("valid_from"),
            valid_to: row.get("valid_to"),
            attempts: row.get("attempts"),
            max_attempts: row.get("max_attempts"),
            expires_at: row.get("expires_at"),
            accepted_at: row.get("accepted_at"),
            revoked_at: row.get("revoked_at"),
            created_by: row.get("created_by"),
            created_at: row.get("created_at"),
        }
    }

    fn map_unit_claim(row: &sqlx::postgres::PgRow) -> UnitClaimRecord {
        UnitClaimRecord {
            id: row.get("id"),
            profile_id: row.get("profile_id"),
            cluster_slug: row.get("cluster_slug"),
            block: row.get("block"),
            house_number: row.get("house_number"),
            relation: row.get("relation"),
            contact_phone_e164: row.get("contact_phone_e164"),
            note: row.get("note"),
            proof_storage_key: row.get("proof_storage_key"),
            status: row.get("status"),
            reviewed_by: row.get("reviewed_by"),
            reviewed_at: row.get("reviewed_at"),
            review_note: row.get("review_note"),
            created_at: row.get("created_at"),
            updated_at: row.get("updated_at"),
        }
    }

    fn map_identity_req(row: &sqlx::postgres::PgRow) -> IdentityChangeRecord {
        IdentityChangeRecord {
            id: row.get("id"),
            profile_id: row.get("profile_id"),
            field_name: row.get("field_name"),
            old_value_masked: row.get("old_value_masked"),
            requested_value: row.get("requested_value"),
            reason: row.get("reason"),
            status: row.get("status"),
            reviewed_by: row.get("reviewed_by"),
            reviewed_at: row.get("reviewed_at"),
            review_note: row.get("review_note"),
            created_at: row.get("created_at"),
            updated_at: row.get("updated_at"),
        }
    }
}

#[async_trait]
impl ResidentsRepository for PgResidentsRepository {
    async fn list_accounts(
        &self,
        status: &str,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<crate::domain::AccountReview>, String> {
        let rows = sqlx::query(
            "SELECT id,full_name,email,status,created_at FROM residents.profiles
             WHERE status = $1 AND deleted_at IS NULL AND email_verified_at IS NOT NULL
             ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3",
        )
        .bind(status)
        .bind(limit)
        .bind(offset)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|row| crate::domain::AccountReview {
                id: row.get("id"),
                full_name: row.get("full_name"),
                email: row.get("email"),
                status: row.get("status"),
                created_at: row.get("created_at"),
            })
            .collect())
    }

    async fn review_account(
        &self,
        profile_id: Uuid,
        admin_id: Uuid,
        next: &str,
        request_id: Option<&str>,
    ) -> Result<bool, String> {
        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        let changed = sqlx::query(
            "UPDATE residents.profiles SET status=$2,updated_at=NOW()
             WHERE id=$1 AND status='pending' AND email_verified_at IS NOT NULL
             AND deleted_at IS NULL AND $2 IN ('active','rejected')",
        )
        .bind(profile_id)
        .bind(next)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?
        .rows_affected();
        if changed != 1 {
            return Ok(false);
        }
        sqlx::query(
            "INSERT INTO residents_audit.logs (actor_id,actor_kind,action,resource_type,resource_id,summary,request_id)
             VALUES ($1,'admin','admin.registration.reviewed','profile',$2,$3,$4)"
        ).bind(admin_id).bind(profile_id.to_string()).bind(serde_json::json!({"status":next})).bind(request_id)
        .execute(&mut *tx).await.map_err(|e|e.to_string())?;
        tx.commit().await.map_err(|e| e.to_string())?;
        Ok(true)
    }

    fn assistant_usage(&self) -> Option<&dyn crate::AssistantUsage> {
        Some(&self.pool)
    }

    async fn get_profile(&self, profile_id: Uuid) -> Result<Option<ResidentProfileRecord>, String> {
        let row = sqlx::query(
            "SELECT id, official_resident_code, full_name, email, phone_e164, email_verified_at,
                    status, tier, token_revoked_before, deleted_at, created_at, updated_at
             FROM residents.profiles WHERE id = $1",
        )
        .bind(profile_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(row.as_ref().map(Self::map_profile))
    }

    async fn get_profile_by_email(
        &self,
        email: &str,
    ) -> Result<Option<ResidentProfileRecord>, String> {
        let row = sqlx::query(
            "SELECT id, official_resident_code, full_name, email, phone_e164, email_verified_at,
                    status, tier, token_revoked_before, deleted_at, created_at, updated_at
             FROM residents.profiles WHERE LOWER(email) = LOWER($1)",
        )
        .bind(email)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(row.as_ref().map(Self::map_profile))
    }

    async fn list_active_units(
        &self,
        profile_id: Uuid,
        today: NaiveDate,
    ) -> Result<Vec<ResidentUnitView>, String> {
        let rows = sqlx::query(
            "SELECT o.id AS occupancy_id, u.id AS unit_id, u.official_unit_code,
                    c.slug AS cluster_slug, c.name AS cluster_name,
                    u.block, u.house_number, u.unit_label,
                    o.relation, o.valid_from, o.valid_to, o.status
             FROM residents.occupancies o
             INNER JOIN residents.units u ON u.id = o.unit_id
             INNER JOIN residents.clusters c ON c.id = u.cluster_id
             WHERE o.profile_id = $1
               AND o.status = 'active'
               AND o.valid_from <= $2
               AND (o.valid_to IS NULL OR o.valid_to >= $2)
               AND u.is_active = TRUE
             ORDER BY c.name ASC, u.block ASC, u.house_number ASC",
        )
        .bind(profile_id)
        .bind(today)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows.iter().map(Self::map_unit_view).collect())
    }

    async fn get_active_unit(
        &self,
        profile_id: Uuid,
        unit_id: Uuid,
        today: NaiveDate,
    ) -> Result<Option<ResidentUnitView>, String> {
        let row = sqlx::query(
            "SELECT o.id AS occupancy_id, u.id AS unit_id, u.official_unit_code,
                    c.slug AS cluster_slug, c.name AS cluster_name,
                    u.block, u.house_number, u.unit_label,
                    o.relation, o.valid_from, o.valid_to, o.status
             FROM residents.occupancies o
             INNER JOIN residents.units u ON u.id = o.unit_id
             INNER JOIN residents.clusters c ON c.id = u.cluster_id
             WHERE o.profile_id = $1
               AND o.unit_id = $2
               AND o.status = 'active'
               AND o.valid_from <= $3
               AND (o.valid_to IS NULL OR o.valid_to >= $3)
               AND u.is_active = TRUE",
        )
        .bind(profile_id)
        .bind(unit_id)
        .bind(today)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(row.as_ref().map(Self::map_unit_view))
    }

    async fn cluster_exists(&self, slug: &str) -> Result<bool, String> {
        let exists: Option<i32> = sqlx::query_scalar(
            "SELECT 1 FROM residents.clusters WHERE slug = $1 AND is_active = TRUE",
        )
        .bind(slug)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(exists.is_some())
    }

    async fn unit_has_active_owner(&self, unit_id: Uuid, today: NaiveDate) -> Result<bool, String> {
        let exists: Option<i32> = sqlx::query_scalar(
            "SELECT 1 FROM residents.occupancies
             WHERE unit_id = $1
               AND relation = 'owner'
               AND status = 'active'
               AND valid_from <= $2
               AND (valid_to IS NULL OR valid_to >= $2)",
        )
        .bind(unit_id)
        .bind(today)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(exists.is_some())
    }

    async fn upsert_device(
        &self,
        profile_id: Uuid,
        input: &DeviceInput,
        ip_masked: &str,
        session_id: Option<&str>,
    ) -> Result<(), String> {
        let device_name = input
            .device_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("Perangkat MyTKI");
        let name_bounded: String = device_name.chars().take(120).collect();
        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        if let Some(tok) = input.fcm_token.as_deref() {
            claim_push_token(&mut tx, tok, profile_id, input.device_id).await?;
        }
        sqlx::query(
            "INSERT INTO residents.devices
                (profile_id, device_id, device_name, platform, app_version, fcm_token, last_ip_masked, session_id, last_seen_at, revoked_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NULL)
             ON CONFLICT (profile_id, device_id) DO UPDATE SET
                device_name = EXCLUDED.device_name,
                platform = EXCLUDED.platform,
                app_version = EXCLUDED.app_version,
                fcm_token = COALESCE(EXCLUDED.fcm_token, residents.devices.fcm_token),
                last_ip_masked = EXCLUDED.last_ip_masked,
                session_id = COALESCE(EXCLUDED.session_id, residents.devices.session_id),
                last_seen_at = NOW(),
                revoked_at = NULL",
        )
        .bind(profile_id)
        .bind(input.device_id)
        .bind(name_bounded)
        .bind(input.platform.as_str())
        .bind(input.app_version.as_deref())
        .bind(input.fcm_token.as_deref())
        .bind(ip_masked)
        .bind(session_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
        tx.commit().await.map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn check_device_session(
        &self,
        profile_id: Uuid,
        device_id: Uuid,
        jwt_session_id: Option<&str>,
    ) -> Result<DeviceSessionStatus, String> {
        let row = sqlx::query(
            "SELECT revoked_at, session_id FROM residents.devices
             WHERE profile_id = $1 AND device_id = $2",
        )
        .bind(profile_id)
        .bind(device_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        let Some(r) = row else {
            return Ok(DeviceSessionStatus::Missing);
        };
        let revoked_at: Option<DateTime<Utc>> = r.get("revoked_at");
        if revoked_at.is_some() {
            return Ok(DeviceSessionStatus::Revoked);
        }
        let stored_sid: Option<String> = r.get("session_id");
        if let (Some(stored), Some(presented)) = (stored_sid.as_deref(), jwt_session_id) {
            if stored != presented {
                return Ok(DeviceSessionStatus::SessionMismatch);
            }
        }
        Ok(DeviceSessionStatus::Active)
    }

    async fn list_active_devices(
        &self,
        profile_id: Uuid,
    ) -> Result<Vec<DeviceSessionView>, String> {
        let rows = sqlx::query(
            "SELECT id, device_id, device_name, platform, app_version, last_ip_masked, last_seen_at, created_at
             FROM residents.devices
             WHERE profile_id = $1 AND revoked_at IS NULL
             ORDER BY last_seen_at DESC",
        )
        .bind(profile_id)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .iter()
            .map(|r| DeviceSessionView {
                id: r.get("id"),
                device_id: r.get("device_id"),
                device_name: r.get("device_name"),
                platform: r.get("platform"),
                app_version: r.get("app_version"),
                last_ip_masked: r.get("last_ip_masked"),
                last_seen_at: r.get("last_seen_at"),
                created_at: r.get("created_at"),
            })
            .collect())
    }

    async fn revoke_device(&self, profile_id: Uuid, device_id: Uuid) -> Result<bool, String> {
        let res = sqlx::query(
            "UPDATE residents.devices
             SET revoked_at = NOW(), fcm_token = NULL, session_id = NULL
             WHERE profile_id = $1 AND device_id = $2 AND revoked_at IS NULL",
        )
        .bind(profile_id)
        .bind(device_id)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(res.rows_affected() > 0)
    }

    async fn revoke_all_devices_and_bump(
        &self,
        profile_id: Uuid,
        new_status: Option<&str>,
    ) -> Result<(), String> {
        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        sqlx::query(
            "UPDATE residents.devices SET revoked_at = NOW(), fcm_token = NULL, session_id = NULL
             WHERE profile_id = $1 AND revoked_at IS NULL",
        )
        .bind(profile_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        if let Some(status) = new_status {
            sqlx::query(
                "UPDATE residents.profiles SET token_revoked_before = date_trunc('second', NOW()), status = $2
                 WHERE id = $1",
            )
            .bind(profile_id)
            .bind(status)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
        } else {
            sqlx::query(
                "UPDATE residents.profiles SET token_revoked_before = date_trunc('second', NOW())
                 WHERE id = $1",
            )
            .bind(profile_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
        }
        tx.commit().await.map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn update_device_token(
        &self,
        profile_id: Uuid,
        req: &UpdateDeviceTokenRequest,
    ) -> Result<bool, String> {
        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        if let Some(tok) = req.fcm_token.as_deref() {
            claim_push_token(&mut tx, tok, profile_id, req.device_id).await?;
        }
        let res = sqlx::query(
            "UPDATE residents.devices
             SET fcm_token = $3,
                 app_version = COALESCE($4, app_version),
                 last_seen_at = NOW()
             WHERE profile_id = $1 AND device_id = $2 AND revoked_at IS NULL",
        )
        .bind(profile_id)
        .bind(req.device_id)
        .bind(req.fcm_token.as_deref())
        .bind(req.app_version.as_deref())
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
        if res.rows_affected() == 0 {
            return Ok(false);
        }
        tx.commit().await.map_err(|e| e.to_string())?;
        Ok(true)
    }

    async fn claim_requested_push_test(&self, profile: Uuid, device: Uuid) -> Result<bool, String> {
        // Claim atomically before sending so retries cannot notify twice.
        sqlx::query_scalar::<_, bool>(
            "DELETE FROM residents.pending_push_test t
             WHERE t.profile_id = $1 AND EXISTS (
                 SELECT FROM residents.devices d JOIN residents.profiles p ON p.id=d.profile_id
                 WHERE d.profile_id=t.profile_id AND d.device_id=$2 AND d.revoked_at IS NULL
                   AND d.platform='android' AND d.session_id IS NOT NULL
                   AND p.status='active' AND p.deleted_at IS NULL AND d.fcm_token IS NOT NULL)
             RETURNING expires_at > now()",
        )
        .bind(profile)
        .bind(device)
        .fetch_optional(&self.pool)
        .await
        .map(|v| v.unwrap_or(false))
        .map_err(|e| e.to_string())
    }

    async fn push_tokens(
        &self,
        profile_id: Uuid,
        device_id: Option<Uuid>,
        category: &str,
    ) -> Result<Vec<String>, String> {
        sqlx::query_scalar(
            "SELECT DISTINCT d.fcm_token
             FROM residents.devices d
             INNER JOIN residents.profiles p ON p.id = d.profile_id
             LEFT JOIN residents.user_preferences prefs ON prefs.profile_id = d.profile_id
             WHERE d.profile_id = $1 AND p.status = 'active' AND p.deleted_at IS NULL
               AND d.revoked_at IS NULL AND d.session_id IS NOT NULL
               AND d.platform IN ('android', 'ios')
               AND d.fcm_token IS NOT NULL AND d.fcm_token <> ''
               AND ($2::uuid IS NULL OR d.device_id = $2)
               AND CASE $3::text
                     WHEN 'billing' THEN COALESCE(prefs.billing_alerts, TRUE)
                     WHEN 'community' THEN COALESCE(prefs.cluster_announcements, TRUE)
                     WHEN 'estate' THEN COALESCE(prefs.estate_updates, FALSE)
                     WHEN 'test' THEN $2::uuid IS NOT NULL
                     ELSE FALSE
                   END
             LIMIT 12",
        )
        .bind(profile_id)
        .bind(device_id)
        .bind(category)
        .fetch_all(&self.pool)
        .await
        .map_err(|_| "Gagal membaca perangkat notifikasi".to_owned())
    }

    async fn remove_push_token(&self, profile_id: Uuid, stale_token: &str) -> Result<(), String> {
        sqlx::query("UPDATE residents.devices SET fcm_token = NULL WHERE profile_id = $1 AND fcm_token = $2")
            .bind(profile_id)
            .bind(stale_token)
            .execute(&self.pool)
            .await
            .map_err(|_| "Gagal membersihkan token kedaluwarsa".to_owned())?;
        Ok(())
    }

    async fn get_preferences(&self, profile_id: Uuid) -> Result<ResidentPreferences, String> {
        let row = sqlx::query(
            "SELECT billing_alerts, cluster_announcements, estate_updates, theme_mode, updated_at
             FROM residents.user_preferences WHERE profile_id = $1",
        )
        .bind(profile_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        if let Some(r) = row {
            return Ok(ResidentPreferences {
                billing_alerts: r.get("billing_alerts"),
                cluster_announcements: r.get("cluster_announcements"),
                estate_updates: r.get("estate_updates"),
                theme_mode: r.get("theme_mode"),
                updated_at: r.get("updated_at"),
            });
        }
        Ok(ResidentPreferences {
            billing_alerts: true,
            cluster_announcements: true,
            estate_updates: false,
            theme_mode: "system".to_owned(),
            updated_at: Utc::now(),
        })
    }

    async fn upsert_preferences(
        &self,
        profile_id: Uuid,
        req: &UpdatePreferencesRequest,
    ) -> Result<ResidentPreferences, String> {
        let row = sqlx::query(
            "INSERT INTO residents.user_preferences
                (profile_id, billing_alerts, cluster_announcements, estate_updates, theme_mode)
             VALUES ($1, $2, $3, $4, $5)
             ON CONFLICT (profile_id) DO UPDATE SET
                billing_alerts = EXCLUDED.billing_alerts,
                cluster_announcements = EXCLUDED.cluster_announcements,
                estate_updates = EXCLUDED.estate_updates,
                theme_mode = EXCLUDED.theme_mode
             RETURNING billing_alerts, cluster_announcements, estate_updates, theme_mode, updated_at",
        )
        .bind(profile_id)
        .bind(req.billing_alerts)
        .bind(req.cluster_announcements)
        .bind(req.estate_updates)
        .bind(req.theme_mode.as_str())
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(ResidentPreferences {
            billing_alerts: row.get("billing_alerts"),
            cluster_announcements: row.get("cluster_announcements"),
            estate_updates: row.get("estate_updates"),
            theme_mode: row.get("theme_mode"),
            updated_at: row.get("updated_at"),
        })
    }

    async fn list_consents(&self, profile_id: Uuid) -> Result<Vec<ConsentEvidence>, String> {
        let rows = sqlx::query(
            "SELECT id, consent_type, version, accepted_at
             FROM residents.consents WHERE profile_id = $1 ORDER BY accepted_at DESC",
        )
        .bind(profile_id)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .iter()
            .map(|r| ConsentEvidence {
                id: r.get("id"),
                consent_type: r.get("consent_type"),
                version: r.get("version"),
                accepted_at: r.get("accepted_at"),
            })
            .collect())
    }

    async fn insert_consent(
        &self,
        profile_id: Uuid,
        consent_type: &str,
        version: &str,
        ip_masked: &str,
    ) -> Result<(), String> {
        sqlx::query(
            "INSERT INTO residents.consents (profile_id, consent_type, version, ip_masked)
             VALUES ($1, $2, $3, $4)",
        )
        .bind(profile_id)
        .bind(consent_type)
        .bind(version)
        .bind(ip_masked)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn create_unit_claim(
        &self,
        profile_id: Uuid,
        req: &CreateUnitClaimRequest,
    ) -> Result<UnitClaimRecord, String> {
        let row = sqlx::query(
            "INSERT INTO residents.unit_claims
                (profile_id, cluster_slug, block, house_number, relation, contact_phone_e164, note, proof_storage_key)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
             RETURNING id, profile_id, cluster_slug, block, house_number, relation,
                       contact_phone_e164, note, proof_storage_key, status,
                       reviewed_by, reviewed_at, review_note, created_at, updated_at",
        )
        .bind(profile_id)
        .bind(&req.cluster_slug)
        .bind(&req.block)
        .bind(&req.house_number)
        .bind(req.relation.as_str())
        .bind(&req.contact_phone_e164)
        .bind(req.note.as_deref())
        .bind(req.proof_storage_key.as_deref())
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(Self::map_unit_claim(&row))
    }

    async fn list_my_unit_claims(&self, profile_id: Uuid) -> Result<Vec<UnitClaimRecord>, String> {
        let rows = sqlx::query(
            "SELECT id, profile_id, cluster_slug, block, house_number, relation,
                    contact_phone_e164, note, proof_storage_key, status,
                    reviewed_by, reviewed_at, review_note, created_at, updated_at
             FROM residents.unit_claims WHERE profile_id = $1 ORDER BY created_at DESC",
        )
        .bind(profile_id)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows.iter().map(Self::map_unit_claim).collect())
    }

    async fn list_all_unit_claims(
        &self,
        status: Option<&str>,
        limit: i64,
    ) -> Result<Vec<UnitClaimRecord>, String> {
        let rows = sqlx::query(
            "SELECT id, profile_id, cluster_slug, block, house_number, relation,
                    contact_phone_e164, note, proof_storage_key, status,
                    reviewed_by, reviewed_at, review_note, created_at, updated_at
             FROM residents.unit_claims
             WHERE ($1::TEXT IS NULL OR status = $1)
             ORDER BY created_at DESC
             LIMIT $2",
        )
        .bind(status)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows.iter().map(Self::map_unit_claim).collect())
    }

    async fn review_unit_claim(
        &self,
        claim_id: Uuid,
        reviewer_id: Uuid,
        status: &str,
        unit_id: Option<Uuid>,
        valid_from: Option<NaiveDate>,
        valid_to: Option<NaiveDate>,
        review_note: Option<&str>,
    ) -> Result<UnitClaimRecord, String> {
        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        let row = sqlx::query(
            "UPDATE residents.unit_claims
             SET status = $2, reviewed_by = $3, reviewed_at = NOW(), review_note = $4
             WHERE id = $1 AND status = 'pending'
             RETURNING id, profile_id, cluster_slug, block, house_number, relation,
                       contact_phone_e164, note, proof_storage_key, status,
                       reviewed_by, reviewed_at, review_note, created_at, updated_at",
        )
        .bind(claim_id)
        .bind(status)
        .bind(reviewer_id)
        .bind(review_note)
        .fetch_optional(&mut *tx)
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "NOT_FOUND: klaim unit pending tidak ditemukan".to_owned())?;

        let claim = Self::map_unit_claim(&row);
        if status == "approved" {
            let target_unit = unit_id.ok_or_else(|| "NOT_FOUND: unit_id kosong".to_owned())?;
            let vf = valid_from.unwrap_or_else(|| Utc::now().date_naive());
            sqlx::query(
                "INSERT INTO residents.occupancies
                    (profile_id, unit_id, relation, valid_from, valid_to, status, approved_by, approved_at)
                 VALUES ($1, $2, $3, $4, $5, 'active', $6, NOW())",
            )
            .bind(claim.profile_id)
            .bind(target_unit)
            .bind(&claim.relation)
            .bind(vf)
            .bind(valid_to)
            .bind(reviewer_id)
            .execute(&mut *tx)
            .await
            .map_err(|e| e.to_string())?;
        }

        tx.commit().await.map_err(|e| e.to_string())?;
        Ok(claim)
    }

    async fn create_identity_request(
        &self,
        profile_id: Uuid,
        field: &str,
        old_masked: Option<&str>,
        requested: &str,
        reason: Option<&str>,
    ) -> Result<IdentityChangeRecord, String> {
        let row = sqlx::query(
            "INSERT INTO residents.identity_change_requests
                (profile_id, field_name, old_value_masked, requested_value, reason)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING id, profile_id, field_name, old_value_masked, requested_value,
                       reason, status, reviewed_by, reviewed_at, review_note, created_at, updated_at",
        )
        .bind(profile_id)
        .bind(field)
        .bind(old_masked)
        .bind(requested)
        .bind(reason)
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(Self::map_identity_req(&row))
    }

    async fn list_my_identity_requests(
        &self,
        profile_id: Uuid,
    ) -> Result<Vec<IdentityChangeRecord>, String> {
        let rows = sqlx::query(
            "SELECT id, profile_id, field_name, old_value_masked, requested_value,
                    reason, status, reviewed_by, reviewed_at, review_note, created_at, updated_at
             FROM residents.identity_change_requests WHERE profile_id = $1 ORDER BY created_at DESC",
        )
        .bind(profile_id)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows.iter().map(Self::map_identity_req).collect())
    }

    async fn list_all_identity_requests(
        &self,
        status: Option<&str>,
        limit: i64,
    ) -> Result<Vec<IdentityChangeRecord>, String> {
        let rows = sqlx::query(
            "SELECT id, profile_id, field_name, old_value_masked, requested_value,
                    reason, status, reviewed_by, reviewed_at, review_note, created_at, updated_at
             FROM residents.identity_change_requests
             WHERE ($1::TEXT IS NULL OR status = $1)
             ORDER BY created_at DESC
             LIMIT $2",
        )
        .bind(status)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows.iter().map(Self::map_identity_req).collect())
    }

    async fn review_identity_request(
        &self,
        request_id: Uuid,
        reviewer_id: Uuid,
        status: &str,
        review_note: Option<&str>,
    ) -> Result<IdentityChangeRecord, String> {
        let row = sqlx::query(
            "UPDATE residents.identity_change_requests
             SET status = $2, reviewed_by = $3, reviewed_at = NOW(), review_note = $4
             WHERE id = $1 AND status = 'pending'
             RETURNING id, profile_id, field_name, old_value_masked, requested_value,
                       reason, status, reviewed_by, reviewed_at, review_note, created_at, updated_at",
        )
        .bind(request_id)
        .bind(status)
        .bind(reviewer_id)
        .bind(review_note)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?
        .ok_or_else(|| "NOT_FOUND: pengajuan identitas pending tidak ditemukan".to_owned())?;
        Ok(Self::map_identity_req(&row))
    }

    async fn apply_profile_identity_change(
        &self,
        profile_id: Uuid,
        field_name: &str,
        new_value: &str,
    ) -> Result<(), String> {
        match field_name {
            "full_name" => {
                sqlx::query("UPDATE residents.profiles SET full_name = $2 WHERE id = $1")
                    .bind(profile_id)
                    .bind(new_value)
                    .execute(&self.pool)
                    .await
                    .map_err(|e| e.to_string())?;
            }
            "phone_e164" => {
                sqlx::query("UPDATE residents.profiles SET phone_e164 = $2 WHERE id = $1")
                    .bind(profile_id)
                    .bind(new_value)
                    .execute(&self.pool)
                    .await
                    .map_err(|e| e.to_string())?;
            }
            "email" => {
                sqlx::query("UPDATE residents.profiles SET email = LOWER($2) WHERE id = $1")
                    .bind(profile_id)
                    .bind(new_value)
                    .execute(&self.pool)
                    .await
                    .map_err(|e| e.to_string())?;
            }
            _ => {}
        }
        Ok(())
    }

    async fn create_deletion_request(
        &self,
        profile_id: Uuid,
        reason: Option<&str>,
    ) -> Result<DeletionRequestRecord, String> {
        let row = sqlx::query(
            "INSERT INTO residents.deletion_requests (profile_id, reason)
             VALUES ($1, $2)
             RETURNING id, profile_id, reason, status, requested_at, processed_at",
        )
        .bind(profile_id)
        .bind(reason)
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(DeletionRequestRecord {
            id: row.get("id"),
            profile_id: row.get("profile_id"),
            reason: row.get("reason"),
            status: row.get("status"),
            requested_at: row.get("requested_at"),
            processed_at: row.get("processed_at"),
        })
    }

    async fn find_pending_invitations(
        &self,
        email: &str,
        unit_id: Option<Uuid>,
    ) -> Result<Vec<InvitationRecord>, String> {
        let rows = sqlx::query(
            "SELECT id, email, full_name, phone_e164, unit_id, relation, valid_from, valid_to,
                    code_hash, attempts, max_attempts, expires_at, accepted_at, revoked_at
             FROM residents.invitations
             WHERE LOWER(email) = LOWER($1)
               AND ($2::UUID IS NULL OR unit_id = $2)
               AND accepted_at IS NULL
               AND revoked_at IS NULL
             ORDER BY created_at DESC",
        )
        .bind(email)
        .bind(unit_id)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .into_iter()
            .map(|r| InvitationRecord {
                id: r.get("id"),
                email: r.get("email"),
                full_name: r.get("full_name"),
                phone_e164: r.get("phone_e164"),
                unit_id: r.get("unit_id"),
                relation: r.get("relation"),
                valid_from: r.get("valid_from"),
                valid_to: r.get("valid_to"),
                code_hash: r.get("code_hash"),
                attempts: r.get("attempts"),
                max_attempts: r.get("max_attempts"),
                expires_at: r.get("expires_at"),
                accepted_at: r.get("accepted_at"),
                revoked_at: r.get("revoked_at"),
            })
            .collect())
    }

    async fn increment_invitation_attempts(&self, invitation_id: Uuid) -> Result<i32, String> {
        let attempts: Option<i32> = sqlx::query_scalar(
            "UPDATE residents.invitations
             SET attempts = attempts + 1
             WHERE id = $1
               AND accepted_at IS NULL
               AND revoked_at IS NULL
               AND expires_at > NOW()
               AND attempts < max_attempts
             RETURNING attempts",
        )
        .bind(invitation_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(attempts.unwrap_or(i32::MAX))
    }

    async fn complete_activation_tx(
        &self,
        invitation: &InvitationRecord,
        profile_id: Uuid,
        email: &str,
        full_name: &str,
        phone_e164: Option<&str>,
        device: &DeviceInput,
        ip_masked: &str,
        privacy_ver: &str,
        terms_ver: &str,
    ) -> Result<(), String> {
        let mut tx = self.pool.begin().await.map_err(|e| e.to_string())?;
        // accepted_profile_id has an immediate FK. Create the referenced row
        // first, then atomically claim the invitation. A concurrent redemption,
        // revocation or expiry rolls the new profile back with this transaction.
        sqlx::query(
            "INSERT INTO residents.profiles
                (id, full_name, email, phone_e164, email_verified_at, status, tier)
             VALUES ($1, $2, LOWER($3), $4, NOW(), 'active', 'unit_verified')",
        )
        .bind(profile_id)
        .bind(full_name)
        .bind(email)
        .bind(phone_e164)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        let marked = sqlx::query(
            "UPDATE residents.invitations
             SET accepted_at = NOW(), accepted_profile_id = $2
             WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL
               AND expires_at > clock_timestamp() AND lower(email)=lower($3)
               AND unit_id=$4 AND (valid_to IS NULL OR valid_to >= CURRENT_DATE)",
        )
        .bind(invitation.id)
        .bind(profile_id)
        .bind(email)
        .bind(invitation.unit_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;
        if marked.rows_affected() != 1 {
            return Err("CONFLICT: undangan sudah digunakan".to_owned());
        }

        sqlx::query(
            "INSERT INTO residents.occupancies
                (profile_id, unit_id, relation, valid_from, valid_to, status, approved_at)
             VALUES ($1, $2, $3, $4, $5, 'active', NOW())",
        )
        .bind(profile_id)
        .bind(invitation.unit_id)
        .bind(&invitation.relation)
        .bind(invitation.valid_from)
        .bind(invitation.valid_to)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        sqlx::query(
            "INSERT INTO residents.user_preferences (profile_id) VALUES ($1)
             ON CONFLICT (profile_id) DO NOTHING",
        )
        .bind(profile_id)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        sqlx::query(
            "INSERT INTO residents.consents (profile_id, consent_type, version, ip_masked)
             VALUES ($1, 'privacy', $2, $4), ($1, 'terms', $3, $4)",
        )
        .bind(profile_id)
        .bind(privacy_ver)
        .bind(terms_ver)
        .bind(ip_masked)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        if let Some(tok) = device.fcm_token.as_deref() {
            claim_push_token(&mut tx, tok, profile_id, device.device_id).await?;
        }
        let device_name: String = device
            .device_name
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("Perangkat MyTKI")
            .chars()
            .take(120)
            .collect();
        sqlx::query(
            "INSERT INTO residents.devices
                (profile_id, device_id, device_name, platform, app_version, fcm_token, last_ip_masked, last_seen_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())",
        )
        .bind(profile_id)
        .bind(device.device_id)
        .bind(device_name)
        .bind(device.platform.as_str())
        .bind(device.app_version.as_deref())
        .bind(device.fcm_token.as_deref())
        .bind(ip_masked)
        .execute(&mut *tx)
        .await
        .map_err(|e| e.to_string())?;

        tx.commit().await.map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn ensure_profile_for_verified_user(
        &self,
        user_id: Uuid,
        email: &str,
        full_name: &str,
        phone_e164: Option<&str>,
    ) -> Result<ResidentProfileRecord, String> {
        let row = sqlx::query(
            "INSERT INTO residents.profiles
                (id, full_name, email, phone_e164, email_verified_at, status, tier)
             VALUES ($1, $2, LOWER($3), $4, NOW(), 'pending', 'account_verified')
             ON CONFLICT (id) DO UPDATE SET email_verified_at = COALESCE(residents.profiles.email_verified_at, NOW())
             RETURNING id, official_resident_code, full_name, email, phone_e164, email_verified_at,
                       status, tier, token_revoked_before, deleted_at, created_at, updated_at",
        )
        .bind(user_id)
        .bind(full_name)
        .bind(email)
        .bind(phone_e164)
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(Self::map_profile(&row))
    }

    async fn admin_create_invitation(
        &self,
        id: Uuid,
        admin_id: Uuid,
        email: &str,
        full_name: &str,
        phone_e164: Option<&str>,
        unit_id: Uuid,
        relation: &str,
        valid_from: NaiveDate,
        valid_to: Option<NaiveDate>,
        code_hash: &str,
        expires_at: DateTime<Utc>,
    ) -> Result<InvitationSummary, String> {
        let row = sqlx::query(
            "INSERT INTO residents.invitations
                (id, email, full_name, phone_e164, unit_id, relation, valid_from, valid_to, code_hash, expires_at, created_by)
             VALUES ($1, LOWER($2), $3, $4, $5, $6, $7, $8, $9, $10, $11)
             RETURNING id, email, full_name, unit_id, relation, valid_from, valid_to,
                       attempts, max_attempts, expires_at, accepted_at, revoked_at, created_by, created_at",
        )
        .bind(id)
        .bind(email)
        .bind(full_name)
        .bind(phone_e164)
        .bind(unit_id)
        .bind(relation)
        .bind(valid_from)
        .bind(valid_to)
        .bind(code_hash)
        .bind(expires_at)
        .bind(admin_id)
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(Self::map_invitation_summary(&row))
    }

    async fn admin_list_invitations(&self, limit: i64) -> Result<Vec<InvitationSummary>, String> {
        let rows = sqlx::query(
            "SELECT id, email, full_name, unit_id, relation, valid_from, valid_to,
                    attempts, max_attempts, expires_at, accepted_at, revoked_at, created_by, created_at
             FROM residents.invitations ORDER BY created_at DESC LIMIT $1",
        )
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows.iter().map(Self::map_invitation_summary).collect())
    }

    async fn admin_revoke_invitation(&self, id: Uuid) -> Result<bool, String> {
        let res = sqlx::query(
            "UPDATE residents.invitations SET revoked_at = NOW()
             WHERE id = $1 AND accepted_at IS NULL AND revoked_at IS NULL",
        )
        .bind(id)
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(res.rows_affected() > 0)
    }

    async fn admin_list_occupancies(
        &self,
        profile_id: Option<Uuid>,
        limit: i64,
    ) -> Result<Vec<AdminOccupancyView>, String> {
        let rows = sqlx::query(
            "SELECT o.id AS occupancy_id, p.id AS profile_id, p.full_name, p.email,
                    u.id AS unit_id, u.official_unit_code,
                    c.slug AS cluster_slug, c.name AS cluster_name,
                    u.block, u.house_number, u.unit_label,
                    o.relation, o.valid_from, o.valid_to, o.status
             FROM residents.occupancies o
             INNER JOIN residents.profiles p ON p.id = o.profile_id
             INNER JOIN residents.units u ON u.id = o.unit_id
             INNER JOIN residents.clusters c ON c.id = u.cluster_id
             WHERE ($1::UUID IS NULL OR o.profile_id = $1)
             ORDER BY o.created_at DESC
             LIMIT $2",
        )
        .bind(profile_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .iter()
            .map(|row| AdminOccupancyView {
                occupancy_id: row.get("occupancy_id"),
                profile_id: row.get("profile_id"),
                full_name: row.get("full_name"),
                email: row.get("email"),
                unit_id: row.get("unit_id"),
                official_unit_code: row.get("official_unit_code"),
                cluster_slug: row.get("cluster_slug"),
                cluster_name: row.get("cluster_name"),
                block: row.get("block"),
                house_number: row.get("house_number"),
                unit_label: row.get("unit_label"),
                relation: row.get("relation"),
                valid_from: row.get("valid_from"),
                valid_to: row.get("valid_to"),
                status: row.get("status"),
            })
            .collect())
    }

    async fn admin_create_occupancy(
        &self,
        admin_id: Uuid,
        req: &AdminCreateOccupancyRequest,
    ) -> Result<Uuid, String> {
        let id: Uuid = sqlx::query_scalar(
            "INSERT INTO residents.occupancies
                (profile_id, unit_id, relation, valid_from, valid_to, status, approved_by, approved_at)
             VALUES ($1, $2, $3, $4, $5, 'active', $6, NOW())
             RETURNING id",
        )
        .bind(req.profile_id)
        .bind(req.unit_id)
        .bind(req.relation.as_str())
        .bind(req.valid_from)
        .bind(req.valid_to)
        .bind(admin_id)
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(id)
    }

    async fn admin_update_occupancy(
        &self,
        admin_id: Uuid,
        occupancy_id: Uuid,
        req: &AdminUpdateOccupancyRequest,
    ) -> Result<Option<Uuid>, String> {
        let clear_vt = req.clear_valid_to.unwrap_or(false);
        let profile_id: Option<Uuid> = sqlx::query_scalar(
            "UPDATE residents.occupancies
             SET status = COALESCE($2, status),
                 valid_to = CASE WHEN $3 THEN NULL ELSE COALESCE($4, valid_to) END,
                 revoke_reason = CASE WHEN $2 = 'active' THEN NULL ELSE COALESCE($5, revoke_reason) END,
                 revoked_by = CASE WHEN $2 = 'revoked' THEN $6 WHEN $2 = 'active' THEN NULL ELSE revoked_by END,
                 revoked_at = CASE WHEN $2 = 'revoked' THEN NOW() WHEN $2 = 'active' THEN NULL ELSE revoked_at END
             WHERE id = $1
             RETURNING profile_id",
        )
        .bind(occupancy_id)
        .bind(req.status.as_deref())
        .bind(clear_vt)
        .bind(req.valid_to)
        .bind(req.revoke_reason.as_deref())
        .bind(admin_id)
        .fetch_optional(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(profile_id)
    }

    async fn admin_refresh_tier(
        &self,
        profile_id: Uuid,
        today: NaiveDate,
    ) -> Result<ResidentTier, String> {
        let count: i64 = sqlx::query_scalar(
            "SELECT COUNT(*) FROM residents.occupancies o
             INNER JOIN residents.units u ON u.id = o.unit_id
             WHERE o.profile_id = $1
               AND o.status = 'active'
               AND o.valid_from <= $2
               AND (o.valid_to IS NULL OR o.valid_to >= $2)
               AND u.is_active = TRUE",
        )
        .bind(profile_id)
        .bind(today)
        .fetch_one(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        let tier = if count > 0 {
            ResidentTier::UnitVerified
        } else {
            ResidentTier::AccountVerified
        };
        sqlx::query("UPDATE residents.profiles SET tier = $2 WHERE id = $1")
            .bind(profile_id)
            .bind(tier.as_str())
            .execute(&self.pool)
            .await
            .map_err(|e| e.to_string())?;
        Ok(tier)
    }

    async fn append_audit(&self, event: &NewResidentAuditEvent) -> Result<(), String> {
        sqlx::query(
            "INSERT INTO residents_audit.logs
                (actor_id, actor_kind, action, resource_type, resource_id, summary, ip_masked, request_id)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
        )
        .bind(event.actor_id)
        .bind(event.actor_kind)
        .bind(event.action)
        .bind(event.resource_type)
        .bind(event.resource_id.as_deref())
        .bind(&event.summary)
        .bind(event.ip_masked.as_deref())
        .bind(event.request_id.as_deref())
        .execute(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    async fn list_audit_logs(
        &self,
        limit: i64,
        before_created_at: Option<DateTime<Utc>>,
        before_id: Option<Uuid>,
    ) -> Result<Vec<ResidentAuditEntry>, String> {
        let rows = sqlx::query(
            "SELECT id, actor_id, actor_kind, action, resource_type, resource_id, summary, ip_masked, request_id, created_at
             FROM residents_audit.logs
             WHERE (
                 $1::TIMESTAMPTZ IS NULL
                 OR created_at < $1
                 OR (created_at = $1 AND ($2::UUID IS NULL OR id < $2))
             )
             ORDER BY created_at DESC, id DESC
             LIMIT $3",
        )
        .bind(before_created_at)
        .bind(before_id)
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .map_err(|e| e.to_string())?;
        Ok(rows
            .iter()
            .map(|r| ResidentAuditEntry {
                id: r.get("id"),
                actor_id: r.get("actor_id"),
                actor_kind: r.get("actor_kind"),
                action: r.get("action"),
                resource_type: r.get("resource_type"),
                resource_id: r.get("resource_id"),
                summary: r.get("summary"),
                ip_masked: r.get("ip_masked"),
                request_id: r.get("request_id"),
                created_at: r.get("created_at"),
            })
            .collect())
    }
}
