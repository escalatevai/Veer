-- Allow the scraper route to store articles with origin 'scraping'.
-- SQLite cannot alter a CHECK constraint, so rebuild the articles table
-- (with every existing column, its FTS5 table and its indexes) and copy rows.
--
-- Assumes 0008_scrape_meta.sql has already added the scrape_meta column.

PRAGMA foreign_keys = OFF;

CREATE TABLE articles_new (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  outlet_id TEXT REFERENCES outlets(id) ON DELETE SET NULL,
  outlet_name TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('online','print','broadcast','blog','social','wire')),
  origin TEXT NOT NULL CHECK (origin IN ('feed','manual','import','demo','scraping')),
  url TEXT,
  canonical_url TEXT,
  title TEXT NOT NULL,
  snippet TEXT,
  language TEXT NOT NULL CHECK (language IN ('ms','en','zh','ta','mixed','unknown')),
  language_confidence REAL,
  published_at TEXT,
  fetched_at TEXT NOT NULL,
  ts TEXT NOT NULL,
  group_id TEXT NOT NULL,
  search_text TEXT NOT NULL,
  sentiment TEXT CHECK (sentiment IN ('positive','neutral','negative','mixed')),
  sentiment_by TEXT REFERENCES users(id),
  sentiment_at TEXT,
  ai_sentiment TEXT CHECK (ai_sentiment IN ('positive','neutral','negative','mixed')),
  ai_sentiment_conf REAL,
  ai_title_en TEXT,
  ai_model TEXT,
  ai_at TEXT,
  source_type TEXT NOT NULL DEFAULT 'news' CHECK (source_type IN ('news','social','chat','forum','darkweb')),
  author TEXT,
  safety_reviewed_at TEXT,
  safety_flag TEXT CHECK (safety_flag IS NULL OR safety_flag IN ('csae','child_exploitation')),
  safety_flag_reason TEXT,
  safety_attempts INTEGER NOT NULL DEFAULT 0,
  scrape_meta TEXT,
  UNIQUE (workspace_id, canonical_url)
);

INSERT INTO articles_new (
  id, workspace_id, outlet_id, outlet_name, kind, origin, url, canonical_url, title, snippet,
  language, language_confidence, published_at, fetched_at, ts, group_id, search_text,
  sentiment, sentiment_by, sentiment_at,
  ai_sentiment, ai_sentiment_conf, ai_title_en, ai_model, ai_at,
  source_type, author, safety_reviewed_at, safety_flag, safety_flag_reason, safety_attempts,
  scrape_meta
)
SELECT
  id, workspace_id, outlet_id, outlet_name, kind, origin, url, canonical_url, title, snippet,
  language, language_confidence, published_at, fetched_at, ts, group_id, search_text,
  sentiment, sentiment_by, sentiment_at,
  ai_sentiment, ai_sentiment_conf, ai_title_en, ai_model, ai_at,
  source_type, author, safety_reviewed_at, safety_flag, safety_flag_reason, safety_attempts,
  scrape_meta
FROM articles;

DROP TABLE articles;
ALTER TABLE articles_new RENAME TO articles;

CREATE INDEX idx_articles_ws_ts ON articles(workspace_id, ts);
CREATE INDEX idx_articles_group ON articles(workspace_id, group_id);
CREATE INDEX idx_articles_outlet ON articles(outlet_id);

DROP TABLE IF EXISTS articles_fts;
CREATE VIRTUAL TABLE articles_fts USING fts5(
  search_text,
  content='articles',
  tokenize='unicode61 remove_diacritics 2'
);

INSERT INTO articles_fts(articles_fts) SELECT search_text FROM articles;

PRAGMA foreign_keys = ON;
