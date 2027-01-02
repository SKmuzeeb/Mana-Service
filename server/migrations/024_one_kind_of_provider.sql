-- Someone who does service work never delivers, and the other way round: they are different people.
CREATE FUNCTION service_kind(service uuid) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT c.kind FROM services s JOIN service_categories c ON c.id = category_root(s.category_id) WHERE s.id = service AND s.deleted_at IS NULL
$$;
-- Whoever had both keeps their service work: deliveries had been given to everyone by a script, not chosen. What they lose is kept here, in case the office wants to look.
CREATE TABLE provider_services_before_split AS
  SELECT ps.*, now() AS removed_at FROM provider_services ps
  WHERE service_kind(ps.service_id) = 'goods' AND EXISTS (SELECT 1 FROM provider_services v WHERE v.provider_id = ps.provider_id AND service_kind(v.service_id) = 'visit');
DELETE FROM provider_services ps USING provider_services_before_split x WHERE x.provider_id = ps.provider_id AND x.service_id = ps.service_id;
