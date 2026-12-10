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
        completed_at TEXT
      )
    `),
    db.prepare(`
      CREATE TABLE IF NOT EXISTS indexed_files (
        album_id INTEGER NOT NULL,
        drive_file_id TEXT NOT NULL,
        faces_count INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'ok',
        indexed_at TEXT NOT NULL DEFAULT (datetime('now')),
        PRIMARY KEY (album_id, drive_file_id),
        FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
      )
    `),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_albums_status ON albums(status)`),
    db.prepare(`CREATE INDEX IF NOT EXISTS idx_indexed_files_album ON indexed_files(album_id)`),
  ]);

  schemaInitialized = true;
}

export function extractDriveFolderId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match https://drive.google.com/drive/folders/<ID> or /u/0/folders/<ID>
  const folderMatch = trimmed.match(/\/folders\/([a-zA-Z0-9_-]{10,})/);
  if (folderMatch) return folderMatch[1];

  // Match ?id=<ID>
  const queryMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
  if (queryMatch) return queryMatch[1];

  // Raw Drive folder ID
  if (/^[a-zA-Z0-9_-]{15,80}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}
