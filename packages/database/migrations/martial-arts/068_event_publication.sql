-- Portal publication never implies consent to public web publication.
ALTER TABLE platform.school_events
  ADD COLUMN website_visible boolean NOT NULL DEFAULT false,
  ADD COLUMN participation_notes text NOT NULL DEFAULT '' CHECK (length(participation_notes) <= 3000),
  ADD COLUMN photo_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(photo_ids) <= 24),
  ADD COLUMN video_ids uuid[] NOT NULL DEFAULT '{}' CHECK (cardinality(video_ids) <= 12);

CREATE INDEX school_events_website ON platform.school_events (organization_id, starts_at, id)
  WHERE website_visible AND state IN ('published','completed');
