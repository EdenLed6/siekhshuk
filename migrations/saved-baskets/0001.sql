CREATE TABLE basket_accounts (
  id TEXT PRIMARY KEY NOT NULL
) STRICT;

CREATE TABLE basket_sessions (
  key TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES basket_accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX basket_session_expiry ON basket_sessions(expires_at);
CREATE INDEX basket_session_owner ON basket_sessions(owner_id);

CREATE TABLE basket_login_flows (
  key TEXT PRIMARY KEY NOT NULL,
  nonce TEXT NOT NULL,
  verifier TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('he', 'en')),
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX basket_login_expiry ON basket_login_flows(expires_at);

CREATE TABLE saved_baskets (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL REFERENCES basket_accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  items_json TEXT NOT NULL CHECK (json_valid(items_json)),
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;
CREATE INDEX saved_baskets_owner_updated ON saved_baskets(owner_id, updated_at DESC, id);
