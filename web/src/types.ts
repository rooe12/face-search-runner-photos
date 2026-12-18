export interface SearchResultItem {
  drive_file_id: string;
  thumbnail_url: string;
  score: number;
  taken_at: string | null;
  album_name?: string;
  match_type?: 'face' | 'bib' | 'both';
  matched_bib?: string;
}

export interface SearchResponse {
  count: number;
  total_matched?: number;
  has_more?: boolean;
  limit?: number;
  threshold: number;
  album: string;
  bib?: string | null;
  results: SearchResultItem[];
}

export interface SearchErrorResponse {
  error: string;
  code?: string;
}

export type AlbumVisibility = 'public' | 'unlisted' | 'private';

export type WatermarkPosition =
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-left'
  | 'bottom-center'
  | 'center';

export interface AlbumWatermarkConfig {
  url: string;
  position: WatermarkPosition;
  opacity: number;
  scale: number;
}

export interface AlbumDonateConfig {
  bank_code: string;
  account_no: string;
  account_name: string;
  message: string;
  mode?: 'header_only' | 'full';
}

export interface AlbumSummary {
  name: string;
  display_name?: string;
  event_date?: string;
  is_pinned?: boolean;
  cover_image_url?: string;
  photo_count?: number;
  face_count?: number;
  count?: number;
  visibility?: AlbumVisibility;
  requires_passcode?: boolean;
  watermark?: AlbumWatermarkConfig;
  donate?: AlbumDonateConfig;
}

interface PublicAppSettings {
  allow_all_albums: boolean;
  enable_bib_search: boolean;
  enable_watermark?: boolean;
  enable_donate?: boolean;
  enable_tiers?: boolean;
  require_approval?: boolean;
  enable_auto_expire?: boolean;
  maintenance_mode?: boolean;
}

export interface ViewerInfo {
  username: string;
  display_name: string;
  role: 'super_admin' | 'photographer';
}

export interface AlbumsResponse {
  albums: AlbumSummary[];
  settings?: PublicAppSettings;
  viewer?: ViewerInfo | null;
  unlocked_album?: AlbumSummary | null;
  link_error?: string | null;
  link_error_code?: 'INVALID_LINK' | 'AUTH_REQUIRED' | 'NOT_FOUND' | null;
  source?: string;
}

export interface PreparedSelfie {
  file: File;
  previewUrl: string;
  originalBytes: number;
  compressedBytes: number;
}
