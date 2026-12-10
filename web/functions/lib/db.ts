let schemaInitialized = false;

export async function ensureAdminSchema(db: D1Database): Promise<void> {
  if (schemaInitialized) return;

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
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_albums_status ON albums(status)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_album_sources_album ON album_sources(album_id)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_album_sources_status ON album_sources(status)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_indexed_files_album ON indexed_files(album_id)`),
  ]);

  // Nâng cấp an toàn cột source_id cho bảng indexed_files cũ nếu chưa có
  try {
    await db.prepare('ALTER TABLE indexed_files ADD COLUMN source_id INTEGER').run();
  } catch {
    // Cột đã tồn tại
  }

  // Nâng cấp an toàn các cột chế độ hiển thị cho bảng albums cũ
  const albumAlterStatements = [
    `ALTER TABLE albums ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public'`,
    `ALTER TABLE albums ADD COLUMN access_token TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN access_passcode TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE albums ADD COLUMN private_scope TEXT NOT NULL DEFAULT 'all_accounts'`,
  ];
  for (const sql of albumAlterStatements) {
    try {
      await db.prepare(sql).run();
    } catch {
      // Cột đã tồn tại
    }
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

  schemaInitialized = true;
}

export function extractDriveFolderId(input: string): string | null {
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
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  allow_all_albums: false,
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
      if (row.key === 'allow_all_albums') {
        settings.allow_all_albums = row.value === '1' || row.value.toLowerCase() === 'true';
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

export interface AlbumAccessMeta {
  id: number;
  album_name: string;
  visibility: AlbumVisibility;
  access_token: string;
  access_passcode: string;
  private_scope: PrivateAlbumScope;
  created_by: string;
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

export async function getAlbumAccessMap(
  db: D1Database | undefined
): Promise<Map<string, AlbumAccessMeta>> {
  const map = new Map<string, AlbumAccessMeta>();
  if (!db) return map;

  try {
    await ensureAdminSchema(db);
    const { results } = await db
      .prepare(
        `SELECT id, album_name, visibility, access_token, access_passcode, private_scope, created_by
         FROM albums`
      )
      .all<{
        id: number;
        album_name: string;
        visibility: string;
        access_token: string;
        access_passcode: string;
        private_scope: string;
        created_by: string;
      }>();

    for (const row of results || []) {
      map.set(row.album_name, {
        id: row.id,
        album_name: row.album_name,
        visibility: normalizeVisibility(row.visibility),
        access_token: row.access_token || '',
        access_passcode: row.access_passcode || '',
        private_scope: normalizePrivateScope(row.private_scope),
        created_by: row.created_by || '',
      });
    }
  } catch {
    // Fallback an toàn nếu D1 tạm thời lỗi
  }

  return map;
}


