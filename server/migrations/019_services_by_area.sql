-- The office can switch a service off (or on) in one area. The setting nearest to the customer's place wins;
-- without one, a service is offered where `all_locations` says so.
ALTER TABLE service_locations ADD COLUMN offered boolean NOT NULL DEFAULT true;
CREATE FUNCTION offered_at(service uuid, everywhere boolean, place_path uuid[]) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT sl.offered FROM service_locations sl WHERE sl.service_id = service AND sl.location_id = ANY(place_path) ORDER BY array_position(place_path, sl.location_id) DESC LIMIT 1), everywhere) $$;
