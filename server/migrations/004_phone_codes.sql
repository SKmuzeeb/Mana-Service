-- One-time codes that prove a person holds a phone number.
CREATE TABLE phone_codes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_type   text NOT NULL CHECK (user_type IN ('customer','provider')),
  phone       text NOT NULL,
  purpose     text NOT NULL CHECK (purpose IN ('register','reset')),
  code_hash   text NOT NULL,
  attempts    int NOT NULL DEFAULT 0,
  sent        boolean NOT NULL DEFAULT true, -- false when nobody was texted, because a reset was asked for an unknown number
  expires_at  timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX phone_codes_phone_idx ON phone_codes (phone, user_type, created_at DESC);
CREATE INDEX phone_codes_created_idx ON phone_codes (created_at);
ALTER TABLE users ADD COLUMN phone_verified_at timestamptz;
