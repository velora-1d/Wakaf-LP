CREATE TABLE IF NOT EXISTS checkout_sessions (
  token_hash varchar(64) NOT NULL PRIMARY KEY,
  request_hash varchar(64) NOT NULL,
  donation_id int DEFAULT NULL UNIQUE,
  snapshot json NOT NULL,
  attribution json NOT NULL,
  proof_key text DEFAULT NULL,
  proof_mime varchar(50) DEFAULT NULL,
  correction_reason varchar(500) DEFAULT NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
