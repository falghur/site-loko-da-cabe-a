ALTER TABLE platform.school_media
  ADD COLUMN album varchar(100) NOT NULL DEFAULT '',
  ADD COLUMN modality text NOT NULL DEFAULT '' CHECK (modality IN ('','shen-zhen-tao','krav-maga-bukan'));
ALTER TABLE platform.instructors ADD COLUMN teaching_title varchar(100) NOT NULL DEFAULT '';
ALTER TABLE platform.instructor_disciplines ADD COLUMN graduation varchar(200) NOT NULL DEFAULT '';
