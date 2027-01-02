-- A provider either works at any time, or only in the hours they gave. With their own hours and every day off, no work comes.
ALTER TABLE providers ADD COLUMN any_time boolean NOT NULL DEFAULT true;
UPDATE providers p SET any_time = false WHERE EXISTS (SELECT 1 FROM provider_availability a WHERE a.provider_id = p.id);

-- Every address may have a phone number. A name still needs one.
ALTER TABLE customer_addresses DROP CONSTRAINT customer_addresses_check;
ALTER TABLE customer_addresses ADD CONSTRAINT customer_addresses_contact_check CHECK (contact_name IS NULL OR contact_phone IS NOT NULL);
