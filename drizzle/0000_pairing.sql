CREATE TABLE pairing_state (
  owner TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE pairing_rate_limit (
  route TEXT PRIMARY KEY NOT NULL,
  window INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
