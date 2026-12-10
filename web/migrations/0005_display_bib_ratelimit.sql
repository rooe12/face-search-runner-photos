-- Migration 0005: Tên hiển thị, Ngày chạy, Ghim giải, Bảng Số BIB (photo_bibs) & Rate Limit (rate_limits)

ALTER TABLE albums ADD COLUMN display_name TEXT NOT NULL DEFAULT '';
ALTER TABLE albums ADD COLUMN event_date TEXT NOT NULL DEFAULT '';
ALTER TABLE albums ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS photo_bibs (
  album_id INTEGER NOT NULL,
  drive_file_id TEXT NOT NULL,
  bib_number TEXT NOT NULL,
  thumbnail_url TEXT NOT NULL DEFAULT '',
  taken_at TEXT,
  source_id INTEGER,
  PRIMARY KEY (album_id, drive_file_id, bib_number),
  FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_photo_bibs_lookup ON photo_bibs(album_id, bib_number);
CREATE INDEX IF NOT EXISTS idx_photo_bibs_number ON photo_bibs(bib_number);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  reset_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO app_settings (key, value, updated_by)
VALUES ('enable_bib_search', '0', 'system');
