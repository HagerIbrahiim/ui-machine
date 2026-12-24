-- Frame links of queued jobs. The UI Machine plugin in the requester's own Figma reads each one.
CREATE TABLE design_reads (
  id          uuid PRIMARY KEY,
  user_id     bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  file_key    text NOT NULL,
  node_id     text NOT NULL,
  state       text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'reading', 'done')),
  -- The plugin's export of the frame, gzipped JSON.
  data        bytea,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX design_reads_open ON design_reads (user_id, file_key) WHERE state <> 'done';

-- The Figma files in which a person's plugin is open now.
CREATE TABLE plugin_files (
  user_id    bigint NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  file_key   text NOT NULL,
  file_name  text NOT NULL,
  seen_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, file_key)
);

-- One read per frame. The job stays in the queue until all are done. Empty for jobs from the command line.
ALTER TABLE jobs ADD COLUMN read_ids uuid[] NOT NULL DEFAULT '{}';

-- Replaced by the plugin reading links: designs sent by hand, and signing in to Figma on the machine.
ALTER TABLE jobs DROP COLUMN design_id;
DROP TABLE design_frames;
DROP TABLE designs;
DROP TABLE figma_logins;
DROP TABLE figma_accounts;

-- The plugin before this one only sends by hand. Its owner connects again, with the new one.
DELETE FROM plugin_keys;
