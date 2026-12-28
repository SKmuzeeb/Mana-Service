-- Once the work has started and everything is paid, the customer gets a code. The provider types it to finish the job.
ALTER TABLE bookings ADD COLUMN finish_code text, ADD COLUMN finish_tries int NOT NULL DEFAULT 0, ADD COLUMN finish_locked_until timestamptz;
UPDATE bookings SET finish_code = lpad(floor(random() * 10000)::int::text, 4, '0') WHERE status = 'in_progress' AND payment_status = 'paid';

-- A reported problem is a ticket: what it is about, and which provider did the work.
ALTER TABLE customer_issues ADD COLUMN kind text NOT NULL DEFAULT 'other' CHECK (kind IN ('provider','quality','payment','app','other')), ADD COLUMN provider_id uuid REFERENCES providers ON DELETE SET NULL;
UPDATE customer_issues i SET provider_id = b.provider_id FROM bookings b WHERE b.id = i.booking_id;
CREATE INDEX issues_provider_idx ON customer_issues (provider_id);

-- Tickets have their own rights, so that managers can handle them without seeing the customer list.
INSERT INTO permissions (key, module, description) VALUES ('tickets.view', 'Tickets', 'View tickets'), ('tickets.manage', 'Tickets', 'Answer and resolve tickets') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions SELECT r.id, p.key FROM roles r CROSS JOIN permissions p WHERE p.key IN ('tickets.view','tickets.manage')
  AND (r.key IN ('super_admin','admin','service_manager','support_staff') OR EXISTS (SELECT 1 FROM role_permissions x WHERE x.role_id = r.id AND x.permission_key = 'customers.manage')) ON CONFLICT DO NOTHING;

-- Codes go only by email now. `who` is what they typed: an email address or a phone number.
DROP TABLE phone_codes;
CREATE TABLE login_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_type text NOT NULL CHECK (user_type IN ('customer','provider')), who text NOT NULL, code_hash text NOT NULL,
  attempts int NOT NULL DEFAULT 0, sent boolean NOT NULL DEFAULT true, expires_at timestamptz NOT NULL, consumed_at timestamptz, created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX login_codes_who_idx ON login_codes (who, created_at DESC);
