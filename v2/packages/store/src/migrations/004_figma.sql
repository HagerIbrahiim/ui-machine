-- Each person's own Figma. The login itself is never here: the Figma app keeps it in a Docker volume named after
-- `space`, a random id, so a rebuilt database can never point to an older person's volume.
CREATE TABLE figma_accounts (
  user_id       bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  space         text NOT NULL UNIQUE,
  connected_at  timestamptz NOT NULL DEFAULT now(),
  -- Figma asks for a new sign-in: the person must connect again.
  refused       boolean NOT NULL DEFAULT false
);

-- A sign-in in progress, or the last one that failed. At most one per person.
CREATE TABLE figma_logins (
  user_id     bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  space       text NOT NULL UNIQUE,
  state       text NOT NULL CHECK (state IN ('starting', 'waiting', 'saving', 'failed')),
  -- The screen to sign in on, with its one-time password. Gone when the sign-in ends.
  screen      text,
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
