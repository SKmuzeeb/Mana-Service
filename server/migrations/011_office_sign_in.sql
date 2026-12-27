-- The office can give a customer or provider a password. The email on such an account was typed by the office,
-- so Google may still open it, which is not safe for an email that the account holder typed.
ALTER TABLE users ADD COLUMN made_by_office boolean NOT NULL DEFAULT false;
