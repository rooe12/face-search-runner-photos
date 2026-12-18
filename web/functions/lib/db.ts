const CURRENT_SCHEMA_VERSION = '2026-12-18-email-reset-v1';
let schemaInitialized = false;

export async function ensureAdminSchema(db: D1Database): Promise<void> {
  if (schemaInitialized) return;

  // Fast-path: chỉ 1 query (~20ms) thay vì 20+ câu ALTER TABLE tuần tự trên mỗi cold isolate
  try {
    const ver = await db
      .prepare("SELECT value FROM app_settings WHERE key = 'schema_version'")
      .first<{ value: string }>();
    if (ver?.value === CURRENT_SCHEMA_VERSION) {
      schemaInitialized = true;
      return;
    }
  } catch {
    // Bảng app_settings chưa tồn tại -> chạy khởi tạo đầy đủ bên dưới
  }

  await db.batch([
    db.prepare(`
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('super_admin', 'photographer')),
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        last_login_at TEXT
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS albums (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        album_name TEXT NOT NULL UNIQUE,
        drive_folder_id TEXT NOT NULL DEFAULT '',
        drive_url TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'indexing', 'done', 'error')),
        total_photos INTEGER NOT NULL DEFAULT 0,
        processed_photos INTEGER NOT NULL DEFAULT 0,
        indexed_photos INTEGER NOT NULL DEFAULT 0,
        indexed_faces INTEGER NOT NULL DEFAULT 0,
        no_face_photos INTEGER NOT NULL DEFAULT 0,
        error_count INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        completed_at TEXT
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS album_sources (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        album_id INTEGER NOT NULL,
        source_label TEXT NOT NULL DEFAULT '',
        drive_folder_id TEXT NOT NULL,
        drive_url TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'indexing', 'done', 'error')),
        total_photos INTEGER NOT NULL DEFAULT 0,
        processed_photos INTEGER NOT NULL DEFAULT 0,
        indexed_photos INTEGER NOT NULL DEFAULT 0,
        indexed_faces INTEGER NOT NULL DEFAULT 0,
        no_face_photos INTEGER NOT NULL DEFAULT 0,
        error_count INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        completed_at TEXT,
        UNIQUE (album_id, drive_folder_id),
        FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS indexed_files (
        album_id INTEGER NOT NULL,
        drive_file_id TEXT NOT NULL,
        faces_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'ok',
        source_id INTEGER,
        indexed_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (album_id, drive_file_id),
        FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_by TEXT,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `),
    db.prepare(
      `INSERT OR IGNORE INTO app_settings (key, value, updated_by)
       VALUES ('allow_all_albums', '0', 'system')`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO app_settings (key, value, updated_by)
       VALUES ('enable_bib_search', '0', 'system')`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO app_settings (key, value, updated_by)
       VALUES ('enable_watermark', '1', 'system')`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO app_settings (key, value, updated_by)
       VALUES ('enable_donate', '1', 'system')`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO app_settings (key, value, updated_by)
       VALUES ('enable_tiers', '1', 'system')`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO app_settings (key, value, updated_by)
       VALUES ('require_approval', '0', 'system')`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO app_settings (key, value, updated_by)
       VALUES ('enable_auto_expire', '0', 'system')`
    ),
    db.prepare(
      `INSERT OR IGNORE INTO app_settings (key, value, updated_by)
       VALUES ('maintenance_mode', '0', 'system')`
    ),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS photo_bibs (
        album_id INTEGER NOT NULL,
        drive_file_id TEXT NOT NULL,
        bib_number TEXT NOT NULL,
        thumbnail_url TEXT NOT NULL DEFAULT '',
        taken_at TEXT,
        source_id INTEGER,
        PRIMARY KEY (album_id, drive_file_id, bib_number),
        FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS rate_limits (
        bucket_key TEXT PRIMARY KEY,
        count INTEGER NOT NULL DEFAULT 0,
        reset_at INTEGER NOT NULL
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS album_collaborators (
        album_id INTEGER NOT NULL,
        username TEXT NOT NULL COLLATE NOCASE,
        added_by TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (album_id, username),
        FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS audit_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        actor_username TEXT NOT NULL,
        actor_role TEXT NOT NULL DEFAULT '',
        action TEXT NOT NULL,
        target_type TEXT NOT NULL DEFAULT '',
        target_id TEXT NOT NULL DEFAULT '',
        target_label TEXT NOT NULL DEFAULT '',
        details TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at INTEGER NOT NULL,
        used_at INTEGER,
        created_ip TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_albums_status ON albums(status)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_tokens(user_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_album_sources_album ON album_sources(album_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_album_sources_status ON album_sources(status)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_indexed_files_album ON indexed_files(album_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_photo_bibs_lookup ON photo_bibs(album_id, bib_number)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_photo_bibs_number ON photo_bibs(bib_number)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_album_collaborators_user ON album_collaborators(username)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_username)`),
  ]);

  // Nâng cấp an toàn cột source_id cho bảng indexed_files cũ nếu chưa có
  try {
    await db.prepare('ALTER TABLE indexed_files ADD COLUMN source_id INTEGER').run();
  } catch {
    // Cột đã tồn tại
  }

  // Nâng cấp an toàn các cột hiển thị & phân quyền cho bảng albums cũ
  const albumAlterStatements = [
    `ALTER TABLE albums ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'`,
    `ALTER TABLE albums ADD COLUMN access_token TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN access_passcode TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN private_scope TEXT NOT NULL DEFAULT 'all_accounts'`,
    `ALTER TABLE albums ADD COLUMN display_name TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN event_date TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE albums ADD COLUMN cover_image TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN watermark_enabled INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE albums ADD COLUMN watermark_image TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN watermark_position TEXT NOT NULL DEFAULT 'bottom-right'`,
    `ALTER TABLE albums ADD COLUMN watermark_opacity INTEGER NOT NULL DEFAULT 85`,
    `ALTER TABLE albums ADD COLUMN watermark_scale INTEGER NOT NULL DEFAULT 18`,
    `ALTER TABLE albums ADD COLUMN donate_enabled INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE albums ADD COLUMN donate_bank_code TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN donate_account_no TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN donate_account_name TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN donate_message TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'active'`,
    `ALTER TABLE albums ADD COLUMN expires_at TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN api_key TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN tier TEXT NOT NULL DEFAULT 'free'`,
    `ALTER TABLE users ADD COLUMN expires_at TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''`,
  ];
  for (const sql of albumAlterStatements) {
    try {
      await db.prepare(sql).run();
    } catch {
      // Cột đã tồn tại
    }
  }

  try {
    await db
      .prepare(
        `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_unique
         ON users(LOWER(email))
         WHERE TRIM(email) != ''`
      )
      .run();
  } catch {
    // Bỏ qua nếu index đã tồn tại hoặc lỗi tạm thời
  }

  // Cấp tự động api_key cho các tài khoản cũ chưa có api_key
  try {
    const missingKeys = await db
      .prepare("SELECT id FROM users WHERE api_key IS NULL OR TRIM(api_key) = ''")
      .all<{ id: number }>();
    for (const u of missingKeys.results || []) {
      await db
        .prepare('UPDATE users SET api_key = ? WHERE id = ?')
        .bind(generatePhotographerApiKey(), u.id)
        .run();
    }
  } catch {
    // Bỏ qua nếu không có bản ghi cần backfill
  }

  // Tự động di chuyển các album cũ đã có drive_folder_id sang bảng album_sources (không mất dữ liệu)
  try {
    await db
      .prepare(
        `INSERT OR IGNORE INTO album_sources
          (album_id, source_label, drive_folder_id, drive_url, status,
           total_photos, processed_photos, indexed_photos, indexed_faces,
           no_face_photos, error_count, error_message, created_by, created_at, updated_at, completed_at)
         SELECT
           id, album_name, drive_folder_id, drive_url, status,
           total_photos, processed_photos, indexed_photos, indexed_faces,
           no_face_photos, error_count, error_message, created_by, created_at, updated_at, completed_at
         FROM albums
         WHERE drive_folder_id IS NOT NULL AND TRIM(drive_folder_id) != ''`
      )
      .run();
  } catch {
    // Bỏ qua nếu không có bản ghi cần backfill
  }

  try {
    await db
      .prepare(
        `INSERT INTO app_settings (key, value, updated_by, updated_at)
         VALUES ('schema_version', ?, 'system', datetime('now'))
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_by = 'system',
           updated_at = datetime('now')`
      )
      .bind(CURRENT_SCHEMA_VERSION)
      .run();
  } catch {
    // Không chặn luồng chính nếu ghi version thất bại tạm thời
  }

  schemaInitialized = true;
}

function extractDriveFolderId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) return folderMatch[1];

  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch) return queryMatch[1];

  if (/^[a-zA-Z0-9_-]{15,80}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

export function normalizeEventDate(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 10);
  if (!trimmed) return '';
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : '';
}

/**
 * Tách nhiều link hoặc ID thư mục Google Drive (phân tách bằng xuống dòng, dấu phẩy, khoảng trắng).
 */
export function extractMultipleDriveFolderIds(raw: string | string[]): string[] {
  const tokens = Array.isArray(raw)
    ? raw
    : raw
        .split(/[\r\n,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const seen = new Set<string>();
  const ids: string[] = [];

  for (const token of tokens) {
    const id = extractDriveFolderId(token);
    if (id && !seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}

export async function recomputeAlbumAggregate(db: D1Database, albumId: number): Promise<void> {
  const { results } = await db
    .prepare(
      `SELECT status, total_photos, processed_photos, indexed_photos, indexed_faces,
              no_face_photos, error_count, error_message, drive_folder_id, drive_url
       FROM album_sources
       WHERE album_id = ?
       ORDER BY id ASC`
    )
    .bind(albumId)
    .all<{
      status: 'queued' | 'indexing' | 'done' | 'error';
      total_photos: number;
      processed_photos: number;
      indexed_photos: number;
      indexed_faces: number;
      no_face_photos: number;
      error_count: number;
      error_message: string | null;
      drive_folder_id: string;
      drive_url: string;
    }>();

  const sources = results || [];
  if (sources.length === 0) {
    await db
      .prepare(
        `UPDATE albums
         SET status = 'done',
             total_photos = 0,
             processed_photos = 0,
             indexed_photos = 0,
             indexed_faces = 0,
             no_face_photos = 0,
             error_count = 0,
             error_message = NULL,
             drive_folder_id = '',
             drive_url = '',
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(albumId)
      .run();
    return;
  }

  let totalPhotos = 0;
  let processedPhotos = 0;
  let indexedPhotos = 0;
  let indexedFaces = 0;
  let noFacePhotos = 0;
  let errorCount = 0;
  let anyIndexing = false;
  let anyQueued = false;
  let firstErrorMsg: string | null = null;

  for (const s of sources) {
    totalPhotos += s.total_photos || 0;
    processedPhotos += s.processed_photos || 0;
    indexedPhotos += s.indexed_photos || 0;
    indexedFaces += s.indexed_faces || 0;
    noFacePhotos += s.no_face_photos || 0;
    errorCount += s.error_count || 0;
    if (s.status === 'indexing') anyIndexing = true;
    if (s.status === 'queued') anyQueued = true;
    if (s.status === 'error' && !firstErrorMsg) {
      firstErrorMsg = s.error_message || 'Một số link Google Drive bị lỗi khi quét.';
    }
  }

  let nextStatus: 'queued' | 'indexing' | 'done' | 'error' = 'done';
  if (anyIndexing) nextStatus = 'indexing';
  else if (anyQueued) nextStatus = 'queued';
  else if (firstErrorMsg) nextStatus = 'error';

  const primarySource = sources[0];

  await db
    .prepare(
      `UPDATE albums
       SET status = ?,
           total_photos = ?,
           processed_photos = ?,
           indexed_photos = ?,
           indexed_faces = ?,
           no_face_photos = ?,
           error_count = ?,
           error_message = ?,
           drive_folder_id = ?,
           drive_url = ?,
           updated_at = datetime('now'),
           completed_at = CASE WHEN ? = 'done' THEN datetime('now') ELSE completed_at END
       WHERE id = ?`
    )
    .bind(
      nextStatus,
      totalPhotos,
      processedPhotos,
      indexedPhotos,
      indexedFaces,
      noFacePhotos,
      errorCount,
      firstErrorMsg,
      primarySource.drive_folder_id,
      primarySource.drive_url,
      nextStatus,
      albumId
    )
    .run();
}

export interface AppSettings {
  allow_all_albums: boolean;
  enable_bib_search: boolean;
  enable_watermark: boolean;
  enable_donate: boolean;
  enable_tiers: boolean;
  require_approval: boolean;
  enable_auto_expire: boolean;
  maintenance_mode: boolean;
}

const DEFAULT_APP_SETTINGS: AppSettings = {
  allow_all_albums: false,
  enable_bib_search: false,
  enable_watermark: true,
  enable_donate: true,
  enable_tiers: true,
  require_approval: false,
  enable_auto_expire: false,
  maintenance_mode: false,
};

export async function getAppSettings(db: D1Database | undefined): Promise<AppSettings> {
  if (!db) return { ...DEFAULT_APP_SETTINGS };

  try {
    await ensureAdminSchema(db);
    const { results } = await db
      .prepare('SELECT key, value FROM app_settings')
      .all<{ key: string; value: string }>();

    const settings: AppSettings = { ...DEFAULT_APP_SETTINGS };
    for (const row of results || []) {
      const truthy = row.value === '1' || row.value.toLowerCase() === 'true';
      if (row.key === 'allow_all_albums') {
        settings.allow_all_albums = truthy;
      } else if (row.key === 'enable_bib_search') {
        settings.enable_bib_search = truthy;
      } else if (row.key === 'enable_watermark') {
        settings.enable_watermark = truthy;
      } else if (row.key === 'enable_donate') {
        settings.enable_donate = truthy;
      } else if (row.key === 'enable_tiers') {
        settings.enable_tiers = truthy;
      } else if (row.key === 'require_approval') {
        settings.require_approval = truthy;
      } else if (row.key === 'enable_auto_expire') {
        settings.enable_auto_expire = truthy;
      } else if (row.key === 'maintenance_mode') {
        settings.maintenance_mode = truthy;
      }
    }
    return settings;
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

export async function setAppSetting(
  db: D1Database,
  key: string,
  value: string,
  updatedBy: string
): Promise<void> {
  await ensureAdminSchema(db);
  await db
    .prepare(
      `INSERT INTO app_settings (key, value, updated_by, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET
         value = excluded.value,
         updated_by = excluded.updated_by,
         updated_at = datetime('now')`
    )
    .bind(key, value, updatedBy)
    .run();
}

export type AlbumVisibility = 'public' | 'unlisted' | 'private';
export type PrivateAlbumScope = 'all_accounts' | 'owner_only';
export type PhotographerTier = 'free' | 'pro' | 'event';
export type AlbumApprovalStatus = 'pending' | 'active' | 'rejected';
export type DonateMode = 'header_only' | 'full';
export type WatermarkPosition =
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-left'
  | 'bottom-center'
  | 'center';

export interface TierPolicy {
  tier: PhotographerTier;
  label: string;
  maxPhotosPerAlbum: number | null;
  retentionDays: number;
  donateMode: DonateMode;
  autoPin: boolean;
}

export const TIER_POLICIES: Record<PhotographerTier, TierPolicy> = {
  free: {
    tier: 'free',
    label: 'Free',
    maxPhotosPerAlbum: 3000,
    retentionDays: 30,
    donateMode: 'header_only',
    autoPin: false,
  },
  pro: {
    tier: 'pro',
    label: 'Pro',
    maxPhotosPerAlbum: 15000,
    retentionDays: 90,
    donateMode: 'full',
    autoPin: false,
  },
  event: {
    tier: 'event',
    label: 'Event',
    maxPhotosPerAlbum: null,
    retentionDays: 180,
    donateMode: 'full',
    autoPin: true,
  },
};

export function normalizeEmail(
  raw: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: '' };
  }
  const trimmed = String(raw).trim().toLowerCase();
  if (!trimmed) {
    return { ok: true, value: '' };
  }
  if (trimmed.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed)) {
    return { ok: false, error: 'Địa chỉ email không hợp lệ.' };
  }
  return { ok: true, value: trimmed };
}

export function normalizeTier(raw: unknown): PhotographerTier {
  if (raw === 'pro' || raw === 'event' || raw === 'free') return raw;
  return 'free';
}

export function normalizeApprovalStatus(raw: unknown): AlbumApprovalStatus {
  if (raw === 'pending' || raw === 'rejected' || raw === 'active') return raw;
  return 'active';
}

export function generatePhotographerApiKey(): string {
  return `rr_nag_${generateAccessToken(24)}`;
}

export function getTodayIsoVn(): string {
  const vnTime = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return vnTime.toISOString().slice(0, 10);
}

export function addDaysIsoVn(days: number): string {
  const vnTime = new Date(Date.now() + (7 * 60 * 60 + days * 86400) * 1000);
  return vnTime.toISOString().slice(0, 10);
}

export function isDateExpired(isoDate?: string | null): boolean {
  const clean = (isoDate || '').trim().slice(0, 10);
  if (!clean || !/^\d{4}-\d{2}-\d{2}$/.test(clean)) return false;
  return clean < getTodayIsoVn();
}

export function resolveEffectiveTier(
  tier: unknown,
  userExpiresAt: string | null | undefined,
  role?: string
): PhotographerTier {
  if (role === 'super_admin') return 'event';
  const normalized = normalizeTier(tier);
  if (normalized !== 'free' && isDateExpired(userExpiresAt)) {
    return 'free';
  }
  return normalized;
}

export interface AlbumAccessMeta {
  id: number;
  album_name: string;
  display_name: string;
  event_date: string;
  is_pinned: boolean;
  cover_ref: string;
  watermark_enabled: boolean;
  watermark_ref: string;
  watermark_position: WatermarkPosition;
  watermark_opacity: number;
  watermark_scale: number;
  donate_enabled: boolean;
  donate_bank_code: string;
  donate_account_no: string;
  donate_account_name: string;
  donate_message: string;
  approval_status: AlbumApprovalStatus;
  expires_at: string;
  owner_tier: PhotographerTier;
  owner_expires_at: string;
  owner_role: string;
  updated_at: string;
  total_photos: number;
  indexed_photos: number;
  indexed_faces: number;
  visibility: AlbumVisibility;
  access_token: string;
  access_passcode: string;
  private_scope: PrivateAlbumScope;
  created_by: string;
  collaborators: string[];
}

const MAX_INLINE_COVER_CHARS = 320_000; // ~240KB binary WebP/JPEG/PNG tối đa

/**
 * Chuẩn hóa ảnh bìa đầu vào:
 * - Chấp nhận ảnh nén dạng data:image/(webp|jpeg|png);base64,... (tối đa ~240KB)
 * - Tự động chuyển link chia sẻ file Google Drive sang ảnh trực tiếp lh3.googleusercontent.com/d/{id}=w960
 * - Chấp nhận URL https:// hợp lệ
 */
export function normalizeCoverInput(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: '' };
  }
  const trimmed = String(raw).trim();
  if (!trimmed) {
    return { ok: true, value: '' };
  }

  if (trimmed.startsWith('data:image/')) {
    if (!/^data:image\/(?:webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
      return { ok: false, error: 'Định dạng ảnh bìa tải lên không hợp lệ (hỗ trợ JPG, PNG, WebP).' };
    }
    if (trimmed.length > MAX_INLINE_COVER_CHARS) {
      return {
        ok: false,
        error: 'Ảnh bìa sau khi nén vẫn vượt quá giới hạn (~240KB). Hãy chọn ảnh nhẹ hơn.',
      };
    }
    return { ok: true, value: trimmed };
  }

  // Hỗ trợ dán link ảnh trực tiếp từ Google Drive: /file/d/{id}/... hoặc ?id={id}
  if (/drive\.google\.com/i.test(trimmed)) {
    const fileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
    const idMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    const driveId = fileMatch?.[1] || idMatch?.[1];
    if (driveId) {
      return { ok: true, value: `https://lh3.googleusercontent.com/d/${driveId}=w960` };
    }
  }

  if (/^https:\/\/[^\s<>"]{6,1000}$/i.test(trimmed)) {
    return { ok: true, value: trimmed };
  }

  return {
    ok: false,
    error: 'Link ảnh bìa phải bắt đầu bằng https:// (hoặc tải trực tiếp file ảnh JPG/PNG/WebP).',
  };
}

export function resolvePublicCoverUrl(
  albumId: number,
  coverRef: string,
  updatedAt?: string,
  accessKey?: string
): string {
  const ref = (coverRef || '').trim();
  if (!ref) return '';
  if (ref === '__inline__' || ref.startsWith('data:image/')) {
    const params = new URLSearchParams();
    if (updatedAt) params.set('v', updatedAt);
    if (accessKey) params.set('key', accessKey);
    const qs = params.toString();
    return `/api/albums/cover/${albumId}${qs ? `?${qs}` : ''}`;
  }
  return ref;
}

export function normalizeWatermarkPosition(raw: unknown): WatermarkPosition {
  if (
    raw === 'bottom-right' ||
    raw === 'bottom-left' ||
    raw === 'top-right' ||
    raw === 'top-left' ||
    raw === 'bottom-center' ||
    raw === 'center'
  ) {
    return raw;
  }
  return 'bottom-right';
}

export function normalizeWatermarkOpacity(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 85;
  return Math.max(20, Math.min(100, Math.round(n)));
}

export function normalizeWatermarkScale(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 18;
  return Math.max(10, Math.min(35, Math.round(n)));
}

export function normalizeWatermarkInput(
  raw: unknown
): { ok: true; value: string } | { ok: false; error: string } {
  const checked = normalizeCoverInput(raw);
  if (!checked.ok) {
    return {
      ok: false,
      error: checked.error.replace(/ảnh bìa/gi, 'logo Watermark'),
    };
  }
  return checked;
}

/**
 * Luôn trỏ về endpoint same-origin `/api/albums/watermark/:id` để HTML5 Canvas vẽ được không dính CORS.
 */
export function resolvePublicWatermarkUrl(
  albumId: number,
  watermarkRef: string,
  updatedAt?: string,
  accessKey?: string
): string {
  const ref = (watermarkRef || '').trim();
  if (!ref) return '';
  const params = new URLSearchParams();
  if (updatedAt) params.set('v', updatedAt);
  if (accessKey) params.set('key', accessKey);
  const qs = params.toString();
  return `/api/albums/watermark/${albumId}${qs ? `?${qs}` : ''}`;
}

export function normalizeBankCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16);
}

export function normalizeAccountNo(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 30);
}

export function normalizeDonateAccountName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 80);
}

export function normalizeDonateMessage(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/\s+/g, ' ').slice(0, 160);
}

export function normalizeVisibility(raw: unknown): AlbumVisibility {
  if (raw === 'unlisted' || raw === 'private' || raw === 'public') {
    return raw;
  }
  return 'public';
}

export function normalizePrivateScope(raw: unknown): PrivateAlbumScope {
  if (raw === 'owner_only' || raw === 'all_accounts') {
    return raw;
  }
  return 'all_accounts';
}

export function generateAccessToken(length = 24): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const maxLen = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

export function normalizeBibNumber(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

/**
 * Sinh các biến thể BIB để khớp cả dạng có/không có số 0 đứng đầu (VD: "0123" <-> "123").
 */
export function buildBibCandidates(raw: string): string[] {
  const norm = normalizeBibNumber(raw);
  if (!norm) return [];
  const set = new Set<string>([norm]);
  if (/^\d+$/.test(norm)) {
    const stripped = norm.replace(/^0+/, '');
    if (stripped) {
      set.add(stripped);
      if (stripped.length < 4) set.add(stripped.padStart(4, '0'));
      if (stripped.length < 5) set.add(stripped.padStart(5, '0'));
    }
  }
  return Array.from(set);
}

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  if (cfIp) return cfIp;
  const xff = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim();
  if (xff) return xff;
  return 'unknown';
}

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export async function checkRateLimit(
  db: D1Database | undefined,
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  if (!db) {
    return { allowed: true, remaining: maxRequests, retryAfterSeconds: 0 };
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const nextReset = nowSec + windowSeconds;

  try {
    await ensureAdminSchema(db);
    const updated = await db
      .prepare(
        `INSERT INTO rate_limits (bucket_key, count, reset_at)
         VALUES (?, 1, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET
           count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
           reset_at = CASE WHEN rate_limits.reset_at <= ? THEN excluded.reset_at ELSE rate_limits.reset_at END
         RETURNING count, reset_at`
      )
      .bind(bucketKey, nextReset, nowSec, nowSec)
      .first<{ count: number; reset_at: number }>();

    if (!updated) {
      return { allowed: true, remaining: maxRequests, retryAfterSeconds: 0 };
    }

    // Dọn bucket hết hạn ngẫu nhiên để bảng rate_limits luôn gọn
    if (updated.count === 1 && Math.random() < 0.1) {
      db.prepare('DELETE FROM rate_limits WHERE reset_at < ?')
        .bind(nowSec - 60)
        .run()
        .catch(() => {});
    }

    if (updated.count > maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, updated.reset_at - nowSec),
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - updated.count),
      retryAfterSeconds: 0,
    };
  } catch {
    return { allowed: true, remaining: maxRequests, retryAfterSeconds: 0 };
  }
}

export async function getAlbumCollaborators(
  db: D1Database | undefined,
  albumId: number
): Promise<string[]> {
  if (!db) return [];
  try {
    await ensureAdminSchema(db);
    const { results } = await db
      .prepare('SELECT username FROM album_collaborators WHERE album_id = ? ORDER BY username ASC')
      .bind(albumId)
      .all<{ username: string }>();
    return (results || []).map((r) => (r.username || '').trim().toLowerCase()).filter(Boolean);
  } catch {
    return [];
  }
}

export async function getAlbumAccessMap(
  db: D1Database | undefined
): Promise<Map<string, AlbumAccessMeta>> {
  const map = new Map<string, AlbumAccessMeta>();
  if (!db) return map;

  try {
    await ensureAdminSchema(db);
    const [albumsRes, collabRes] = await Promise.all([
      db
        .prepare(
          `SELECT a.id, a.album_name, a.display_name, a.event_date, a.is_pinned, a.updated_at,
                  a.total_photos, a.indexed_photos, a.indexed_faces,
                  CASE WHEN a.cover_image LIKE 'data:%' THEN '__inline__' ELSE a.cover_image END AS cover_ref,
                  a.watermark_enabled,
                  CASE WHEN a.watermark_image LIKE 'data:%' THEN '__inline__' ELSE a.watermark_image END AS watermark_ref,
                  a.watermark_position, a.watermark_opacity, a.watermark_scale,
                  a.donate_enabled, a.donate_bank_code, a.donate_account_no, a.donate_account_name, a.donate_message,
                  a.approval_status, a.expires_at,
                  a.visibility, a.access_token, a.access_passcode, a.private_scope, a.created_by,
                  u.tier AS owner_tier, u.expires_at AS owner_expires_at, u.role AS owner_role
           FROM albums a
           LEFT JOIN users u ON LOWER(u.username) = LOWER(a.created_by)`
        )
        .all<{
          id: number;
          album_name: string;
          display_name: string;
          event_date: string;
          is_pinned: number;
          updated_at: string;
          total_photos: number;
          indexed_photos: number;
          indexed_faces: number;
          cover_ref: string;
          watermark_enabled: number;
          watermark_ref: string;
          watermark_position: string;
          watermark_opacity: number;
          watermark_scale: number;
          donate_enabled: number;
          donate_bank_code: string;
          donate_account_no: string;
          donate_account_name: string;
          donate_message: string;
          approval_status: string;
          expires_at: string;
          visibility: string;
          access_token: string;
          access_passcode: string;
          private_scope: string;
          created_by: string;
          owner_tier: string | null;
          owner_expires_at: string | null;
          owner_role: string | null;
        }>(),
      db
        .prepare('SELECT album_id, username FROM album_collaborators ORDER BY username ASC')
        .all<{ album_id: number; username: string }>()
        .catch(() => ({ results: [] as Array<{ album_id: number; username: string }> })),
    ]);

    const collabByAlbum = new Map<number, string[]>();
    for (const c of collabRes.results || []) {
      const uname = (c.username || '').trim().toLowerCase();
      if (!uname) continue;
      const list = collabByAlbum.get(c.album_id) || [];
      list.push(uname);
      collabByAlbum.set(c.album_id, list);
    }

    for (const row of albumsRes.results || []) {
      map.set(row.album_name, {
        id: row.id,
        album_name: row.album_name,
        display_name: (row.display_name || '').trim(),
        event_date: (row.event_date || '').trim(),
        is_pinned: Boolean(row.is_pinned),
        cover_ref: (row.cover_ref || '').trim(),
        watermark_enabled: Boolean(row.watermark_enabled),
        watermark_ref: (row.watermark_ref || '').trim(),
        watermark_position: normalizeWatermarkPosition(row.watermark_position),
        watermark_opacity: normalizeWatermarkOpacity(row.watermark_opacity),
        watermark_scale: normalizeWatermarkScale(row.watermark_scale),
        donate_enabled: Boolean(row.donate_enabled),
        donate_bank_code: normalizeBankCode(row.donate_bank_code),
        donate_account_no: normalizeAccountNo(row.donate_account_no),
        donate_account_name: normalizeDonateAccountName(row.donate_account_name),
        donate_message: normalizeDonateMessage(row.donate_message),
        approval_status: normalizeApprovalStatus(row.approval_status),
        expires_at: (row.expires_at || '').trim(),
        owner_tier: normalizeTier(row.owner_tier),
        owner_expires_at: (row.owner_expires_at || '').trim(),
        owner_role: (row.owner_role || '').trim(),
        updated_at: (row.updated_at || '').trim(),
        total_photos: row.total_photos || 0,
        indexed_photos: row.indexed_photos || 0,
        indexed_faces: row.indexed_faces || 0,
        visibility: normalizeVisibility(row.visibility),
        access_token: row.access_token || '',
        access_passcode: row.access_passcode || '',
        private_scope: normalizePrivateScope(row.private_scope),
        created_by: row.created_by || '',
        collaborators: collabByAlbum.get(row.id) || [],
      });
    }
  } catch {
    // Fallback an toàn nếu D1 tạm thời lỗi
  }

  return map;
}

export interface AuditLogInput {
  actorUsername: string;
  actorRole?: string;
  action: string;
  targetType?: string;
  targetId?: string | number;
  targetLabel?: string;
  details?: string;
}

export async function recordAuditLog(
  db: D1Database | undefined,
  entry: AuditLogInput
): Promise<void> {
  if (!db || !entry.actorUsername || !entry.action) return;
  try {
    await ensureAdminSchema(db);
    await db
      .prepare(
        `INSERT INTO audit_logs
          (actor_username, actor_role, action, target_type, target_id, target_label, details)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        entry.actorUsername.trim().slice(0, 64),
        (entry.actorRole || '').trim().slice(0, 32),
        entry.action.trim().slice(0, 64),
        (entry.targetType || '').trim().slice(0, 32),
        entry.targetId !== undefined ? String(entry.targetId).slice(0, 64) : '',
        (entry.targetLabel || '').trim().slice(0, 160),
        (entry.details || '').trim().slice(0, 500)
      )
      .run();

    // Giữ tối đa ~1.000 dòng nhật ký mới nhất để D1 luôn gọn
    if (Math.random() < 0.05) {
      db.prepare(
        `DELETE FROM audit_logs
         WHERE id NOT IN (SELECT id FROM audit_logs ORDER BY id DESC LIMIT 1000)`
      )
        .run()
        .catch(() => {});
    }
  } catch {
    // Không làm gián đoạn tác vụ chính nếu ghi nhật ký lỗi
  }
}



