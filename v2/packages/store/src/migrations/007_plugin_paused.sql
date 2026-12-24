-- Figma loads a file only while it is in view. The page asks the person to bring it to the front.
ALTER TABLE plugin_files ADD COLUMN paused boolean NOT NULL DEFAULT false;
