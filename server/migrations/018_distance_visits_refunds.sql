-- How far a provider goes for one job. Nobody farther away is called.
ALTER TABLE providers ADD COLUMN travel_km int NOT NULL DEFAULT 25 CHECK (travel_km BETWEEN 5 AND 200);

-- The day of the visit: on the way, reminded, and told that nobody has started.
ALTER TABLE bookings ADD COLUMN on_way_at timestamptz, ADD COLUMN reminded_at timestamptz, ADD COLUMN late_told_at timestamptz;
CREATE FUNCTION fresh_visit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN NEW.on_way_at := NULL; NEW.reminded_at := NULL; NEW.late_told_at := NULL; RETURN NEW; END $$;
-- Another person or another time makes it a new visit.
CREATE TRIGGER bookings_fresh_visit BEFORE UPDATE ON bookings FOR EACH ROW
  WHEN (OLD.provider_id IS DISTINCT FROM NEW.provider_id OR OLD.scheduled_date <> NEW.scheduled_date OR OLD.start_time <> NEW.start_time) EXECUTE FUNCTION fresh_visit();
CREATE INDEX bookings_visit_idx ON bookings (scheduled_date) WHERE late_told_at IS NULL AND status IN ('requested','pending_confirmation','confirmed','provider_assigned');

-- Codes are for people who take jobs in the app. Someone whom the office sends may not use a phone well, so they need none.
ALTER TABLE bookings ADD COLUMN needs_codes boolean NOT NULL DEFAULT true;

ALTER TABLE booking_status_history DROP CONSTRAINT booking_status_history_event_check;
ALTER TABLE booking_status_history ADD CONSTRAINT booking_status_history_event_check CHECK (event IN ('created','status_changed','provider_assigned','rescheduled','price_updated','payment','on_the_way'));

-- Straight-line distance. Empty when either position is not known.
CREATE FUNCTION km_between(lat1 float8, lng1 float8, lat2 float8, lng2 float8) RETURNS float8 LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN lat1 + lng1 + lat2 + lng2 IS NOT NULL THEN 6371 * 2 * asin(least(1, sqrt(power(sin(radians(lat1 - lat2) / 2), 2) + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng1 - lng2) / 2), 2)))) END $$;
-- Minutes from one job to another: roads are longer than a straight line, at about 30 km an hour. Half an hour when we cannot tell.
CREATE FUNCTION travel_minutes(a uuid, b uuid) RETURNS int LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN d.km IS NOT NULL THEN least(300, ceil(d.km * 2.6))::int WHEN x.location_id IS NOT DISTINCT FROM y.location_id THEN 0 ELSE 30 END
  FROM bookings x LEFT JOIN locations lx ON lx.id = x.location_id, bookings y LEFT JOIN locations ly ON ly.id = y.location_id
    CROSS JOIN LATERAL (SELECT km_between(coalesce(x.latitude, lx.latitude)::float8, coalesce(x.longitude, lx.longitude)::float8, coalesce(y.latitude, ly.latitude)::float8, coalesce(y.longitude, ly.longitude)::float8) km) d
  WHERE x.id = a AND y.id = b $$;
-- Whether two times on one day are too close, with the way between them. Plain minutes, because a time of day would start again at midnight.
CREATE FUNCTION too_close(s1 time, e1 time, s2 time, e2 time, gap int) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT extract(epoch FROM s1) / 60 - gap < extract(epoch FROM e2) / 60 AND extract(epoch FROM e1) / 60 + gap > extract(epoch FROM s2) / 60 $$;

-- Money sent back through Cashfree. It counts in `payments` only after Cashfree says that it went.
CREATE TABLE refunds (
  id         text PRIMARY KEY, -- Cashfree refunds one id only once, so asking again is safe
  booking_id uuid NOT NULL REFERENCES bookings ON DELETE RESTRICT,
  order_id   text NOT NULL REFERENCES payment_orders ON DELETE RESTRICT,
  amount     numeric(12,2) NOT NULL CHECK (amount > 0),
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','failed')),
  problem    text NOT NULL DEFAULT '',
  payment_id uuid UNIQUE REFERENCES payments ON DELETE RESTRICT,
  asked_by   uuid REFERENCES users ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX refunds_booking_idx ON refunds (booking_id);
CREATE INDEX refunds_open_idx ON refunds (checked_at) WHERE status = 'open';

-- Managers send people to jobs and may return money until the work is finished. After that only admins can.
INSERT INTO permissions (key, module, description) VALUES ('bookings.assign', 'Bookings', 'Assign providers, and start and finish their jobs for them'), ('refunds.before', 'Bookings', 'Send online payments back before the work is finished'), ('refunds.after', 'Bookings', 'Send online payments back after the work is finished') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions SELECT r.id, p.key FROM roles r CROSS JOIN permissions p WHERE p.key IN ('refunds.before','refunds.after')
  AND (r.key IN ('super_admin','admin') OR EXISTS (SELECT 1 FROM role_permissions x WHERE x.role_id = r.id AND x.permission_key = 'payments.manage')) ON CONFLICT DO NOTHING;
INSERT INTO role_permissions SELECT r.id, p.key FROM roles r CROSS JOIN permissions p WHERE r.key = 'service_manager' AND p.key IN ('refunds.before','bookings.assign') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions SELECT x.role_id, 'bookings.assign' FROM role_permissions x WHERE x.permission_key = 'bookings.manage' ON CONFLICT DO NOTHING;
UPDATE roles SET description = 'Manages the catalogue, providers, coverage and bookings. No financial or security access.' WHERE key = 'service_manager' AND description = 'Manages the catalogue, providers and coverage. No financial or security access.';
