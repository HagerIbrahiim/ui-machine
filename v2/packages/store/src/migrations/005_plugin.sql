-- The Figma plugin. A plugin asks to be connected; a logged-in person allows it on the website; the plugin then
-- gets its own key. Only hashes of the plugin's secrets are stored.
CREATE TABLE plugin_requests (
  id           uuid PRIMARY KEY,
  secret_hash  bytea NOT NULL UNIQUE,
  -- Shown in Figma and on the website, so the person sees that both are the same request.
  code         text NOT NULL,
  user_id      bigint REFERENCES users (id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE plugin_keys (
  key_hash    bytea PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plugin_keys_by_user ON plugin_keys (user_id);

-- Designs people sent from Figma: everything a job needs, so no Figma is opened for it.
CREATE TABLE designs (
  id          uuid PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  file_key    text NOT NULL,
  file_name   text NOT NULL,
  -- The plugin's export of every frame, gzipped JSON.
  data        bytea NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX designs_by_user ON designs (user_id, created_at);

CREATE TABLE design_frames (
  design_id  uuid NOT NULL REFERENCES designs (id) ON DELETE CASCADE,
  n          int NOT NULL,
  node_id    text NOT NULL,
  name       text NOT NULL,
  picture    bytea,
  PRIMARY KEY (design_id, n)
);

-- null: the job reads its design from Figma by the frame's link.
ALTER TABLE jobs ADD COLUMN design_id uuid REFERENCES designs (id) ON DELETE SET NULL;
CREATE INDEX jobs_by_design ON jobs (design_id);
