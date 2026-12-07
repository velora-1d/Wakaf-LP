ALTER TABLE donations ADD COLUMN IF NOT EXISTS meta_fbp varchar(255);
ALTER TABLE donations ADD COLUMN IF NOT EXISTS meta_fbc varchar(255);
ALTER TABLE donations ADD COLUMN IF NOT EXISTS meta_user_agent text;
ALTER TABLE donations ADD COLUMN IF NOT EXISTS meta_source_url text;

CREATE TABLE IF NOT EXISTS meta_donation_events (
  id bigserial PRIMARY KEY,
  donation_id integer NOT NULL UNIQUE,
  event_id varchar(100) NOT NULL UNIQUE,
  event_time timestamptz NOT NULL,
  value bigint NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  claimed_at timestamptz,
  sent_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION queue_meta_donation_purchase()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status_pembayaran = 'lunas' THEN
      INSERT INTO meta_donation_events (donation_id, event_id, event_time, value)
      VALUES (NEW.id, 'gvf-donation-' || NEW.id, COALESCE(NEW.verified_at, now()), NEW.nominal_total)
      ON CONFLICT (donation_id) DO NOTHING;
    END IF;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.status_pembayaran = 'lunas' AND OLD.status_pembayaran IS DISTINCT FROM 'lunas' THEN
      INSERT INTO meta_donation_events (donation_id, event_id, event_time, value)
      VALUES (NEW.id, 'gvf-donation-' || NEW.id, COALESCE(NEW.verified_at, now()), NEW.nominal_total)
      ON CONFLICT (donation_id) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS donations_meta_purchase ON donations;
CREATE TRIGGER donations_meta_purchase
AFTER INSERT OR UPDATE OF status_pembayaran ON donations
FOR EACH ROW EXECUTE FUNCTION queue_meta_donation_purchase();
