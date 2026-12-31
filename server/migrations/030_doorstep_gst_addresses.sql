-- What a visit costs on top of the work: coming to the door, and GST. The office sets both. Each booking keeps what was true when it was made.
ALTER TABLE bookings ADD COLUMN doorstep_fee numeric(10,2) NOT NULL DEFAULT 0 CHECK (doorstep_fee >= 0),
  ADD COLUMN doorstep_to_provider boolean NOT NULL DEFAULT true, -- otherwise Homiwell keeps it
  ADD COLUMN gst_percent numeric(5,2) NOT NULL DEFAULT 0 CHECK (gst_percent BETWEEN 0 AND 100);
ALTER TABLE bookings ADD COLUMN gst numeric(12,2) GENERATED ALWAYS AS (CASE WHEN price IS NULL THEN 0 ELSE round((greatest(price - discount, 0) + doorstep_fee) * gst_percent / 100, 2) END) STORED;

-- The two sums are worked out by the database, so they are made again with the new parts. Every old booking keeps its numbers.
ALTER TABLE bookings DROP COLUMN total, DROP COLUMN provider_earning;
ALTER TABLE bookings ADD COLUMN total numeric(12,2) GENERATED ALWAYS AS (CASE WHEN price IS NULL THEN greatest(price - discount, 0)
    ELSE greatest(price - discount, 0) + doorstep_fee + round((greatest(price - discount, 0) + doorstep_fee) * gst_percent / 100, 2) END) STORED,
  ADD COLUMN provider_earning numeric(12,2) GENERATED ALWAYS AS (CASE WHEN commission_type IS NULL OR price IS NULL THEN NULL
    ELSE greatest(greatest(price - discount, 0) - CASE commission_type WHEN 'percent' THEN round(greatest(price - discount, 0) * commission_value / 100, 2) ELSE commission_value END, 0)
      + CASE WHEN doorstep_to_provider THEN doorstep_fee ELSE 0 END END) STORED;
