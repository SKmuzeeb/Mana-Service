-- Top-level categories are the group services: the tabs on top of the customer's home page.
-- A group says how its services are sold, in which units, and what else to ask when someone books.
ALTER TABLE service_categories
  ADD COLUMN kind   text NOT NULL DEFAULT 'visit' CHECK (kind IN ('visit','goods')),
  ADD COLUMN units  text[] NOT NULL DEFAULT '{}',
  ADD COLUMN fields jsonb NOT NULL DEFAULT '[]'; -- [{ key, type, required, only (a part of the group), label: {en,te,hi}, options: [{en,te,hi}] }]

CREATE FUNCTION category_root(category uuid) RETURNS uuid LANGUAGE sql STABLE AS $$
  WITH RECURSIVE up AS (SELECT id, parent_id FROM service_categories WHERE id = category UNION ALL SELECT c.id, c.parent_id FROM service_categories c JOIN up ON c.id = up.parent_id)
  SELECT id FROM up WHERE parent_id IS NULL $$;
-- Customers can use a service only while its category and everything above it is on.
CREATE FUNCTION category_live(category uuid) RETURNS boolean LANGUAGE sql STABLE AS $$
  WITH RECURSIVE up AS (SELECT id, parent_id, is_active FROM service_categories WHERE id = category UNION ALL SELECT c.id, c.parent_id, c.is_active FROM service_categories c JOIN up ON c.id = up.parent_id)
  SELECT coalesce(bool_and(is_active), false) FROM up $$;

-- The questions for one service: those of its group, less those meant for another part of the group.
CREATE FUNCTION category_fields(category uuid) RETURNS jsonb LANGUAGE sql STABLE AS $$
  WITH RECURSIVE up AS (SELECT id, parent_id, fields FROM service_categories WHERE id = category UNION ALL SELECT c.id, c.parent_id, c.fields FROM service_categories c JOIN up ON c.id = up.parent_id)
  SELECT coalesce(jsonb_agg(f ORDER BY n), '[]') FROM up, jsonb_array_elements(up.fields) WITH ORDINALITY x(f, n) WHERE up.parent_id IS NULL AND (f->>'only' IS NULL OR f->>'only' IN (SELECT id::text FROM up)) $$;

-- What the office switched off: the highest one that is off, or the group itself when everything is on.
CREATE FUNCTION category_off(category uuid) RETURNS uuid LANGUAGE sql STABLE AS $$
  WITH RECURSIVE up AS (SELECT id, parent_id, is_active, 1 n FROM service_categories WHERE id = category UNION ALL SELECT c.id, c.parent_id, c.is_active, up.n + 1 FROM service_categories c JOIN up ON c.id = up.parent_id)
  SELECT id FROM up ORDER BY is_active, n DESC LIMIT 1 $$;

-- Sold by quantity: `amount` is the price of one unit. Customers choose in steps, such as 0.25 kg.
ALTER TABLE pricing_configurations DROP CONSTRAINT pricing_configurations_model_check;
ALTER TABLE pricing_configurations
  ADD CONSTRAINT pricing_configurations_model_check CHECK (model IN ('fixed','starting','range','hourly','quote','free','unit')),
  ADD COLUMN unit text, ADD COLUMN step numeric(8,3) CHECK (step > 0), ADD COLUMN min_quantity numeric(8,3) CHECK (min_quantity > 0), ADD COLUMN max_quantity numeric(8,3),
  ADD CONSTRAINT pricing_unit_check CHECK (model <> 'unit' OR (unit IS NOT NULL AND step IS NOT NULL AND min_quantity IS NOT NULL AND max_quantity >= min_quantity));

ALTER TABLE bookings
  ADD COLUMN quantity numeric(10,3) CHECK (quantity > 0), ADD COLUMN unit text,
  ADD COLUMN details jsonb NOT NULL DEFAULT '[]', -- answers to the group's questions: [{ label: {en,te,hi}, value: {en,te,hi} }]
  ADD COLUMN contact_name text, ADD COLUMN contact_phone text; -- the person at the address, when it is not the customer

-- Addresses a customer keeps: their own home, and those of people they book for.
CREATE TABLE customer_addresses (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id   uuid NOT NULL REFERENCES customers ON DELETE CASCADE,
  label         text NOT NULL,
  location_id   uuid NOT NULL REFERENCES locations ON DELETE CASCADE,
  address       text NOT NULL,
  landmark      text NOT NULL DEFAULT '',
  contact_name  text,
  contact_phone text,
  latitude      numeric(9,6),
  longitude     numeric(9,6),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CHECK ((contact_name IS NULL) = (contact_phone IS NULL))
);
CREATE INDEX customer_addresses_idx ON customer_addresses (customer_id, created_at);

-- Translations we made ourselves from the English text. What the office types always wins over these.
CREATE TABLE auto_texts (
  language   text NOT NULL REFERENCES languages ON DELETE CASCADE,
  hash       text NOT NULL,
  source     text NOT NULL,
  value      text, -- NULL while it waits
  tries      int NOT NULL DEFAULT 0,
  next_at    timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (language, hash)
);
CREATE INDEX auto_texts_waiting ON auto_texts (next_at) WHERE value IS NULL;
CREATE FUNCTION auto_text(source text, lang text) RETURNS text LANGUAGE sql STABLE AS $$ SELECT a.value FROM auto_texts a WHERE a.language = $2 AND a.hash = md5($1) $$;
-- For lists, such as what is included: each line by itself, in English where it is still waiting.
CREATE FUNCTION auto_text(source text[], lang text) RETURNS text[] LANGUAGE sql STABLE AS $$ SELECT array_agg(coalesce(auto_text(x, lang), x) ORDER BY n) FROM unnest(source) WITH ORDINALITY u(x, n) $$;
