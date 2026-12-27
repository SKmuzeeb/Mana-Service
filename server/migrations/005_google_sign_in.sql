-- People who sign in with Google have no password until they choose one.
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN google_sub text;
CREATE UNIQUE INDEX users_google_uq ON users (user_type, google_sub) WHERE google_sub IS NOT NULL;
