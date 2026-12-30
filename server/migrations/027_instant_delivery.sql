-- An order from a shop is brought right away, so nobody chooses a time for it. Its date and time say when it was placed.
-- Open orders from before this keep the time that was agreed.
ALTER TABLE bookings ADD COLUMN instant boolean NOT NULL DEFAULT false;
