-- Apply before deploying code that reads these columns. No historical donations are sent.
ALTER TABLE donations ADD COLUMN IF NOT EXISTS meta_fbp varchar(255);
ALTER TABLE donations ADD COLUMN IF NOT EXISTS meta_fbc varchar(255);
ALTER TABLE donations ADD COLUMN IF NOT EXISTS meta_client_user_agent text;
ALTER TABLE donations ADD COLUMN IF NOT EXISTS meta_source_url text;
ALTER TABLE donations ADD COLUMN IF NOT EXISTS meta_purchase_sent_at timestamp;
