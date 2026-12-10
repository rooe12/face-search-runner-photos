export interface SearchResultItem {
  drive_file_id: string;
  thumbnail_url: string;
  score: number;
  taken_at: string | null;
  album_name?: string;
}

export interface SearchResponse {
  count: number;
  total_matched?: number;
  has_more?: boolean;
  limit?: number;
  threshold: number;
  album: string;
  results: SearchResultItem[];
}

export interface SearchErrorResponse {
  error: string;
  code?: string;
}

export type AlbumVisibility = 'public' | 'unlisted' | 'private';

export interface AlbumSummary {
  name: string;
  count?: number;
  visibility?: AlbumVisibility;
  requires_passcode?: boolean;
}

export interface PublicAppSettings {
  allow_all_albums: boolean;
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
