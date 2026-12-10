-- Migration 0002: Hỗ trợ 1 Giải chạy (album) gắn nhiều Link thư mục Google Drive (album_sources)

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
);

CREATE INDEX IF NOT EXISTS idx_album_sources_album ON album_sources(album_id);
CREATE INDEX IF NOT EXISTS idx_album_sources_status ON album_sources(status);
