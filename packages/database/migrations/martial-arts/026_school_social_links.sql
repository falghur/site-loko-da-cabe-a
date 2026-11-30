ALTER TABLE platform.school_settings
  ADD COLUMN social_links jsonb NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(social_links) = 'array');

UPDATE platform.school_settings
SET social_links = jsonb_build_array(jsonb_build_object('name', 'Rede social', 'url', social_url))
WHERE social_url IS NOT NULL;
