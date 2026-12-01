ALTER TABLE platform.video_media
  ADD COLUMN category text NOT NULL DEFAULT 'institutional',
  ADD COLUMN gallery_visible boolean NOT NULL DEFAULT true,
  ADD COLUMN homepage_visible boolean NOT NULL DEFAULT false,
  ADD COLUMN featured boolean NOT NULL DEFAULT false,
  ADD COLUMN display_order integer NOT NULL DEFAULT 0;

ALTER TABLE platform.video_media
  ADD CONSTRAINT video_media_category_check CHECK (category IN ('testimonials','krav_maga_bukan','shen_zhen_tao','events','institutional')),
  ADD CONSTRAINT video_media_display_order_check CHECK (display_order BETWEEN 0 AND 10000);

-- Preserve videos that were already shown by the GOAL 14B.1 homepage gallery.
UPDATE platform.video_media SET homepage_visible=true
WHERE state='ready' AND published AND publication_authorized;

CREATE INDEX video_media_gallery ON platform.video_media (organization_id,category,featured DESC,display_order,created_at DESC)
  WHERE state='ready' AND published AND publication_authorized AND gallery_visible;

