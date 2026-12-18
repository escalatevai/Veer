-- Child safety screening: flag possible child exploitation items, clear their excerpt,
-- and hide them from normal coverage results until a person reviews the alert.
ALTER TABLE articles ADD COLUMN safety_reviewed_at TEXT;
ALTER TABLE articles ADD COLUMN safety_flag TEXT CHECK (safety_flag IS NULL OR safety_flag IN ('csae','child_exploitation'));
ALTER TABLE articles ADD COLUMN safety_flag_reason TEXT;
CREATE INDEX idx_articles_safety ON articles(workspace_id, safety_flag);
