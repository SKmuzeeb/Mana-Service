-- New bookings ring on the phones of the nearest free providers. The first to accept gets the job.
CREATE TABLE job_offers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  uuid NOT NULL REFERENCES bookings ON DELETE CASCADE,
  provider_id uuid NOT NULL REFERENCES providers ON DELETE CASCADE,
  -- 'closed' means that someone else took the job, or that it was cancelled, while this phone was still ringing
  status      text NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing','accepted','declined','closed')),
  distance_km numeric(7,1),
  created_at  timestamptz NOT NULL DEFAULT now(),
  answered_at timestamptz,
  UNIQUE (booking_id, provider_id)
);
CREATE INDEX job_offers_ringing_idx ON job_offers (provider_id) WHERE status = 'ringing';

-- One row per phone that has one of our apps and someone signed in to it.
CREATE TABLE devices (
  token       text PRIMARY KEY,
  user_id     uuid NOT NULL REFERENCES users ON DELETE CASCADE,
  session_id  uuid NOT NULL REFERENCES sessions ON DELETE CASCADE,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX devices_user_idx ON devices (user_id);
-- Notifications that still have to be shown on the phone.
ALTER TABLE notifications ADD COLUMN push_due boolean NOT NULL DEFAULT false;
CREATE INDEX notifications_push_idx ON notifications (created_at) WHERE push_due;

-- Where the provider was when the app was last open. Used only to call the nearest first.
ALTER TABLE providers ADD COLUMN latitude numeric(9,6), ADD COLUMN longitude numeric(9,6), ADD COLUMN located_at timestamptz;
-- The customer's exact spot, when they chose to share it. Otherwise the village or town is used.
ALTER TABLE bookings ADD COLUMN latitude numeric(9,6), ADD COLUMN longitude numeric(9,6);
-- When to call the next providers, and when the office was told that nobody accepted.
ALTER TABLE bookings ADD COLUMN ring_next_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN office_told_at timestamptz;
-- Bookings from before this feature stay with the office, so no phone rings for them.
ALTER TABLE bookings ADD COLUMN rings boolean NOT NULL DEFAULT false;
ALTER TABLE bookings ALTER COLUMN rings SET DEFAULT true;
CREATE INDEX bookings_ring_idx ON bookings (ring_next_at) WHERE provider_id IS NULL AND rings;
