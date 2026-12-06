ALTER TABLE platform.video_media
  ADD COLUMN visibility text NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public','training_library'));

CREATE TABLE platform.training_library_settings (
  organization_id uuid PRIMARY KEY,
  student_access_enabled boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL
);

CREATE TABLE platform.training_library_categories (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 80),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order BETWEEN 0 AND 10000),
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  PRIMARY KEY (organization_id,id),
  UNIQUE (organization_id,slug)
);

CREATE TABLE platform.training_materials (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
  content_markdown text NOT NULL DEFAULT '' CHECK (length(content_markdown) <= 20000),
  audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all','adult','child')),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','archived')),
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order BETWEEN 0 AND 10000),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL,
  updated_by uuid NOT NULL,
  published_at timestamptz,
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,category_id) REFERENCES platform.training_library_categories(organization_id,id) ON DELETE RESTRICT,
  CHECK ((state='published')=(published_at IS NOT NULL))
);
CREATE INDEX training_materials_visible
  ON platform.training_materials (organization_id,state,display_order,id);

-- Each row is one exact modality + current official graduation target.
-- A null class_id permits eligible active classes in that modality; otherwise
-- the student must have a current enrollment_class vínculo to that class.
CREATE TABLE platform.training_material_targets (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  material_id uuid NOT NULL,
  discipline_id uuid NOT NULL,
  graduation_id uuid NOT NULL,
  class_id uuid,
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,material_id) REFERENCES platform.training_materials(organization_id,id) ON DELETE CASCADE,
  FOREIGN KEY (organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,discipline_id,graduation_id) REFERENCES platform.progression_levels(organization_id,discipline_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,class_id) REFERENCES platform.classes(organization_id,id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX training_material_targets_unique
  ON platform.training_material_targets (organization_id,material_id,discipline_id,graduation_id,COALESCE(class_id,'00000000-0000-0000-0000-000000000000'::uuid));
CREATE INDEX training_material_targets_lookup
  ON platform.training_material_targets (organization_id,discipline_id,graduation_id,class_id,material_id);

CREATE TABLE platform.training_material_assets (
  organization_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  material_id uuid NOT NULL,
  asset_type text NOT NULL CHECK (asset_type IN ('image','pdf','video')),
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 160),
  original_name text NOT NULL CHECK (length(btrim(original_name)) BETWEEN 1 AND 160),
  storage_key text,
  thumbnail_key text,
  video_media_id uuid,
  mime_type text NOT NULL CHECK (mime_type IN ('image/webp','application/pdf','video/mp4')),
  byte_size bigint NOT NULL CHECK (byte_size > 0),
  display_order integer NOT NULL DEFAULT 0 CHECK (display_order BETWEEN 0 AND 10000),
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL,
  removed_at timestamptz,
  PRIMARY KEY (organization_id,id),
  FOREIGN KEY (organization_id,material_id) REFERENCES platform.training_materials(organization_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (organization_id,video_media_id) REFERENCES platform.video_media(organization_id,id) ON DELETE RESTRICT,
  CHECK (
    (asset_type='image' AND mime_type='image/webp' AND storage_key IS NOT NULL AND thumbnail_key IS NOT NULL AND video_media_id IS NULL)
    OR (asset_type='pdf' AND mime_type='application/pdf' AND storage_key IS NOT NULL AND thumbnail_key IS NULL AND video_media_id IS NULL)
    OR (asset_type='video' AND mime_type='video/mp4' AND storage_key IS NULL AND thumbnail_key IS NULL AND video_media_id IS NOT NULL)
  ),
  UNIQUE (organization_id,video_media_id)
);
CREATE INDEX training_material_assets_order
  ON platform.training_material_assets (organization_id,material_id,display_order,id) WHERE removed_at IS NULL;

DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON platform.training_library_settings,platform.training_library_categories,platform.training_materials,platform.training_material_targets,platform.training_material_assets TO %I',runtime_name);
END $$;
