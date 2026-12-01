-- Up Migration

-- D-135 (Maryam, 2026-12-01): a customer gives a full name when signing up (at most 80 characters, the D-29 name
-- length, checked in @nowaste/shared). Accounts made before this, and vendor, partner and admin accounts, have none.
ALTER TABLE users ADD COLUMN full_name TEXT;

-- Down Migration

ALTER TABLE users DROP COLUMN IF EXISTS full_name;
