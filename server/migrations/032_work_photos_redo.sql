-- Photos of the work, before and after. The customer, the provider of the job and the office see them.
CREATE TABLE booking_photos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings ON DELETE CASCADE,
  stage      text NOT NULL CHECK (stage IN ('before','after')),
  url        text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_photos_booking_idx ON booking_photos (booking_id, created_at);
-- The customer asked us to do the work again for free. Once for each booking.
ALTER TABLE customer_issues ADD COLUMN redo boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX issues_redo_idx ON customer_issues (booking_id) WHERE redo;
