CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  owner TEXT NOT NULL DEFAULT '',
  project_type TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  schema_version TEXT NOT NULL DEFAULT 'v1',
  status TEXT NOT NULL DEFAULT 'draft',
  payload_raw TEXT NOT NULL DEFAULT '{}',
  payload_polished TEXT,
  polish_status TEXT NOT NULL DEFAULT 'idle',
  polish_error TEXT,
  model TEXT,
  prompt_version TEXT,
  polished_prompt TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  submitted_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sub_project_stage ON submissions(project_id, stage);
