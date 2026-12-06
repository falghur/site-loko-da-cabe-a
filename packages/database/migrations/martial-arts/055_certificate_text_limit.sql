ALTER TABLE platform.school_certificate_templates
  DROP CONSTRAINT school_certificate_templates_body_text_check;
ALTER TABLE platform.school_certificate_templates
  ADD CONSTRAINT school_certificate_templates_body_text_check
  CHECK (length(btrim(body_text)) BETWEEN 1 AND 500);
