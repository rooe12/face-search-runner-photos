-- Migration 0006: Ảnh bìa cho từng giải chạy (lưu link https/Drive hoặc ảnh nén WebP/JPEG dạng data URI)

ALTER TABLE albums ADD COLUMN cover_image TEXT NOT NULL DEFAULT '';
