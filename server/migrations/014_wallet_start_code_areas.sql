-- What Homiwell keeps from each service. The provider receives the rest.
ALTER TABLE services ADD COLUMN commission_type text NOT NULL DEFAULT 'percent' CHECK (commission_type IN ('percent','flat')),
  ADD COLUMN commission_value numeric(10,2) NOT NULL DEFAULT 20 CHECK (commission_value >= 0 AND (commission_type = 'flat' OR commission_value <= 100));

-- Each booking keeps the split it was made with, so a later change never touches jobs already taken. Jobs that were closed before the wallet existed have none.
ALTER TABLE bookings ADD COLUMN commission_type text, ADD COLUMN commission_value numeric(10,2),
  ADD COLUMN start_code text, ADD COLUMN start_tries int NOT NULL DEFAULT 0, ADD COLUMN start_locked_until timestamptz;
UPDATE bookings b SET commission_type = s.commission_type, commission_value = s.commission_value FROM services s WHERE s.id = b.service_id AND b.status NOT IN ('completed','cancelled','rejected');
ALTER TABLE bookings ADD COLUMN provider_earning numeric(12,2) GENERATED ALWAYS AS (CASE WHEN commission_type IS NULL OR price IS NULL THEN NULL
  ELSE greatest(greatest(price - discount, 0) - CASE commission_type WHEN 'percent' THEN round(greatest(price - discount, 0) * commission_value / 100, 2) ELSE commission_value END, 0) END) STORED;

-- Jobs that are waiting to start get a start code now, if their customer has the app to read it in.
UPDATE bookings b SET start_code = lpad(floor(random() * 10000)::int::text, 4, '0') FROM customers c WHERE c.id = b.customer_id AND c.user_id IS NOT NULL AND b.status = 'provider_assigned';

-- Cash that stayed with the provider counts against what we owe them.
ALTER TABLE payments ADD COLUMN kept_by_provider boolean NOT NULL DEFAULT false;

CREATE TABLE withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), provider_id uuid NOT NULL REFERENCES providers ON DELETE RESTRICT, amount numeric(12,2) NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','paid','rejected','cancelled')), sent_to text NOT NULL, reference text NOT NULL DEFAULT '', reason text NOT NULL DEFAULT '',
  decided_by uuid REFERENCES users ON DELETE SET NULL, decided_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX withdrawals_one_open_uq ON withdrawals (provider_id) WHERE status = 'requested';
CREATE INDEX withdrawals_status_idx ON withdrawals (status, created_at);

-- Every rupee in or out of a wallet is one line that is never changed. The balance is their sum.
CREATE TABLE wallet_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, provider_id uuid NOT NULL REFERENCES providers ON DELETE RESTRICT, kind text NOT NULL CHECK (kind IN ('earning','cash_kept','withdrawal','withdrawal_returned','adjustment')),
  amount numeric(12,2) NOT NULL CHECK (amount <> 0), booking_id uuid REFERENCES bookings ON DELETE RESTRICT, withdrawal_id uuid REFERENCES withdrawals ON DELETE RESTRICT,
  note text NOT NULL DEFAULT '', created_by uuid REFERENCES users ON DELETE SET NULL, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX wallet_entries_provider_idx ON wallet_entries (provider_id, id DESC);
CREATE INDEX wallet_entries_booking_idx ON wallet_entries (booking_id);

-- An advert can lead somewhere outside the app.
ALTER TABLE promotions ADD COLUMN link_url text;

-- People who want us in a place where we are not yet.
CREATE TABLE area_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), place text NOT NULL, phone text, latitude numeric(9,6), longitude numeric(9,6), created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX area_requests_place_idx ON area_requests (lower(place));

INSERT INTO permissions (key, module, description) VALUES ('wallet.view', 'Wallet', 'View provider wallets and withdrawals'), ('wallet.manage', 'Wallet', 'Pay or refuse withdrawals and correct wallets') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions SELECT r.id, p.key FROM roles r CROSS JOIN permissions p WHERE p.key IN ('wallet.view','wallet.manage')
  AND (r.key IN ('super_admin','admin') OR EXISTS (SELECT 1 FROM role_permissions x WHERE x.role_id = r.id AND x.permission_key = 'payments.manage')) ON CONFLICT DO NOTHING;
