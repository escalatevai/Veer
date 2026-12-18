-- Source type: what kind of source the article came from.
-- news (news sites, feeds), social (social posts), chat (chat apps), forum, darkweb.
-- kind stays the channel (online/print/broadcast/blog/social/wire). source_type is the wider bucket.
ALTER TABLE articles ADD COLUMN source_type TEXT NOT NULL DEFAULT 'news' CHECK (source_type IN ('news','social','chat','forum','darkweb'));
ALTER TABLE articles ADD COLUMN author TEXT;
CREATE INDEX idx_articles_source_type ON articles(workspace_id, source_type, ts);
-- Backfill existing rows from kind so history keeps a useful type.
UPDATE articles SET source_type = CASE kind WHEN 'social' THEN 'social' WHEN 'blog' THEN 'forum' ELSE 'news' END;
