-- Customers sign up with an email address. Their phone number may come later, and must be there before they pay online.
-- It is a number to call, so two people in one home may give the same one. Which number signs in is kept in users, where it stays unique.
ALTER TABLE customers ALTER COLUMN phone DROP NOT NULL, DROP CONSTRAINT customers_phone_key;
CREATE INDEX customers_phone_idx ON customers (phone);
-- Someone the office added still has one profile per number.
CREATE UNIQUE INDEX customers_office_phone_uq ON customers (phone) WHERE user_id IS NULL;

-- People may now sign in with the email on their profile, where nobody else has it.
UPDATE users u SET email = c.email FROM customers c WHERE c.user_id = u.id AND u.email IS NULL AND u.google_sub IS NULL AND c.email IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM users x WHERE x.user_type = 'customer' AND lower(x.email) = lower(c.email))
  AND (SELECT count(*) FROM customers y WHERE lower(y.email) = lower(c.email)) = 1;
UPDATE users u SET email = p.email FROM providers p WHERE p.user_id = u.id AND u.email IS NULL AND u.google_sub IS NULL AND NOT u.made_by_office AND p.email IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM users x WHERE x.user_type = 'provider' AND lower(x.email) = lower(p.email))
  AND (SELECT count(*) FROM providers y WHERE lower(y.email) = lower(p.email)) = 1;
