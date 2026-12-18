export type AdminRole = 'super_admin' | 'photographer';
export type PhotographerTier = 'free' | 'pro' | 'event';
export type AlbumApprovalStatus = 'pending' | 'active' | 'rejected';

export interface AdminUser {
  id: number;
  username: string;
  display_name: string;
  email?: string;
  role: AdminRole;
  tier?: PhotographerTier;
  api_key?: string;
  expires_at?: string;
  is_active?: number;
  created_at?: string;
  last_login_at?: string | null;
  albums_count?: number;
  total_photos?: number;
}

export interface AdminCapabilities {
  d1Ready: boolean;
  modalIndexerReady: boolean;
  driveApiKeyReady: boolean;
  publicAppUrl?: string;
  canonicalRedirect?: boolean;
}

export interface AdminMeResponse {
  authenticated: boolean;
  needsBootstrap: boolean;
  user: AdminUser | null;
  capabilities: AdminCapabilities;
}

export interface AdminAlbumSource {
  id: number;
  album_id: number;
  source_label: string;
  drive_folder_id: string;
  drive_url: string;
  status: 'queued' | 'indexing' | 'done' | 'error';
  total_photos: number;
  processed_photos: number;
  indexed_photos: number;
  indexed_faces: number;
  no_face_photos: number;
  error_count: number;
  error_message: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export type AlbumVisibility = 'public' | 'unlisted' | 'private';
export type PrivateAlbumScope = 'all_accounts' | 'owner_only';
export type WatermarkPosition =
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-left'
  | 'bottom-center'
  | 'center';

export interface CollaboratorOption {
  username: string;
  display_name: string;
  role: AdminRole;
}

export interface AdminAlbum {
  id: number;
  album_name: string;
  display_name: string;
  event_date: string;
  is_pinned: boolean;
  cover_image_url?: string;
  watermark_enabled?: boolean;
  watermark_image_url?: string;
  watermark_position?: WatermarkPosition;
  watermark_opacity?: number;
  watermark_scale?: number;
  donate_enabled?: boolean;
  donate_bank_code?: string;
  donate_account_no?: string;
  donate_account_name?: string;
  donate_message?: string;
  approval_status?: AlbumApprovalStatus;
  expires_at?: string;
  is_expired?: boolean;
  drive_folder_id: string;
  drive_url: string;
  status: 'queued' | 'indexing' | 'done' | 'error';
  total_photos: number;
  processed_photos: number;
  indexed_photos: number;
  indexed_faces: number;
  no_face_photos: number;
  error_count: number;
  error_message: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  visibility: AlbumVisibility;
  access_token: string;
  access_passcode: string;
  private_scope: PrivateAlbumScope;
  pinecone_faces: number;
  bib_count: number;
  sources: AdminAlbumSource[];
  collaborators?: string[];
  is_owner?: boolean;
}

export interface PineconeQuotaInfo {
  total_vectors: number;
  estimated_capacity: number;
  usage_percent: number;
  total_bibs: number;
}

export interface AdminAppSettings {
  allow_all_albums: boolean;
  enable_bib_search: boolean;
  enable_watermark: boolean;
  enable_donate: boolean;
  enable_tiers: boolean;
  require_approval: boolean;
  enable_auto_expire: boolean;
  maintenance_mode: boolean;
}

export interface AuditLogEntry {
  id: number;
  actor_username: string;
  actor_role: string;
  action: string;
  target_type: string;
  target_id: string;
  target_label: string;
  details: string;
  created_at: string;
}


