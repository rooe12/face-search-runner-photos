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

export interface AlbumSummary {
  name: string;
  count?: number;
}

export interface PublicAppSettings {
  allow_all_albums: boolean;
}

export interface AlbumsResponse {
  albums: AlbumSummary[];
  settings?: PublicAppSettings;
  source?: string;
}

export interface PreparedSelfie {
  file: File;
  previewUrl: string;
  originalBytes: number;
  compressedBytes: number;
}
