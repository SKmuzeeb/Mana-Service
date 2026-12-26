-- Locations, categories and services
CREATE TABLE locations (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id  uuid REFERENCES locations ON DELETE RESTRICT,
  type       text NOT NULL CHECK (type IN ('country','state','district','mandal','city','town','village','locality')),
  name       text NOT NULL,
  pincode    text CHECK (pincode IS NULL OR pincode ~ '^[1-9][0-9]{5}$'),
  latitude   numeric(9,6),
  longitude  numeric(9,6),
  is_active  boolean NOT NULL DEFAULT true,
  -- Ancestor chain including this row. Makes "everything inside district X" one indexed lookup.
  path       uuid[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((type = 'country') = (parent_id IS NULL))
);
CREATE UNIQUE INDEX locations_name_uq ON locations (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'), type, lower(name));
CREATE INDEX locations_parent_idx ON locations (parent_id);
CREATE INDEX locations_path_idx ON locations USING gin (path);
CREATE INDEX locations_name_idx ON locations (lower(name) text_pattern_ops);

CREATE FUNCTION location_rank(t text) RETURNS int LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE t WHEN 'country' THEN 0 WHEN 'state' THEN 1 WHEN 'district' THEN 2 WHEN 'mandal' THEN 3
              WHEN 'city' THEN 4 WHEN 'town' THEN 4 WHEN 'village' THEN 4 ELSE 5 END $$;

CREATE FUNCTION locations_set_path() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE p record;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
    RAISE EXCEPTION 'A location cannot be moved to another parent';
  END IF;
  IF NEW.parent_id IS NULL THEN NEW.path = ARRAY[NEW.id]; RETURN NEW; END IF;
  SELECT type, path INTO p FROM locations WHERE id = NEW.parent_id;
  IF location_rank(NEW.type) <= location_rank(p.type) THEN
    RAISE EXCEPTION 'A % cannot be placed inside a %', NEW.type, p.type USING ERRCODE = 'check_violation';
  END IF;
  NEW.path = p.path || NEW.id;
  RETURN NEW;
END $$;
CREATE TRIGGER locations_path BEFORE INSERT OR UPDATE OF parent_id, type ON locations FOR EACH ROW EXECUTE FUNCTION locations_set_path();

CREATE TABLE service_categories (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id     uuid REFERENCES service_categories ON DELETE RESTRICT,
  slug          text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  icon          text NOT NULL DEFAULT 'wrench',
  cover_url     text,
  display_order int NOT NULL DEFAULT 0,
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (parent_id <> id)
);
CREATE INDEX categories_parent_idx ON service_categories (parent_id, display_order);
CREATE TABLE category_translations (
  category_id     uuid NOT NULL REFERENCES service_categories ON DELETE CASCADE,
  language        text NOT NULL REFERENCES languages,
  name            text NOT NULL,
  description     text NOT NULL DEFAULT '',
  seo_title       text NOT NULL DEFAULT '',
  seo_description text NOT NULL DEFAULT '',
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (category_id, language)
);

CREATE TABLE services (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                      text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category_id               uuid NOT NULL REFERENCES service_categories ON DELETE RESTRICT,
  service_type              text NOT NULL CHECK (service_type IN ('home','online','at_location')),
  offering_type             text NOT NULL DEFAULT 'individual' CHECK (offering_type IN ('individual','package')),
  duration_minutes          int CHECK (duration_minutes > 0),
  thumbnail_url             text,
  required_customer_info    text[] NOT NULL DEFAULT '{}',
  -- coverage
  all_locations             boolean NOT NULL DEFAULT true,
  service_radius_km         numeric(6,1) CHECK (service_radius_km > 0),
  -- providers
  allow_providers           boolean NOT NULL DEFAULT true,
  provider_approval_required boolean NOT NULL DEFAULT true,
  min_provider_rating       numeric(2,1) CHECK (min_provider_rating BETWEEN 1 AND 5),
  -- booking rules
  online_booking            boolean NOT NULL DEFAULT true,
  confirmation_type         text NOT NULL DEFAULT 'manual' CHECK (confirmation_type IN ('instant','manual')),
  cancellation_allowed      boolean NOT NULL DEFAULT true,
  cancellation_window_hours int NOT NULL DEFAULT 2 CHECK (cancellation_window_hours >= 0),
  cancellation_fee_percent  numeric(5,2) NOT NULL DEFAULT 0 CHECK (cancellation_fee_percent BETWEEN 0 AND 100),
  reschedule_allowed        boolean NOT NULL DEFAULT true,
  reschedule_window_hours   int NOT NULL DEFAULT 2 CHECK (reschedule_window_hours >= 0),
  max_reschedules           int NOT NULL DEFAULT 2 CHECK (max_reschedules >= 0),
  min_advance_hours         int NOT NULL DEFAULT 1 CHECK (min_advance_hours >= 0),
  max_advance_days          int NOT NULL DEFAULT 30 CHECK (max_advance_days > 0),
  -- visibility
  status                    text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  is_featured               boolean NOT NULL DEFAULT false,
  is_popular                boolean NOT NULL DEFAULT false,
  show_on_homepage          boolean NOT NULL DEFAULT false,
  rating_avg                numeric(3,2) NOT NULL DEFAULT 0,
  rating_count              int NOT NULL DEFAULT 0,
  published_at              timestamptz,
  deleted_at                timestamptz,
  created_by                uuid REFERENCES users ON DELETE SET NULL,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX services_category_idx ON services (category_id);
CREATE INDEX services_live_idx ON services (status, created_at DESC) WHERE deleted_at IS NULL;

CREATE TABLE service_translations (
  service_id           uuid NOT NULL REFERENCES services ON DELETE CASCADE,
  language             text NOT NULL REFERENCES languages,
  name                 text NOT NULL,
  short_description    text NOT NULL DEFAULT '',
  description          text NOT NULL DEFAULT '',
  booking_requirements text NOT NULL DEFAULT '',
  inclusions           text[] NOT NULL DEFAULT '{}',
  keywords             text[] NOT NULL DEFAULT '{}',
  seo_title            text NOT NULL DEFAULT '',
  seo_description      text NOT NULL DEFAULT '',
  updated_at           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (service_id, language)
);
CREATE TABLE service_images (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES services ON DELETE CASCADE,
  url        text NOT NULL,
  sort_order int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_images_idx ON service_images (service_id, sort_order);

CREATE TABLE pricing_configurations (
  service_id    uuid PRIMARY KEY REFERENCES services ON DELETE CASCADE,
  model         text NOT NULL CHECK (model IN ('fixed','starting','range','hourly','quote','free')),
  amount        numeric(12,2) CHECK (amount >= 0),
  max_amount    numeric(12,2),
  minimum_hours numeric(4,1) CHECK (minimum_hours > 0),
  currency      char(3) NOT NULL DEFAULT 'INR',
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK (model IN ('quote','free') OR amount IS NOT NULL),
  CHECK (model <> 'range' OR max_amount > amount)
);
CREATE TABLE service_locations (
  service_id  uuid NOT NULL REFERENCES services ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES locations ON DELETE CASCADE,
  PRIMARY KEY (service_id, location_id)
);
CREATE INDEX service_locations_loc_idx ON service_locations (location_id);
CREATE TABLE service_availability (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_id uuid NOT NULL REFERENCES services ON DELETE CASCADE,
  weekday    smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6), -- 0 = Sunday
  start_time time NOT NULL,
  end_time   time NOT NULL,
  CHECK (end_time > start_time),
  UNIQUE (service_id, weekday, start_time)
);

CREATE TRIGGER t_locations BEFORE UPDATE ON locations FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER t_categories BEFORE UPDATE ON service_categories FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER t_services BEFORE UPDATE ON services FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
