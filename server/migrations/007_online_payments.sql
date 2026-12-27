-- One row per order opened at Cashfree. Money counts only once it is in `payments`, after Cashfree itself confirms it.
CREATE TABLE payment_orders (
  id         text PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings ON DELETE RESTRICT,
  amount     numeric(12,2) NOT NULL CHECK (amount > 0),
  session_id text NOT NULL,
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open','paid','closed')),
  payment_id uuid UNIQUE REFERENCES payments ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payment_orders_booking_idx ON payment_orders (booking_id);
