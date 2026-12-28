-- One bill for every job that is finished and paid. What it says is kept as it was on that day, whatever changes later.
CREATE TABLE bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), serial bigint NOT NULL UNIQUE, number text NOT NULL UNIQUE, booking_id uuid NOT NULL UNIQUE REFERENCES bookings ON DELETE RESTRICT,
  /** Whoever has the link can read the bill, so it cannot be guessed. */ token text NOT NULL UNIQUE, details jsonb NOT NULL, total numeric(12,2) NOT NULL CHECK (total >= 0), issued_at timestamptz NOT NULL DEFAULT now(),
  mail_due boolean NOT NULL DEFAULT false, mail_tries int NOT NULL DEFAULT 0, mail_next timestamptz NOT NULL DEFAULT now(), mailed_at timestamptz);
CREATE INDEX bills_mail_idx ON bills (mail_next) WHERE mail_due;

-- What broke on the server, the websites and in the apps. The same fault is one line with a count.
CREATE TABLE problems (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), fingerprint text NOT NULL UNIQUE, source text NOT NULL CHECK (source IN ('server','admin','customer_site','provider_site','customer_app','provider_app')),
  message text NOT NULL, detail text NOT NULL DEFAULT '', place text NOT NULL DEFAULT '', version text NOT NULL DEFAULT '', times int NOT NULL DEFAULT 1,
  first_at timestamptz NOT NULL DEFAULT now(), last_at timestamptz NOT NULL DEFAULT now(), told_at timestamptz, fixed_at timestamptz, fixed_by uuid REFERENCES users ON DELETE SET NULL);
CREATE INDEX problems_open_idx ON problems (last_at DESC) WHERE fixed_at IS NULL;

INSERT INTO permissions (key, module, description) VALUES ('problems.view', 'Settings', 'Get alerts when the apps or websites break') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions SELECT r.id, 'problems.view' FROM roles r WHERE r.key IN ('super_admin','admin') ON CONFLICT DO NOTHING;
