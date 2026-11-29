ALTER TABLE platform.school_settings
  ADD COLUMN whatsapp_message text
  CHECK (whatsapp_message IS NULL OR char_length(btrim(whatsapp_message)) BETWEEN 1 AND 500);
