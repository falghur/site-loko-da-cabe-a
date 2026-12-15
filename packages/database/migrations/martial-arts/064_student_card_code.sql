-- Volatile default is evaluated independently for existing and new students.
-- Public lookup codes must not encode a person, a document or an internal ID.
ALTER TABLE platform.students
  ADD COLUMN card_code text NOT NULL
    DEFAULT upper(left(encode(sha256(uuid_send(gen_random_uuid())), 'hex'), 24)),
  ADD CONSTRAINT students_card_code_format CHECK (card_code ~ '^[0-9A-F]{24}$'),
  ADD CONSTRAINT students_card_code_unique UNIQUE (card_code);
