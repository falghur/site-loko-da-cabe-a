-- Processing consumes source_key. A retained removal tombstone must therefore
-- allow the same absent source as a ready upload. No rows or associations change.
ALTER TABLE platform.video_media DROP CONSTRAINT video_media_check;
ALTER TABLE platform.video_media ADD CONSTRAINT video_media_check CHECK (
  (source_type='upload' AND external_url IS NULL AND
    (source_key IS NOT NULL OR state IN ('ready','removed'))) OR
  (source_type IN ('youtube','instagram') AND external_url IS NOT NULL AND source_key IS NULL)
);
