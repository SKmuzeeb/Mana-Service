-- One order can hold several things that are sold by quantity. `bookings.service_id` is the first of them.
CREATE TABLE booking_items (
  booking_id uuid NOT NULL REFERENCES bookings ON DELETE CASCADE,
  position   int NOT NULL,
  service_id uuid NOT NULL REFERENCES services,
  quantity   numeric(10,3) NOT NULL CHECK (quantity > 0),
  unit       text NOT NULL,
  price      numeric(12,2) NOT NULL, -- for the whole quantity, when it was ordered
  details    jsonb NOT NULL DEFAULT '[]', -- answers to the group's questions, as in bookings
  PRIMARY KEY (booking_id, position),
  UNIQUE (booking_id, service_id)
);
CREATE INDEX booking_items_service ON booking_items (service_id);
ALTER TABLE bookings ADD COLUMN more int NOT NULL DEFAULT 0 CHECK (more >= 0); -- how many items besides the first
INSERT INTO booking_items (booking_id, position, service_id, quantity, unit, price, details)
  SELECT id, 1, service_id, quantity, unit, coalesce(price, 0), details FROM bookings WHERE quantity IS NOT NULL AND unit IS NOT NULL;

CREATE FUNCTION booking_services(booking uuid) RETURNS uuid[] LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT array_agg(service_id ORDER BY position) FROM booking_items WHERE booking_id = booking), (SELECT ARRAY[service_id] FROM bookings WHERE id = booking)) $$;
-- Every service of every booking, with its share of the money.
CREATE VIEW booking_lines AS
  SELECT id booking_id, service_id, 1::numeric share FROM bookings WHERE more = 0
  UNION ALL SELECT i.booking_id, i.service_id, CASE WHEN sum(i.price) OVER w > 0 THEN i.price / sum(i.price) OVER w ELSE 1.0 / count(*) OVER w END FROM booking_items i JOIN bookings b ON b.id = i.booking_id AND b.more > 0 WINDOW w AS (PARTITION BY i.booking_id);
