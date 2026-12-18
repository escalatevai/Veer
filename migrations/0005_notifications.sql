-- Per-user alert delivery: email and Telegram, plus the optional daily briefing email.
ALTER TABLE users ADD COLUMN notify_email INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN notify_telegram INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN telegram_chat_id TEXT;
ALTER TABLE users ADD COLUMN telegram_link_code TEXT;          -- hashed one-time link code
ALTER TABLE users ADD COLUMN telegram_link_expires_at TEXT;
ALTER TABLE users ADD COLUMN briefing_email INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN briefing_last_sent_on TEXT;       -- Malaysia Time date (YYYY-MM-DD)
CREATE INDEX idx_users_telegram_link_code ON users(telegram_link_code);
