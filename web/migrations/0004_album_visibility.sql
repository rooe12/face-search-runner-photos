-- Migration 0004: Chế độ hiển thị cho từng giải chạy (public / unlisted / private)
-- Mặc định mọi giải đã tạo trước đó là 'public'.

ALTER TABLE albums ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public';
ALTER TABLE albums ADD COLUMN access_token TEXT NOT NULL DEFAULT '';
ALTER TABLE albums ADD COLUMN access_passcode TEXT NOT NULL DEFAULT '';
ALTER TABLE albums ADD COLUMN private_scope TEXT NOT NULL DEFAULT 'all_accounts';
