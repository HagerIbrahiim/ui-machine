-- Projects: one per repo, added once by anyone, visible to teammates with repo access (phase 3).
CREATE TABLE projects (
  id          bigserial PRIMARY KEY,
  provider    text NOT NULL,
  repo        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, repo)
);

-- Build values, encrypted one by one (AES-256-GCM). Never readable back through any command.
CREATE TABLE project_secrets (
  project_id  bigint NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  name        text NOT NULL CHECK (name ~ '^[A-Za-z_][A-Za-z0-9_]*$'),
  kind        text NOT NULL CHECK (kind IN ('secret', 'plain')),
  key_id      text NOT NULL,
  iv          bytea NOT NULL,
  ciphertext  bytea NOT NULL,
  tag         bytea NOT NULL,
  updated_by  text NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, name)
);

-- Who changed which value and when. Never the value.
CREATE TABLE secret_history (
  id          bigserial PRIMARY KEY,
  project_id  bigint NOT NULL REFERENCES projects (id) ON DELETE CASCADE,
  name        text NOT NULL,
  action      text NOT NULL CHECK (action IN ('set', 'delete')),
  kind        text,
  by_user     text NOT NULL,
  at          timestamptz NOT NULL DEFAULT now()
);

-- Jobs are also the queue: a worker takes the oldest ready one with FOR UPDATE SKIP LOCKED.
CREATE TABLE jobs (
  id                 text PRIMARY KEY,
  project_id         bigint NOT NULL REFERENCES projects (id),
  requester          text NOT NULL,
  -- Jobs with the same lock key never run at the same time (the same existing target branch).
  lock_key           text NOT NULL,
  request            jsonb NOT NULL,
  status             text NOT NULL CHECK (status IN ('queued', 'running', 'cancel_requested', 'done', 'stopped', 'cancelled', 'failed')),
  step               text,
  reason             text,
  result             jsonb,
  cost_estimate_usd  numeric,
  attempt            int NOT NULL DEFAULT 0,
  worker             text,
  not_before         timestamptz NOT NULL DEFAULT now(),
  heartbeat_at       timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  started_at         timestamptz,
  finished_at        timestamptz
);
CREATE UNIQUE INDEX jobs_one_active_per_lock ON jobs (lock_key) WHERE status IN ('running', 'cancel_requested');
CREATE INDEX jobs_ready ON jobs (created_at) WHERE status = 'queued';

-- Every log line, masked before it is written.
CREATE TABLE job_logs (
  seq     bigserial PRIMARY KEY,
  job_id  text NOT NULL REFERENCES jobs (id) ON DELETE CASCADE,
  at      timestamptz NOT NULL DEFAULT now(),
  kind    text NOT NULL CHECK (kind IN ('step', 'info')),
  line    text NOT NULL
);
CREATE INDEX job_logs_by_job ON job_logs (job_id, seq);

-- The whole machine waits (Claude usage limit, until it resets).
CREATE TABLE machine_pause (
  id      int PRIMARY KEY CHECK (id = 1),
  until   timestamptz NOT NULL,
  reason  text NOT NULL
);
