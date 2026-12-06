-- Section images reuse organization-owned, already processed gallery media.
ALTER TABLE platform.school_settings
  ADD COLUMN homepage_hero_media_id uuid,
  ADD COLUMN about_school_media_id uuid,
  ADD COLUMN trial_class_media_id uuid,
  ADD CONSTRAINT school_settings_homepage_hero_media_fk
    FOREIGN KEY (organization_id, homepage_hero_media_id)
    REFERENCES platform.school_media(organization_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT school_settings_about_school_media_fk
    FOREIGN KEY (organization_id, about_school_media_id)
    REFERENCES platform.school_media(organization_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT school_settings_trial_class_media_fk
    FOREIGN KEY (organization_id, trial_class_media_id)
    REFERENCES platform.school_media(organization_id, id) ON DELETE RESTRICT;
