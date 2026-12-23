-- Each person's own Claude. The login itself is never here: Claude Code keeps it in a Docker volume named
-- after `space`, a random id, so a rebuilt database can never point to an older person's volume.
CREATE TABLE claude_accounts (
  user_id           bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  space             text NOT NULL UNIQUE,
  connected_at      timestamptz NOT NULL DEFAULT now(),
  login_expires_at  timestamptz,
  -- Claude refused the login: the person must connect again.
  refused           boolean NOT NULL DEFAULT false,
  -- This person's jobs wait (their usage limit, until it resets).
  paused_until      timestamptz
);

-- A sign-in in progress, or the last one that failed. At most one per person.
CREATE TABLE claude_logins (
  user_id     bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  space       text NOT NULL UNIQUE,
  state       text NOT NULL CHECK (state IN ('starting', 'waiting', 'checking', 'failed')),
  url         text,
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- One running job per person: two would renew the same login at the same moment.
-- The worker runs this before it takes any job, so a row still "running" is left over from a stop.
UPDATE jobs SET
  status = CASE status WHEN 'running' THEN 'queued' ELSE 'cancelled' END,
  finished_at = CASE status WHEN 'running' THEN NULL ELSE now() END,
  worker = NULL, step = NULL, started_at = NULL, heartbeat_at = NULL
WHERE status IN ('running', 'cancel_requested') AND user_id IS NOT NULL;
CREATE UNIQUE INDEX jobs_one_active_per_user ON jobs (user_id) WHERE status IN ('running', 'cancel_requested');
