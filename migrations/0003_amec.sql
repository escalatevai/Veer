-- AMEC Integrated Evaluation Framework evaluations.
-- Inputs, activities, outtakes, outcomes and impact are entered by the team.
-- Outputs are measured live from captured coverage (see routes/amec.ts).
CREATE TABLE amec_evaluations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  campaign_id TEXT REFERENCES campaigns(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  objective TEXT NOT NULL DEFAULT '',
  audiences TEXT NOT NULL DEFAULT '',
  activities TEXT NOT NULL DEFAULT '',
  outtakes TEXT NOT NULL DEFAULT '',
  outcomes TEXT NOT NULL DEFAULT '',
  impact TEXT NOT NULL DEFAULT '',
  method TEXT NOT NULL DEFAULT '',
  date_from TEXT NOT NULL,
  date_to TEXT NOT NULL,
  query TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_amec_ws ON amec_evaluations(workspace_id, updated_at);
