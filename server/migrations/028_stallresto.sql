-- StallResto: the owner of a stall or restaurant signs in and looks after it. The office can still do everything for those who find it hard.
ALTER TABLE users DROP CONSTRAINT users_user_type_check, ADD CONSTRAINT users_user_type_check CHECK (user_type IN ('admin','customer','provider','owner'));
ALTER TABLE login_codes DROP CONSTRAINT login_codes_user_type_check, ADD CONSTRAINT login_codes_user_type_check CHECK (user_type IN ('customer','provider','owner'));
ALTER TABLE invites DROP CONSTRAINT invites_user_type_check, ADD CONSTRAINT invites_user_type_check CHECK (user_type IN ('customer','provider','owner'));
CREATE TABLE owners (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid UNIQUE REFERENCES users ON DELETE SET NULL,
  full_name  text NOT NULL,
  phone      text,
  email      text,
  status     text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE stalls ADD COLUMN owner_id uuid REFERENCES owners ON DELETE SET NULL,
  ADD COLUMN type text NOT NULL DEFAULT 'stall' CHECK (type IN ('stall','restaurant')),
  ADD COLUMN state text NOT NULL DEFAULT 'live' CHECK (state IN ('pending','live','rejected')), -- customers see only live ones
  ADD COLUMN state_reason text NOT NULL DEFAULT '';
CREATE UNIQUE INDEX stalls_owner_uq ON stalls (owner_id) WHERE owner_id IS NOT NULL AND deleted_at IS NULL; -- one owner, one stall

-- The stall answers an order first. Only then are delivery people called. Empty for a stall without a sign-in, where nobody could answer.
ALTER TABLE bookings ADD COLUMN stall_answer text CHECK (stall_answer IN ('waiting','accepted','declined')), ADD COLUMN stall_answered_at timestamptz,
  ADD COLUMN stall_ring_at timestamptz NOT NULL DEFAULT now(), ADD COLUMN stall_told_at timestamptz, ADD COLUMN ready_at timestamptz;
CREATE INDEX bookings_stall_waiting ON bookings (stall_ring_at) WHERE stall_answer = 'waiting';
ALTER TABLE booking_status_history DROP CONSTRAINT booking_status_history_event_check;
ALTER TABLE booking_status_history ADD CONSTRAINT booking_status_history_event_check CHECK (event IN ('created','status_changed','provider_assigned','rescheduled','price_updated','payment','on_the_way','stall_accepted'));
