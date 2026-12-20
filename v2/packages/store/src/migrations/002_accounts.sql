-- One UI Machine user per developer, with one or more linked provider accounts (GitHub, Bitbucket).
CREATE TABLE users (
  id          bigserial PRIMARY KEY,
  name        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- A provider login linked to a user. Tokens are encrypted (same key ring as project values).
CREATE TABLE accounts (
  id                 bigserial PRIMARY KEY,
  user_id            bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  provider           text NOT NULL CHECK (provider IN ('github', 'bitbucket')),
  provider_user_id   text NOT NULL,
  username           text NOT NULL,
  avatar_url         text,
  key_id             text NOT NULL,
  iv                 bytea NOT NULL,
  ciphertext         bytea NOT NULL,
  tag                bytea NOT NULL,
  access_expires_at  timestamptz,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_user_id),
  UNIQUE (user_id, provider)
);

-- Only the SHA-256 of the session id is stored: a copy of the database cannot be used to log in.
CREATE TABLE sessions (
  id_hash     bytea PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_by_user ON sessions (user_id);

-- Projects now come from a provider; `repo` is "owner/name" for github/bitbucket, a path for local.
ALTER TABLE projects DROP CONSTRAINT IF EXISTS projects_provider_check;
ALTER TABLE projects ADD CONSTRAINT projects_provider_check CHECK (provider IN ('local', 'github', 'bitbucket'));
ALTER TABLE projects ADD COLUMN added_by bigint REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE projects ADD COLUMN default_branch text;

-- Jobs queued from the website know their user.
ALTER TABLE jobs ADD COLUMN user_id bigint REFERENCES users (id) ON DELETE SET NULL;
