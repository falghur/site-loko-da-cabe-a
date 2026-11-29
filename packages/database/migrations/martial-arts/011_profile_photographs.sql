ALTER TABLE platform.disciplines ADD COLUMN photo_media_id uuid;
ALTER TABLE platform.disciplines ADD CONSTRAINT disciplines_photo_media_fk
 FOREIGN KEY (organization_id,photo_media_id) REFERENCES platform.school_media(organization_id,id) ON DELETE RESTRICT;
ALTER TABLE platform.instructors ADD COLUMN photo_media_id uuid;
ALTER TABLE platform.instructors ADD CONSTRAINT instructors_photo_media_fk
 FOREIGN KEY (organization_id,photo_media_id) REFERENCES platform.school_media(organization_id,id) ON DELETE RESTRICT;
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT UPDATE (photo_media_id) ON platform.disciplines TO %I',runtime_name);
 EXECUTE format('GRANT UPDATE (photo_media_id) ON platform.instructors TO %I',runtime_name);
END $$;
