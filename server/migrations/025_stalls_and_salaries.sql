-- Two businesses under one roof. Service work: providers earn a share of every job. Deliveries: shops sell through us, and people on a salary bring the orders.

-- What someone does is chosen once. Only the office changes it after they are approved. Empty until they choose.
ALTER TABLE providers ADD COLUMN kind text CHECK (kind IN ('visit','goods')), ADD COLUMN monthly_salary numeric(10,2) CHECK (monthly_salary >= 0);
UPDATE providers p SET kind = (SELECT service_kind(ps.service_id) FROM provider_services ps WHERE ps.provider_id = p.id AND service_kind(ps.service_id) IS NOT NULL ORDER BY service_kind(ps.service_id) DESC LIMIT 1);

-- A shop whose things we sell: a kirana store, a chicken shop, a dairy.
CREATE TABLE stalls (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id        uuid NOT NULL REFERENCES service_categories, -- the group it stands in, such as Veggies
  name               text NOT NULL,
  description        text NOT NULL DEFAULT '',
  photo_url          text,
  owner_name         text NOT NULL DEFAULT '',
  phone              text,
  address            text NOT NULL DEFAULT '', -- where the delivery person picks things up
  location_id        uuid REFERENCES locations ON DELETE SET NULL,
  everywhere         boolean NOT NULL DEFAULT true, -- delivers in every area we serve; otherwise only in stall_areas
  opens_at           time NOT NULL DEFAULT '07:00',
  closes_at          time NOT NULL DEFAULT '21:00',
  days_off           int[] NOT NULL DEFAULT '{}',
  is_open            boolean NOT NULL DEFAULT true, -- the office's switch: off means no new orders at all
  commission_percent numeric(5,2) NOT NULL DEFAULT 10 CHECK (commission_percent BETWEEN 0 AND 100), -- what we keep of each order
  min_order          numeric(10,2) NOT NULL DEFAULT 0 CHECK (min_order >= 0),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  deleted_at         timestamptz,
  CHECK (closes_at > opens_at)
);
CREATE TABLE stall_areas (stall_id uuid REFERENCES stalls ON DELETE CASCADE, location_id uuid REFERENCES locations ON DELETE CASCADE, PRIMARY KEY (stall_id, location_id));

-- An item of a stall is a service with a stall. Everything that works for services works for it too: prices, baskets, offers, translations.
ALTER TABLE services ADD COLUMN stall_id uuid REFERENCES stalls, ADD COLUMN in_stock boolean NOT NULL DEFAULT true, ADD COLUMN own_fields jsonb NOT NULL DEFAULT '[]';
CREATE INDEX services_stall ON services (stall_id) WHERE deleted_at IS NULL;
CREATE FUNCTION service_fields(service uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT category_fields(category_id) || own_fields FROM services WHERE id = service $$;

-- What we already sell goes into a stall of our own, one per group, so nothing disappears.
INSERT INTO stalls (category_id, name, photo_url, commission_percent, opens_at, closes_at) -- our own goods, so all of the money is ours
  SELECT g.id, 'Homiwell ' || coalesce((SELECT name FROM category_translations t WHERE t.category_id = g.id AND t.language = 'en'), 'store'), g.cover_url,
    100,
    coalesce((SELECT min(a.start_time) FROM service_availability a JOIN services s ON s.id = a.service_id WHERE category_root(s.category_id) = g.id AND s.deleted_at IS NULL), '07:00'),
    coalesce((SELECT max(a.end_time) FROM service_availability a JOIN services s ON s.id = a.service_id WHERE category_root(s.category_id) = g.id AND s.deleted_at IS NULL AND a.end_time < '24:00'), '21:00')
  FROM service_categories g WHERE g.parent_id IS NULL AND g.kind = 'goods' AND EXISTS (SELECT 1 FROM services s WHERE category_root(s.category_id) = g.id AND s.deleted_at IS NULL);
UPDATE services s SET stall_id = x.id, commission_type = 'percent', commission_value = 100 FROM stalls x WHERE x.category_id = category_root(s.category_id) AND s.deleted_at IS NULL;

-- An item is offered where the office offers it and where its stall delivers.
CREATE OR REPLACE FUNCTION offered_at(service uuid, everywhere boolean, place_path uuid[]) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT sl.offered FROM service_locations sl WHERE sl.service_id = service AND sl.location_id = ANY(place_path) ORDER BY array_position(place_path, sl.location_id) DESC LIMIT 1), everywhere)
    AND NOT EXISTS (SELECT 1 FROM services s JOIN stalls x ON x.id = s.stall_id WHERE s.id = service AND NOT x.everywhere AND NOT EXISTS (SELECT 1 FROM stall_areas a WHERE a.stall_id = x.id AND a.location_id = ANY(place_path))) $$;

-- For an order, provider_earning is the stall's share and never the delivery person's. `salaried` is kept with the job, so a later change of someone's work changes no old money.
ALTER TABLE bookings ADD COLUMN stall_id uuid REFERENCES stalls, ADD COLUMN salaried boolean NOT NULL DEFAULT false;
CREATE INDEX bookings_stall ON bookings (stall_id) WHERE stall_id IS NOT NULL;
UPDATE bookings b SET stall_id = s.stall_id, salaried = b.provider_id IS NOT NULL FROM services s WHERE s.id = b.service_id AND s.stall_id IS NOT NULL AND b.status NOT IN ('completed','cancelled','rejected');

-- What we paid the people on a salary, one line per payment.
CREATE TABLE salary_payments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_id uuid NOT NULL REFERENCES providers,
  month       date NOT NULL CHECK (extract(day FROM month) = 1),
  amount      numeric(10,2) NOT NULL CHECK (amount > 0),
  reference   text NOT NULL DEFAULT '',
  created_by  uuid REFERENCES users ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX salary_payments_idx ON salary_payments (provider_id, month DESC);

-- Money we sent to a stall. What we owe is its share of the finished and paid orders, less this.
CREATE TABLE stall_payments (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  stall_id   uuid NOT NULL REFERENCES stalls,
  amount     numeric(12,2) NOT NULL CHECK (amount > 0),
  reference  text NOT NULL DEFAULT '',
  created_by uuid REFERENCES users ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stall_payments_idx ON stall_payments (stall_id, created_at DESC);
CREATE FUNCTION stall_earned(stall uuid) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT coalesce(round(sum(b.provider_earning * CASE WHEN b.total > 0 THEN least(1, greatest(0, p.net / b.total)) ELSE 1 END), 2), 0) FROM bookings b
    CROSS JOIN LATERAL (SELECT coalesce(sum(CASE kind WHEN 'payment' THEN amount ELSE -amount END), 0) net FROM payments WHERE booking_id = b.id) p WHERE b.stall_id = stall AND b.status = 'completed' $$;
CREATE FUNCTION stall_owed(stall uuid) RETURNS numeric LANGUAGE sql STABLE AS $$ SELECT stall_earned(stall) - coalesce((SELECT sum(amount) FROM stall_payments WHERE stall_id = stall), 0) $$;
