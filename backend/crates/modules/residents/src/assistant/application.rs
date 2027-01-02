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
    // A keyword by itself (e.g. "PIN belum masuk", "token listrik") is not a credential.
    Regex::new(
        r"(?ix)
        \b(?:otp|pin|kode(?:\s+(?:verifikasi|pemulihan|masuk|rahasia))?)\s*(?:(?:saya|aku|adalah|nya)\s*)*[:=-]?\s*\d(?:[\s.-]?\d){3,7}\b
        | ^\s*\d{6}\s*$
        | \b(?:nik|ktp|rekening|va)\b\s*(?:saya\s*)?[:=]?\s*\d(?:[\s.-]?\d){5,}\b
        | \b(?:sandi|password|token|bearer|pin)\b\s*(?:saya\s*)?(?:[:=]|\badalah\b)\s*\S{3,}
        | \b(?:sandi|password|token)\b\s+(?:saya\s+)?(?:\S*\d\S{3,}|\S{3,}\d\S*|\S{4,}[!@%$&*]\S*)
        | \b(?:sandi|password|token)\s+saya\s+(?:ini|yaitu)\s+\S{5,}
        | \bbearer\s+[a-z0-9_.-]{6,}
        | \bsk-[a-z0-9_-]{10,}
        | \beyJ[a-z0-9_-]+\.[a-z0-9_-]+\.[a-z0-9_-]+
        | [\w.%+-]+@[\w.-]+\.\w+
        | \b\d(?:[\s.-]?\d){8,}\b
        | \b(?:jl\.?|jalan|blok)\s+[\w-]+.{0,45}\b(?:no\.?|nomor|rumah)\s*\d+
        | \b(?:kode\s+)?undangan\s*(?:saya\s*)?[:=]?\s*[a-z2-9]{10}\b
    ",
    )
});

fn sensitive(text: &str) -> bool {
    SENSITIVE
        .as_ref()
        .map_or(true, |pattern| pattern.is_match(text))
}

pub(super) fn clean_history(history: &mut Vec<(String, String)>) {
    history.retain(|(q, a)| !sensitive(q) && !sensitive(a));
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
            "Pesan ini tampaknya memuat data pribadi. Samarkan bagian tersebut lalu kirim lagi."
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
        "tagihan",
        "nota ",
        "nota saya",
        "kwitansi",
        "kuitansi",
        "riwayat bayar",
        "bukti bayar",
        "bukti pembayaran",
        "tunggakan",
        "cicilan saya",
        "rekening",
        "nomor unit",
        "akun aku",
        "profil saya",
        "kode undangan",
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
    fn ordinary_help_and_past_private_turns_do_not_block_chat() {
        for q in [
            "Gimana cara ganti kata sandi sekarang?",
            "Kenapa OTP belum masuk?",
            "Kode OTP tidak terkirim",
            "Reset PIN aplikasi",
            "rekening tujuan pembayaran",
            "Apakah saya punya tagihan?",
            "Nomor rekening pengelola",
            "Token listrik habis",
            "Lupa kata sandi saya bagaimana",
            "Kata sandi saya hilang",
            "Bagaimana cara melihat nota bulan lalu?",
            "OTP 6 digit tidak masuk",
        ] {
            assert!(!sensitive(q), "{q}");
        }
        let mut history = vec![
            ("Tagihan".into(), "Hubungi 081234567890".into()),
            ("nomor KTP 3209123011230004".into(), "".into()),
            ("Panduan".into(), "Buka Akun.".into()),
        ];
        clean_history(&mut history);
        assert_eq!(
            history,
            vec![("Panduan".to_string(), "Buka Akun.".to_string())]
        );
        assert!(!public_search("Bukti pembayaran terbaru", true, false));
    }

    #[test]
    fn secrets_are_rejected() {
        for text in [
            "kode OTP 123456",
            "654321",
            "OTP saya 901-234",
            "PIN: 1357",
            "password Saya abc123!",
            "kode undangan ABCD2345TT",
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
