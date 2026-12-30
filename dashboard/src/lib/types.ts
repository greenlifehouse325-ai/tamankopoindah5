export interface AuthPrincipal {
  id: string;
  email: string | null;
  name: string;
  is_api_key: boolean;
  roles: string[];
  permissions: string[];
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  roles: string[];
  permissions: string[];
}

export interface UserBrief {
  id: string;
  email: string;
  full_name: string;
}

export interface LoginResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in_secs: number;
  user: UserProfile;
}

export interface MarketingContact {
  id: string;
  name: string;
  phone: string;
  sort_order: number;
  is_active: boolean;
}

export interface SiteSettings {
  name: string;
  tagline: string;
  phone: string;
  phoneHref: string;
  email: string;
  address: string;
  hours: string[];
  instagram: string;
  maps: string;
  office_lat?: number | null;
  office_lng?: number | null;
  office_maps_url?: string | null;
  marketing: MarketingContact[];
}

export interface UnitRecord {
  id: string;
  cluster_id: string;
  slug: string;
  name: string;
  building: number;
  land: number;
  building_label?: string | null;
  land_label?: string | null;
  bedrooms: number;
  bathrooms: number;
  bedrooms_label?: string | null;
  bathrooms_label?: string | null;
  carports: number;
  floors: number;
  note?: string | null;
  price_label?: string | null;
  image: string;
  floorplan: string | null;
  image_asset_id: string | null;
  floorplan_asset_id: string | null;
  is_sold: boolean;
  sort_order: number;
}

export interface ClusterGalleryItem {
  id: string;
  image_key: string;
  caption: string;
  asset_id: string | null;
  sort_order: number;
}

export interface ClusterDetail {
  id: string;
  slug: string;
  name: string;
  category: 'residential' | 'commercial';
  tagline: string;
  description: string;
  hero: string;
  hero_asset_id?: string | null;
  gallery: string[];
  captions: string[];
  gallery_items?: ClusterGalleryItem[];
  siteplan: string | null;
  siteplan_asset_id?: string | null;
  features: string[];
  units: UnitRecord[];
  source: string | null;
  label: string | null;
  availability: string | null;
  soldUnits: string[];
  video: string | null;
  video_asset_id?: string | null;
  is_published: boolean;
  is_featured?: boolean;
  sort_order: number;
}

export interface FacilityRecord {
  id: string;
  slug: string;
  name: string;
  label: string;
  description: string;
  image: string;
  image_asset_id: string | null;
  items: string[];
  sort_order: number;
  is_published: boolean;
}

export interface ArticleBlock {
  type: 'paragraph' | 'heading';
  text: string;
}

export interface ArticleDetail {
  id: string;
  slug: string;
  title: string;
  date: string;
  category: string;
  image: string;
  image_asset_id: string | null;
  excerpt: string;
  blocks: ArticleBlock[];
  source: string | null;
  external_source_url?: string | null;
  focal_position?: string | null;
  editorial_slot?: string | null;
  readingMinutes: number;
  is_published: boolean;
  updated_at: string;
}

export interface BrochureRecord {
  id: string;
  slug: string;
  cluster_slug: string | null;
  title: string;
  subtitle: string | null;
  file_path: string;
  asset_id: string | null;
  cover_path?: string | null;
  cover_asset_id?: string | null;
  unit_page_map?: Record<string, number>;
  pages: number;
  size_label: string;
  edition: 'main' | 'print' | 'map';
  sort_order: number;
  is_published: boolean;
}

export interface VideoRecord {
  id: string;
  slug: string;
  title: string;
  duration: string;
  poster_path: string;
  video_path: string;
  poster_asset_id: string | null;
  video_asset_id: string | null;
  sort_order: number;
  is_published: boolean;
}

export interface FaqRecord {
  id: string;
  question: string;
  answer: string;
  link_label: string | null;
  link_href: string | null;
  sort_order: number;
  is_published: boolean;
}

export interface DestinationRecord {
  id: string;
  facility_slug: string;
  label: string;
  address: string;
  query: string;
  place_id: string | null;
  image: string;
  image_asset_id: string | null;
  alt: string;
  position: string | null;
  is_wide: boolean;
  sort_order: number;
}

export interface LandmarkRecord {
  id: string;
  facility_slug: string;
  nearby: unknown[];
  extra: string;
  extra_asset_id: string | null;
  caption: string;
}

