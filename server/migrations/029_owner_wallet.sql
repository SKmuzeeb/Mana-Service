-- The owner of a stall or restaurant takes money out of a wallet, as service providers do. The office still sends it by hand.
CREATE TABLE owner_payment_details (
  owner_id          uuid PRIMARY KEY REFERENCES owners ON DELETE CASCADE,
  account_holder    text NOT NULL,
  bank_name         text NOT NULL,
  ifsc              text NOT NULL,
  account_encrypted text NOT NULL,
  account_last4     text NOT NULL,
  upi_encrypted     text,
  updated_at        timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE withdrawals ALTER COLUMN provider_id DROP NOT NULL, ADD COLUMN stall_id uuid REFERENCES stalls ON DELETE RESTRICT,
  ADD CONSTRAINT withdrawals_one_wallet CHECK (num_nonnulls(provider_id, stall_id) = 1);
CREATE UNIQUE INDEX withdrawals_stall_open_uq ON withdrawals (stall_id) WHERE status = 'requested';
ALTER TABLE stall_payments ADD COLUMN withdrawal_id uuid REFERENCES withdrawals ON DELETE RESTRICT;

-- What a stall earned up to a moment. Money that customers got back counts at once, whenever it was.
CREATE FUNCTION stall_earned_until(stall uuid, until timestamptz) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT coalesce(round(sum(b.provider_earning * CASE WHEN b.total > 0 THEN least(1, greatest(0, p.net / b.total)) ELSE 1 END), 2), 0) FROM bookings b
    CROSS JOIN LATERAL (SELECT coalesce(sum(CASE WHEN kind <> 'payment' THEN -amount WHEN created_at < until THEN amount ELSE 0 END), 0) net FROM payments WHERE booking_id = b.id) p
    WHERE b.stall_id = stall AND b.status = 'completed' AND b.completed_at < until $$;
