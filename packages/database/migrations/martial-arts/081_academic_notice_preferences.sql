ALTER TABLE platform.portal_announcement_settings
 ADD COLUMN schedule_changes_enabled boolean NOT NULL DEFAULT false,
 ADD COLUMN exam_invites_enabled boolean NOT NULL DEFAULT false;
