//! Customer inquiries module: public write-only submit (strict validation + rate limit)
//! and RBAC-protected admin workflow management.

pub mod application;
pub mod domain;
pub mod infrastructure;
pub mod presentation;

pub use application::{ClusterLookup, InquiriesService, UserExistsLookup};
pub use domain::{
    InquiryAnalytics, InquiryDailyBucket, InquiryReceipt, InquiryRecord, InquiryRepository,
    NewInquiry,
};
pub use infrastructure::PgInquiryRepository;
pub use presentation::{admin_router, public_router, InquiriesState, UpdateInquiryRequest};
