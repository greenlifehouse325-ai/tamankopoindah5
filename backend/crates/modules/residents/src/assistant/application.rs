use std::sync::LazyLock;

use base64::{engine::general_purpose::STANDARD, Engine};
use chrono::Utc;
use regex::Regex;
use tki_http_common::AppError;

use super::domain::{Media, Question, VerifiedContext, MAX_MEDIA_BYTES};
use crate::{ResidentPrincipal, ResidentsService};

// Prevent accidental disclosure of common secrets / identity fields. Do not
// attach raw account records, device headers, addresses or file system paths.
static SENSITIVE: LazyLock<Result<Regex, regex::Error>> = LazyLock::new(|| {
    Regex::new(
        r"(?ix)(?:\b(?:bearer|otp|pin|sandi|password|nik|ktp|rekening|token)\s*(?:saya\s*)?[:=]?\s*[\d\w\-_.]{5,}|\bsk-[a-z0-9_-]{10,}|\beyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+|[\w.%+-]+@[\w.-]+\.\w+|\b\d(?:[\s.-]?\d){8,}\b|\b(?:jl\.?|jalan|blok)\s+[\w-]+.{0,45}\b(?:no\.?|nomor|rumah)\s*\d+)",
    )
});

fn sensitive(text: &str) -> bool {
    SENSITIVE
        .as_ref()
        .map_or(true, |pattern| pattern.is_match(text))
}

pub(super) fn validate(input: &Question) -> Result<(), AppError> {
    if (input.message.trim().is_empty() && input.files.is_empty())
        || input.message.len() > 4096
        || input.history.len() > 3
        || input
            .history
            .iter()
            .map(|(q, a)| q.len() + a.len())
            .sum::<usize>()
            > 8192
        || input.files.len() > 2
    {
        return Err(AppError::BadRequest(
            "Ringkas pertanyaan dan pilih maksimal dua lampiran.".into(),
        ));
    }
    if sensitive(&input.message)
        || input
            .history
            .iter()
            .any(|(q, a)| sensitive(q) || sensitive(a))
    {
        return Err(AppError::BadRequest(
            "Hapus nomor identitas, alamat, email, kata sandi atau kode rahasia sebelum bertanya."
                .into(),
        ));
    }
    let mut total = 0;
    for (kind, data) in &input.files {
        let bytes = STANDARD
            .decode(data)
            .map_err(|_| AppError::BadRequest("Lampiran tidak terbaca.".into()))?;
        total += bytes.len();
        if total > MAX_MEDIA_BYTES {
            return Err(AppError::PayloadTooLarge(
                "Ukuran lampiran melebihi 1,25 MB.".into(),
            ));
        }
        let valid = match kind {
            Media::Photo => bytes.starts_with(b"\x89PNG\r\n\x1a\n"),
            Media::Pdf => {
                bytes.starts_with(b"%PDF-")
                    && bytes.windows(5).rev().take(1024).any(|w| w == b"%%EOF")
            }
        };
        if !valid {
            return Err(AppError::BadRequest("Format lampiran tidak valid.".into()));
        }
    }
    Ok(())
}

pub(super) fn public_search(message: &str, requested: bool, attachments: bool) -> bool {
    if attachments {
        return false;
    }
    let text = message.to_lowercase();
    let private = [
        "tagihan saya",
        "tagihan aku",
        "akun saya",
        "unit saya",
        "rumah saya",
        "nomor saya",
        "data saya",
        "penghuni lain",
        "otp",
        "kata sandi",
        "pembayaran saya",
        "password",
        "alamat saya",
    ];
    if private.iter().any(|v| text.contains(v)) {
        return false;
    }
    requested
        || [
            "cari di web",
            "cari di internet",
            "cari web",
            "berita terbaru",
            "terkini",
            "terbaru",
            "cuaca",
            "harga hari ini",
            "sumber web",
            "berita hari ini",
            "lalu lintas",
        ]
        .iter()
        .any(|term| text.contains(term))
}

pub(super) async fn context(
    service: &ResidentsService,
    principal: &ResidentPrincipal,
    question: &str,
    web_search: bool,
) -> Result<VerifiedContext, AppError> {
    let lower = question.to_lowercase();
    // Only session-bound reads. Never accept an identifier provided in a prompt.
    let unit_count = if !web_search
        && [
            "unit",
            "hunian saya",
            "rumah saya",
            "verifikasi",
            "milik saya",
        ]
        .iter()
        .any(|term| lower.contains(term))
    {
        Some(service.my_units(principal).await?.len())
    } else {
        None
    };
    let references = if web_search {
        Vec::new()
    } else {
        service
            .assistant_usage()?
            .retrieve(question)
            .await
            .map_err(AppError::Internal)?
    };
    Ok(VerifiedContext {
        unit_count,
        references,
        checked_at: (Utc::now() + chrono::Duration::hours(7))
            .format("%Y-%m-%d %H:%M WIB")
            .to_string(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::assistant::domain::Model;

    #[test]
    fn question_requires_valid_content() {
        let mut q = Question {
            message: String::new(),
            history: vec![],
            files: vec![],
            thinking: false,
            web_search: false,
            model: Model::Luna,
        };
        assert!(validate(&q).is_err());
        q.message = "Bagaimana cara cek tagihan IPL?".into();
        assert!(validate(&q).is_ok());
        q.files.push((Media::Pdf, STANDARD.encode(b"not a PDF")));
        assert!(validate(&q).is_err());
        q.files.clear();
        q.files
            .push((Media::Pdf, STANDARD.encode(b"%PDF-1.4\n%%EOF")));
        assert!(validate(&q).is_ok());
        assert!(q.reserve_cost() > q.model.cost(1000, 500));
        q.history
            .push(("nomor saya 081234567890".to_owned(), String::new()));
        assert!(validate(&q).is_err());
    }

    #[test]
    fn web_search_is_separate_from_files_and_private_data() {
        assert!(public_search("Cuaca Bandung", false, false));
        assert!(public_search("Siapa penemu lampu?", true, false));
        assert!(!public_search("Berapa tagihan saya terbaru?", true, false));
        assert!(!public_search("Berita terbaru", true, true));
    }
    #[test]
    fn secrets_are_rejected() {
        for text in [
            "kode OTP 123456",
            "nama@example.org",
            "blok F no 15",
            "password: rahasiaku",
            "3170001234567890",
        ] {
            assert!(sensitive(text));
        }
        assert!(!sensitive("Lupa kata sandi, bagaimana mengubahnya?"));
    }
}
