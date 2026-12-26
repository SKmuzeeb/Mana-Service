-- People, bookings, money, reviews and promotions
CREATE TABLE customers (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid UNIQUE REFERENCES users ON DELETE SET NULL,
  full_name   text NOT NULL,
  phone       text NOT NULL UNIQUE,
  email       text,
  address     text NOT NULL DEFAULT '',
  location_id uuid REFERENCES locations ON DELETE SET NULL,
  status      text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','suspended')),
  notes       text NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customers_created_idx ON customers (created_at DESC);
CREATE INDEX customers_location_idx ON customers (location_id);

CREATE TABLE providers (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid UNIQUE REFERENCES users ON DELETE SET NULL,
  full_name        text NOT NULL,
  phone            text NOT NULL UNIQUE,
  email            text,
  photo_url        text,
  bio              text NOT NULL DEFAULT '',
  address          text NOT NULL DEFAULT '',
  location_id      uuid REFERENCES locations ON DELETE SET NULL,
  experience_years int NOT NULL DEFAULT 0 CHECK (experience_years BETWEEN 0 AND 70),
  status           text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','suspended','active','inactive')),
  status_reason    text,
  approved_at      timestamptz,
  rating_avg       numeric(3,2) NOT NULL DEFAULT 0,
  rating_count     int NOT NULL DEFAULT 0,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX providers_status_idx ON providers (status, created_at DESC);
CREATE INDEX providers_location_idx ON providers (location_id);

-- Sensitive records live apart from the profile and are encrypted by the application.
CREATE TABLE provider_identity (
  provider_id        uuid PRIMARY KEY REFERENCES providers ON DELETE CASCADE,
  status             text NOT NULL DEFAULT 'not_submitted' CHECK (status IN ('not_submitted','pending','verified','rejected')),
  document_type      text CHECK (document_type IN ('aadhaar','pan','voter_id','driving_licence')),
  document_encrypted text,
  document_last4     text,
  verified_by        uuid REFERENCES users ON DELETE SET NULL,
  verified_at        timestamptz,
  updated_at         timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE provider_payment_details (
  provider_id       uuid PRIMARY KEY REFERENCES providers ON DELETE CASCADE,
  account_holder    text,
  bank_name         text,
  ifsc              text,
  account_encrypted text,
  account_last4     text,
  upi_encrypted     text,
  updated_at        timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE provider_services (
  provider_id uuid NOT NULL REFERENCES providers ON DELETE CASCADE,
  service_id  uuid NOT NULL REFERENCES services ON DELETE CASCADE,
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  source      text NOT NULL DEFAULT 'provider' CHECK (source IN ('provider','admin')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider_id, service_id)
);
CREATE INDEX provider_services_service_idx ON provider_services (service_id, status);
CREATE TABLE provider_areas (
  provider_id uuid NOT NULL REFERENCES providers ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES locations ON DELETE CASCADE,
  PRIMARY KEY (provider_id, location_id)
);
CREATE INDEX provider_areas_loc_idx ON provider_areas (location_id);
CREATE TABLE provider_availability (
  provider_id uuid NOT NULL REFERENCES providers ON DELETE CASCADE,
  weekday     smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time  time NOT NULL,
  end_time    time NOT NULL,
  CHECK (end_time > start_time),
  PRIMARY KEY (provider_id, weekday, start_time)
);

CREATE TABLE promotions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name           text NOT NULL,
  description    text NOT NULL DEFAULT '',
  type           text NOT NULL CHECK (type IN ('campaign','banner','service_offer','coupon','featured')),
  banner_url     text,
  starts_at      date NOT NULL,
  ends_at        date NOT NULL,
  discount_type  text CHECK (discount_type IN ('percent','flat')),
  discount_value numeric(12,2) CHECK (discount_value > 0),
  max_discount   numeric(12,2) CHECK (max_discount > 0),
  min_order      numeric(12,2) NOT NULL DEFAULT 0 CHECK (min_order >= 0),
  all_services   boolean NOT NULL DEFAULT true,
  is_active      boolean NOT NULL DEFAULT true,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at >= starts_at),
  CHECK (discount_type IS DISTINCT FROM 'percent' OR discount_value <= 100),
  CHECK (type IN ('banner','featured') OR (discount_type IS NOT NULL AND discount_value IS NOT NULL))
);
CREATE INDEX promotions_live_idx ON promotions (is_active, starts_at, ends_at);
CREATE TABLE promotion_services (
  promotion_id uuid NOT NULL REFERENCES promotions ON DELETE CASCADE,
  service_id   uuid NOT NULL REFERENCES services ON DELETE CASCADE,
  PRIMARY KEY (promotion_id, service_id)
);
CREATE TABLE coupons (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  promotion_id       uuid NOT NULL UNIQUE REFERENCES promotions ON DELETE CASCADE,
  code               text NOT NULL UNIQUE CHECK (code ~ '^[A-Z0-9]{3,20}$'),
  usage_limit        int CHECK (usage_limit > 0),
  per_customer_limit int CHECK (per_customer_limit > 0),
  created_at         timestamptz NOT NULL DEFAULT now()
);

CREATE SEQUENCE booking_code_seq START 10001;
CREATE TABLE bookings (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code             text NOT NULL UNIQUE DEFAULT 'MS-' || nextval('booking_code_seq'),
  customer_id      uuid NOT NULL REFERENCES customers ON DELETE RESTRICT,
  service_id       uuid NOT NULL REFERENCES services ON DELETE RESTRICT,
  provider_id      uuid REFERENCES providers ON DELETE RESTRICT,
  source           text NOT NULL DEFAULT 'app' CHECK (source IN ('app','admin')),
  scheduled_date   date NOT NULL,
  start_time       time NOT NULL,
  end_time         time NOT NULL,
  location_id      uuid REFERENCES locations ON DELETE SET NULL,
  address          text NOT NULL DEFAULT '',
  customer_notes   text NOT NULL DEFAULT '',
  hours            numeric(4,1),
  price            numeric(12,2) CHECK (price >= 0), -- NULL until a quotation is agreed
  discount         numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total            numeric(12,2) GENERATED ALWAYS AS (greatest(price - discount, 0)) STORED,
  promotion_id     uuid REFERENCES promotions ON DELETE SET NULL,
  coupon_id        uuid REFERENCES coupons ON DELETE SET NULL,
  status           text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','pending_confirmation','confirmed','provider_assigned','in_progress','completed','cancelled','rejected')),
  payment_status   text NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','partially_paid','paid','refunded')),
  cancel_reason    text,
  cancelled_by     text CHECK (cancelled_by IN ('customer','provider','admin')),
  cancellation_fee numeric(12,2) NOT NULL DEFAULT 0,
  reschedule_count int NOT NULL DEFAULT 0,
  completed_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (status NOT IN ('provider_assigned','in_progress','completed') OR provider_id IS NOT NULL)
);
CREATE INDEX bookings_created_idx ON bookings (created_at DESC);
CREATE INDEX bookings_status_idx ON bookings (status, created_at DESC);
CREATE INDEX bookings_customer_idx ON bookings (customer_id, created_at DESC);
CREATE INDEX bookings_provider_idx ON bookings (provider_id, scheduled_date);
CREATE INDEX bookings_service_idx ON bookings (service_id);
CREATE INDEX bookings_location_idx ON bookings (location_id);
CREATE INDEX bookings_scheduled_idx ON bookings (scheduled_date);

CREATE TABLE booking_status_history (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id  uuid NOT NULL REFERENCES bookings ON DELETE CASCADE,
  event       text NOT NULL CHECK (event IN ('created','status_changed','provider_assigned','rescheduled','price_updated','payment')),
  from_status text,
  to_status   text,
  note        text NOT NULL DEFAULT '',
  actor_id    uuid REFERENCES users ON DELETE SET NULL,
  actor_name  text NOT NULL,
  actor_type  text NOT NULL CHECK (actor_type IN ('admin','customer','provider','system')),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_history_idx ON booking_status_history (booking_id, created_at);
CREATE TABLE booking_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  uuid NOT NULL REFERENCES bookings ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('admin','customer','provider')),
  sender_name text NOT NULL,
  sender_id   uuid REFERENCES users ON DELETE SET NULL,
  is_internal boolean NOT NULL DEFAULT false, -- staff-only note, never sent to the mobile apps
  body        text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_messages_idx ON booking_messages (booking_id, created_at);

CREATE TABLE payments (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id  uuid NOT NULL REFERENCES bookings ON DELETE RESTRICT,
  kind        text NOT NULL CHECK (kind IN ('payment','refund')),
  amount      numeric(12,2) NOT NULL CHECK (amount > 0),
  method      text NOT NULL CHECK (method IN ('cash','upi','card','bank_transfer','gateway')),
  reference   text NOT NULL DEFAULT '',
  recorded_by uuid REFERENCES users ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_booking_idx ON payments (booking_id);
CREATE INDEX payments_created_idx ON payments (created_at);

CREATE TABLE reviews (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id     uuid NOT NULL UNIQUE REFERENCES bookings ON DELETE CASCADE,
  customer_id    uuid NOT NULL REFERENCES customers ON DELETE CASCADE,
  service_id     uuid NOT NULL REFERENCES services ON DELETE CASCADE,
  provider_id    uuid REFERENCES providers ON DELETE SET NULL,
  rating         smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment        text NOT NULL DEFAULT '',
  status         text NOT NULL DEFAULT 'published' CHECK (status IN ('published','flagged','hidden')),
  hidden_reason  text,
  admin_response text,
  responded_at   timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reviews_service_idx ON reviews (service_id, status);
CREATE INDEX reviews_provider_idx ON reviews (provider_id, status);
CREATE INDEX reviews_created_idx ON reviews (created_at DESC);

CREATE FUNCTION refresh_ratings() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r reviews;
BEGIN
  r := coalesce(NEW, OLD);
  UPDATE services s SET (rating_avg, rating_count) =
    (SELECT coalesce(avg(rating),0), count(*) FROM reviews WHERE service_id = r.service_id AND status <> 'hidden') WHERE s.id = r.service_id;
  UPDATE providers p SET (rating_avg, rating_count) =
    (SELECT coalesce(avg(rating),0), count(*) FROM reviews WHERE provider_id = r.provider_id AND status <> 'hidden') WHERE p.id = r.provider_id;
  RETURN NULL;
END $$;
CREATE TRIGGER reviews_rating AFTER INSERT OR DELETE OR UPDATE OF rating, status ON reviews FOR EACH ROW EXECUTE FUNCTION refresh_ratings();

CREATE TABLE customer_issues (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers ON DELETE CASCADE,
  booking_id  uuid REFERENCES bookings ON DELETE SET NULL,
  subject     text NOT NULL,
  description text NOT NULL DEFAULT '',
  status      text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved')),
  resolution  text,
  resolved_at timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX issues_customer_idx ON customer_issues (customer_id);
CREATE INDEX issues_status_idx ON customer_issues (status);

DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['customers','providers','promotions','bookings','reviews','customer_issues'] LOOP
    EXECUTE format('CREATE TRIGGER t_%1$s BEFORE UPDATE ON %1$s FOR EACH ROW EXECUTE FUNCTION touch_updated_at()', t);
  END LOOP;
END $$;