export interface HandoverChapterRecord {
  id: string;
  slug: string;
  title: string;
  image_key: string;
  asset_id: string | null;
  video_slug: string | null;
  start_seconds: number;
  sort_order: number;
  is_published: boolean;
}

export interface EstateGalleryRecord {
  id: string;
  group_label: string;
  image_key: string;
  asset_id: string | null;
  caption: string;
  sort_order: number;
  is_published: boolean;
}

export interface PageHeroRecord {
  page_key: string;
  image_key: string;
  asset_id: string | null;
  portrait_path: string | null;
  portrait_asset_id: string | null;
  alt_text: string;
}

export interface MapPinRecord {
  id: string;
  slug: string;
  name: string;
  pos_x: number;
  pos_y: number;
  info: string;
  target_url: string | null;
  target_label: string | null;
  is_3d_entry: boolean;
  sort_order: number;
  is_published: boolean;
}

export interface PageSectionRecord {
  section_key: string;
  items: unknown;
}

export interface RedirectRecord {
  source_path: string;
  destination_path: string;
  permanent: boolean;
}

export interface InquiryRecord {
  id: string;
  created_at: string;
  updated_at: string;
  name: string;
  phone: string;
  email: string;
  interest: string;
  request: string;
  message: string;
  consent_at: string;
  status: 'new' | 'contacted' | 'scheduled' | 'closed';
  assigned_to: string | null;
  notes: string;
}

export interface InquiryDailyBucket {
  date: string;
  total: number;
}

export interface InquiryAnalytics {
  total: number;
  new_count: number;
  contacted_count: number;
  scheduled_count: number;
  closed_count: number;
  daily_7d: InquiryDailyBucket[];
}

export interface SyncState {
  dirty: boolean;
  pending_changes: number;
  last_change_at: string | null;
  last_publish_at: string | null;
  last_publish_status: string;
  last_publish_error: string | null;
}

export interface PublishSnapshotMeta {
  id: string;
  created_at: string;
  note: string;
}

export interface TrashItemRecord {
  id: string;
  entity_type: string;
  entity_id: string;
  display_name: string;
  deleted_by: string | null;
  deleted_at: string;
  expires_at: string;
}

export type AssetKind =
  | 'image'
  | 'hero'
  | 'floorplan'
  | 'video'
  | 'pdf'
  | 'model3d_mesh'
  | 'model3d_packed'
  | 'model3d_texture'
  | 'cctv_clip'
  | 'other';

export interface AssetRecord {
  id: string;
  kind: AssetKind;
  original_filename: string;
  bucket: string;
  object_key: string;
  mime_type: string;
  expected_size_bytes: number;
  actual_size_bytes: number | null;
  sha256: string | null;
  width: number | null;
  height: number | null;
  status: 'pending' | 'active' | 'archived';
  metadata: Record<string, unknown>;
  variants?: Record<string, unknown>;
  uploaded_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface PresignUploadResponse {
  asset: AssetRecord;
  upload_url: string;
  method: string;
  expires_at: string;
}

export interface Model3dRecord {
  id: string;
  slug: string;
  title: string;
  cluster_slug: string | null;
  unit_slug: string | null;
  kind: 'house' | 'floor' | 'open_house' | 'street';
  floor_level: number;
  format: 'tki_bin_v1' | 'glb' | 'gltf';
  version: number;
  width_m: number | null;
  depth_m: number | null;
  mesh_asset_id: string | null;
  packed_mesh_asset_id: string | null;
  light_asset_id: string | null;
  mobile_asset_id: string | null;
  mood_asset_id: string | null;
  is_published: boolean;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface AuditLogEntry {
  id: string;
  actor_id: string | null;
  actor_type: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  summary: Record<string, unknown>;
  request_id: string | null;
  created_at: string;
}

export interface CursorPage<T> {
  items: T[];
  next_cursor: string | null;
  has_more: boolean;
}

export interface DashboardStats {
  clustersCount: number;
  unitsCount: number;
  soldUnitsCount: number;
  facilitiesCount: number;
  articlesCount: number;
  brochuresCount: number;
  videosCount: number;
  models3dCount: number;
  assetsCount: number;
  inquiriesNewCount: number;
  inquiriesTotalCount: number;
  inquiryAnalytics: InquiryAnalytics;
  syncState: SyncState;
  storageBackend: string;
  recentInquiries: InquiryRecord[];
  recentAuditLogs: AuditLogEntry[];
}
