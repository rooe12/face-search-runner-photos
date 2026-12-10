-- Migration 0003: Bảng cài đặt hệ thống (app_settings) cho RunROOE
-- Mặc định tắt (ẩn) tùy chọn "Tất cả giải chạy" trên trang tìm ảnh công khai.

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO app_settings (key, value, updated_by)
VALUES ('allow_all_albums', '0', 'system');
