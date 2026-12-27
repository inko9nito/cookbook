-- Issue #153: saving a recipe from Safari's share sheet. An Apple Shortcut posts the page to a private address
-- (/api/share/<key>); the key can only add recipes. One per account; only its SHA-256 is kept, so the address can't be
-- read back from here. Making a new one replaces it, turning it off deletes the row.
CREATE TABLE share_keys (
  owner_id     text PRIMARY KEY,
  key_hash     text NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz
);
