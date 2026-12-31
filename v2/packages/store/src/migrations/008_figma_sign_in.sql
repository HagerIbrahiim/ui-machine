-- Signing in to Figma on the machine is back, for people who cannot use the plugin (it needs Figma's desktop app).
-- The login itself is never here: the Figma app keeps it in a Docker volume named after `space`, a random id, so a
-- rebuilt database can never point to an older person's volume.
CREATE TABLE figma_accounts (
  user_id       bigint PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  space         text NOT NULL UNIQUE,
  connected_at  timestamptz NOT NULL DEFAULT now(),
  -- Figma asks for a new sign-in: the person must connect again.
  refused       boolean NOT NULL DEFAULT false
);

-- A sign-in in progress, or the last one that failed. At most one per person.
CREATE TABLE figma_logins (
  space       text PRIMARY KEY,
  -- null: started by the setup script, before anyone logged in to the website.
  user_id     bigint UNIQUE REFERENCES users (id) ON DELETE CASCADE,
  -- Only for the setup script's: whoever brings this key to the website gets the login.
  claim_hash  bytea UNIQUE,
  state       text NOT NULL CHECK (state IN ('starting', 'waiting', 'saving', 'signed-in', 'failed')),
  -- The screen to sign in on, with its one-time password. Gone when the sign-in ends.
  screen      text,
  error       text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK ((user_id IS NULL) = (claim_hash IS NOT NULL))
);
