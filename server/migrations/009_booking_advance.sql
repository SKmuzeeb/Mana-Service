-- A small part of the price that the customer pays online to book. Zero means that nothing is asked.
ALTER TABLE services ADD COLUMN advance_amount numeric(10,2) NOT NULL DEFAULT 20 CHECK (advance_amount >= 0);
-- What this booking was asked for, and whether we are still waiting for it. No provider is called until it is paid.
ALTER TABLE bookings ADD COLUMN advance numeric(10,2) NOT NULL DEFAULT 0, ADD COLUMN advance_waiting boolean NOT NULL DEFAULT false;
CREATE INDEX bookings_advance_idx ON bookings (created_at) WHERE advance_waiting;
