CREATE TABLE IF NOT EXISTS checkout_payments (
  token_hash varchar(64) NOT NULL PRIMARY KEY,
  order_id varchar(80) NOT NULL UNIQUE,
  project_id varchar(100) NOT NULL,
  redirect_url text DEFAULT NULL,
  status varchar(30) NOT NULL DEFAULT 'pending',
  checked_at timestamp NULL DEFAULT NULL,
  created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
