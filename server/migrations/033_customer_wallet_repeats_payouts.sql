-- Customers have a wallet too: money for inviting friends. It pays for bookings, or goes to their bank once they have had one booking done.
ALTER TABLE customers ADD COLUMN invite_code text UNIQUE, ADD COLUMN invited_by uuid REFERENCES customers ON DELETE SET NULL, ADD COLUMN invite_done_at timestamptz;
CREATE INDEX customers_invited_idx ON customers (invited_by) WHERE invited_by IS NOT NULL;
CREATE INDEX customers_invite_open_idx ON customers (id) WHERE invited_by IS NOT NULL AND invite_done_at IS NULL;
-- A number earns an invitation once, also if its account is deleted and made again. Only a scrambled form is kept.
CREATE TABLE invited_phones (hash text PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now());

CREATE TABLE customer_payment_details (
  customer_id       uuid PRIMARY KEY REFERENCES customers ON DELETE CASCADE,
  account_holder    text NOT NULL,
  bank_name         text NOT NULL,
  ifsc              text NOT NULL,
  account_encrypted text NOT NULL,
  account_last4     text NOT NULL,
  upi_encrypted     text,
  updated_at        timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE withdrawals ADD COLUMN customer_id uuid REFERENCES customers ON DELETE RESTRICT, DROP CONSTRAINT withdrawals_one_wallet,
  ADD CONSTRAINT withdrawals_one_wallet CHECK (num_nonnulls(provider_id, stall_id, customer_id) = 1),
  -- Sent by Cashfree, when that is switched on. `sending` may already be with the bank, so nobody else may send it.
  ADD COLUMN payout_id text UNIQUE, ADD COLUMN payout_state text CHECK (payout_state IN ('sending','failed')), ADD COLUMN payout_problem text NOT NULL DEFAULT '',
  ADD COLUMN payout_approved boolean NOT NULL DEFAULT false, ADD COLUMN payout_tries int NOT NULL DEFAULT 0, ADD COLUMN payout_checked_at timestamptz;
CREATE UNIQUE INDEX withdrawals_customer_open_uq ON withdrawals (customer_id) WHERE status = 'requested';

-- Every rupee in or out is one line that is never changed. The balance is their sum.
CREATE TABLE customer_wallet_entries (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id   uuid NOT NULL REFERENCES customers ON DELETE RESTRICT,
  kind          text NOT NULL CHECK (kind IN ('invite','used','returned','withdrawal','withdrawal_returned','adjustment')),
  amount        numeric(12,2) NOT NULL CHECK (amount <> 0),
  booking_id    uuid REFERENCES bookings ON DELETE RESTRICT,
  withdrawal_id uuid REFERENCES withdrawals ON DELETE RESTRICT,
  friend_id     uuid REFERENCES customers ON DELETE SET NULL,
  note          text NOT NULL DEFAULT '',
  created_by    uuid REFERENCES users ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customer_wallet_entries_idx ON customer_wallet_entries (customer_id, id DESC);
CREATE UNIQUE INDEX customer_wallet_friend_uq ON customer_wallet_entries (friend_id) WHERE kind = 'invite';
ALTER TABLE payments DROP CONSTRAINT payments_method_check, ADD CONSTRAINT payments_method_check CHECK (method IN ('cash','upi','card','bank_transfer','gateway','wallet'));

-- The same visit again and again, such as cleaning every Sunday. Each one is booked a few days before.
CREATE TABLE booking_repeats (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id  uuid NOT NULL REFERENCES customers ON DELETE CASCADE,
  service_id   uuid NOT NULL REFERENCES services ON DELETE CASCADE,
  every        text NOT NULL CHECK (every IN ('week','2weeks','month')),
  month_day    int NOT NULL,
  start_time   time NOT NULL,
  next_date    date NOT NULL,
  wanted       jsonb NOT NULL,
  status       text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','stopped')),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_repeats_next_idx ON booking_repeats (next_date) WHERE status = 'active';
CREATE INDEX booking_repeats_customer_idx ON booking_repeats (customer_id);
ALTER TABLE bookings ADD COLUMN repeat_id uuid REFERENCES booking_repeats ON DELETE SET NULL;
CREATE INDEX bookings_repeat_idx ON bookings (repeat_id) WHERE repeat_id IS NOT NULL;

-- How far people come: opened, looked at a service, began to book, booked. A random number stands for the phone or browser, never a name.
CREATE TABLE visit_steps (
  day        date NOT NULL DEFAULT current_date,
  visitor    text NOT NULL,
  step       text NOT NULL CHECK (step IN ('open','service','book','time','booked')),
  service_id uuid REFERENCES services ON DELETE CASCADE,
  source     text NOT NULL CHECK (source IN ('app','website'))
);
CREATE UNIQUE INDEX visit_steps_uq ON visit_steps (day, visitor, step, service_id) NULLS NOT DISTINCT;
