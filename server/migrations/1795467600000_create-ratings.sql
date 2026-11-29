-- Up Migration

-- US-40 Ratings and reviews (FR-TGI-01, FR-TGI-02, SDD 4.2 Rating), decision D-129. A consumer rates the vendor (not
-- the product) 1 to 5 stars with an optional written review, once for each Completed reservation (unique
-- reservation_id). vendor_id is kept on the row so the vendor's average is worked out without joining listings. The
-- review is at most 300 characters (the D-29 description limit, checked by the shared rules); a blank review is NULL.
CREATE TABLE ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id UUID NOT NULL UNIQUE REFERENCES reservations (id) ON DELETE CASCADE,
  vendor_id UUID NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  stars SMALLINT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  review TEXT CHECK (review IS NULL OR (btrim(review) <> '' AND char_length(review) <= 300)),
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX ratings_vendor ON ratings (vendor_id, created_at DESC);

-- SDD 4.2 VendorProfile.average_rating, updated with each rating; rating_count beside it (D-129) for "★ 4.3 (12)".
ALTER TABLE vendor_profiles ADD COLUMN rating_count INT NOT NULL DEFAULT 0;

-- FR-TGI-01 "System asks the consumer to rate the vendor": a notification when the bag is handed over.
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('reservation_confirmed', 'reservation_released', 'waitlist_offer', 'window_open', 'rate_vendor'));

-- Down Migration

DELETE FROM notifications WHERE kind = 'rate_vendor';
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('reservation_confirmed', 'reservation_released', 'waitlist_offer', 'window_open'));
ALTER TABLE vendor_profiles DROP COLUMN rating_count;
DROP TABLE ratings;
