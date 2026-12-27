-- Uploaded images and the Android apps. Servers in the cloud do not keep files, and the database is already backed up.
CREATE TABLE files (
  name       text PRIMARY KEY,
  type       text NOT NULL,
  data       bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE files ALTER COLUMN data SET STORAGE EXTERNAL; -- already compressed
