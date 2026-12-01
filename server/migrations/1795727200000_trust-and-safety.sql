-- Up Migration

-- US-08 (FR-ACC-08), US-42 (FR-TGI-04), US-48 (FR-TGI-09), US-49 (FR-TGI-10); decision D-133 (Maryam, 2026-11-30).

-- D-133: every administrator action on an account (suspend, remove, reinstate, warn), with the optional note the
-- owner is shown. Kept for history; the account's own status is users.status (SDD 4.2: Approved/Active → Suspended
-- or Removed).
CREATE TABLE account_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  admin_id UUID REFERENCES users (id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('Suspended', 'Removed', 'Reinstated', 'Warned')),
  note TEXT CHECK (note IS NULL OR (btrim(note) <> '' AND char_length(note) <= 300)),
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX account_actions_user ON account_actions (user_id, created_at DESC);

-- US-42 (FR-TGI-04, BR-08): a customer flagged for the administrator. One Open flag per customer at a time;
-- last_no_show_at is the newest no-show the flag covers, so only a newer no-show flags again.
CREATE TABLE account_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  no_shows INT NOT NULL CHECK (no_shows > 0),
  last_no_show_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'No action', 'Warned', 'Suspended')),
  note TEXT CHECK (note IS NULL OR (btrim(note) <> '' AND char_length(note) <= 300)),
  reviewed_by UUID REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE UNIQUE INDEX account_flags_one_open ON account_flags (user_id) WHERE status = 'Open';

-- US-48, US-49 (SDD 4.2 BadBagReport): one report per Completed reservation; D-133 adds the kind (Spoiled or Not as
-- described), the listing and the administrator's note.
CREATE TABLE bad_bag_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL UNIQUE REFERENCES reservations (id) ON DELETE CASCADE,
  consumer_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  listing_id UUID NOT NULL REFERENCES listings (id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('Spoiled', 'Not as described')),
  reason TEXT NOT NULL CHECK (btrim(reason) <> '' AND char_length(reason) <= 300),
  photo_key TEXT,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'No action', 'Warned', 'Suspended')),
  note TEXT CHECK (note IS NULL OR (btrim(note) <> '' AND char_length(note) <= 300)),
  reviewed_by UUID REFERENCES users (id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX bad_bag_reports_open ON bad_bag_reports (created_at) WHERE status = 'Open';

-- US-48 (D-133): how long after the handover a bag can be reported. A placeholder until the team decides.
INSERT INTO settings (key, value, description, source) VALUES
  ('FR-TGI-09', '{"report_hours": 24}', 'Hours after the handover during which a customer can report a bad bag',
   'Decision D-133; FR-TGI-09, E-TGI-04');

-- D-133: the notifications of these stories (the app writes the text in its language, D-121).
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('reservation_confirmed', 'reservation_released', 'waitlist_offer', 'window_open', 'rate_vendor',
                  'reservation_cancelled', 'account_warned', 'account_suspended', 'account_reinstated',
                  'account_flagged', 'bad_bag_report'));

-- Down Migration

DELETE FROM notifications WHERE kind IN ('reservation_cancelled', 'account_warned', 'account_suspended',
  'account_reinstated', 'account_flagged', 'bad_bag_report');
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('reservation_confirmed', 'reservation_released', 'waitlist_offer', 'window_open', 'rate_vendor'));
DELETE FROM settings WHERE key = 'FR-TGI-09';
DROP TABLE bad_bag_reports;
DROP TABLE account_flags;
DROP TABLE account_actions;
