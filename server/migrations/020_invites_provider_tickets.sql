-- People the office adds get an email with a link to choose their own password. The link itself is never stored.
CREATE TABLE invites (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_type   text NOT NULL CHECK (user_type IN ('customer','provider')),
  profile_id  uuid NOT NULL,
  email       text NOT NULL,
  created_by  uuid REFERENCES users ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at  timestamptz NOT NULL DEFAULT now() + interval '7 days',
  accepted_at timestamptz,
  sent_at     timestamptz,
  mail_due    boolean NOT NULL DEFAULT true,
  mail_tries  int NOT NULL DEFAULT 0,
  mail_next   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invites_profile_idx ON invites (profile_id, created_at DESC);
CREATE INDEX invites_due_idx ON invites (mail_next) WHERE mail_due;

-- Providers raise tickets too. The customer of the booking never sees those.
ALTER TABLE customer_issues ADD COLUMN raised_by text NOT NULL DEFAULT 'customer' CHECK (raised_by IN ('customer','provider'));
ALTER TABLE customer_issues ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE customer_issues DROP CONSTRAINT customer_issues_kind_check;
ALTER TABLE customer_issues ADD CONSTRAINT customer_issues_kind_check CHECK (kind IN ('provider','quality','payment','app','other','no_answer','low_price','behaviour','address'));
