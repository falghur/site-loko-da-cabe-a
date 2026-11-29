ALTER TABLE platform.class_weekly_sessions
  ADD CONSTRAINT class_weekly_sessions_class_scope_id
    UNIQUE (organization_id, class_id, id);

ALTER TABLE platform.class_sessions
  ADD COLUMN source_weekly_session_id uuid,
  ADD COLUMN occurrence_date date,
  ADD COLUMN occurrence_weekday smallint,
  ADD COLUMN occurrence_starts_at time,
  ADD COLUMN occurrence_ends_at time,
  ADD CONSTRAINT class_session_weekly_source_fk
    FOREIGN KEY (organization_id, class_id, source_weekly_session_id)
    REFERENCES platform.class_weekly_sessions (organization_id, class_id, id)
    ON DELETE SET NULL (source_weekly_session_id),
  ADD CONSTRAINT class_session_occurrence_snapshot_check
    CHECK (
      (occurrence_date IS NULL AND occurrence_weekday IS NULL AND occurrence_starts_at IS NULL AND occurrence_ends_at IS NULL)
      OR
      (occurrence_date IS NOT NULL AND occurrence_weekday BETWEEN 0 AND 6
        AND occurrence_starts_at IS NOT NULL AND occurrence_ends_at IS NOT NULL
        AND occurrence_starts_at < occurrence_ends_at)
    );

CREATE UNIQUE INDEX class_session_occurrence_once
  ON platform.class_sessions (organization_id, source_weekly_session_id, occurrence_date)
  WHERE source_weekly_session_id IS NOT NULL AND occurrence_date IS NOT NULL;

CREATE INDEX class_session_occurrence_date
  ON platform.class_sessions (organization_id, occurrence_date, class_id)
  WHERE occurrence_date IS NOT NULL;
