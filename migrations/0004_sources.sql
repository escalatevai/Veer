-- Live coverage sources: an outlet can be captured from an RSS/Atom feed, a sitemap or a public listing page.
ALTER TABLE outlets ADD COLUMN capture_type TEXT NOT NULL DEFAULT 'rss' CHECK (capture_type IN ('rss','sitemap','page'));

-- One row per source test or capture attempt (ok or failed), so a past failure cannot disappear silently.
CREATE TABLE source_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  outlet_id TEXT REFERENCES outlets(id) ON DELETE SET NULL,
  outlet_name TEXT NOT NULL,
  event TEXT NOT NULL CHECK (event IN ('test','capture')),
  status TEXT NOT NULL CHECK (status IN ('ok','failed')),
  capture_type TEXT NOT NULL,
  url TEXT NOT NULL,
  items_seen INTEGER NOT NULL DEFAULT 0,
  items_new INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  at TEXT NOT NULL
);
CREATE INDEX idx_source_events_ws ON source_events(workspace_id, at);
