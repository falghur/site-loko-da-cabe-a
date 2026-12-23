CREATE TABLE platform.curricula (
 organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 series uuid NOT NULL, version integer NOT NULL CHECK(version>0), revision integer NOT NULL DEFAULT 1,
 discipline_id uuid NOT NULL, level_id uuid NOT NULL,
 audience text NOT NULL CHECK(audience IN ('adult','child','all')),
 class_ids uuid[] NOT NULL, document jsonb NOT NULL CHECK(jsonb_typeof(document->'modules')='array'),
 state text NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','published','withdrawn','archived')),
 created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
 PRIMARY KEY(organization_id,id), UNIQUE(organization_id,series,version),
 FOREIGN KEY(organization_id,discipline_id,level_id) REFERENCES platform.progression_levels(organization_id,discipline_id,id)
);
CREATE UNIQUE INDEX curriculum_live ON platform.curricula(organization_id,series) WHERE state='published';
CREATE TABLE platform.curriculum_events (
 organization_id uuid NOT NULL, curriculum_id uuid NOT NULL, revision integer NOT NULL,
 actor_id uuid NOT NULL, state text NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,curriculum_id,revision),
 FOREIGN KEY(organization_id,curriculum_id) REFERENCES platform.curricula(organization_id,id)
);
CREATE FUNCTION platform.curriculum_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP='UPDATE' AND OLD.state<>'draft' AND
 (NEW.state='draft' OR (NEW.document,NEW.class_ids,NEW.audience,NEW.level_id,NEW.discipline_id)
 IS DISTINCT FROM (OLD.document,OLD.class_ids,OLD.audience,OLD.level_id,OLD.discipline_id))
 THEN RAISE EXCEPTION 'Published snapshot is immutable'; END IF;
 INSERT INTO platform.curriculum_events VALUES(NEW.organization_id,NEW.id,NEW.revision,NEW.updated_by,NEW.state,now());
 RETURN NEW;
END $$;
CREATE TRIGGER curriculum_history AFTER INSERT OR UPDATE ON platform.curricula FOR EACH ROW EXECUTE FUNCTION platform.curriculum_audit();
CREATE TABLE platform.curriculum_views (
 organization_id uuid NOT NULL, curriculum_id uuid NOT NULL, student_id uuid NOT NULL, item_id uuid NOT NULL,
 consulted_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(organization_id,curriculum_id,student_id,item_id),
 FOREIGN KEY(organization_id,curriculum_id) REFERENCES platform.curricula(organization_id,id),
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id)
);
DO $$ DECLARE role_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON platform.curricula TO %I',role_name);
 EXECUTE format('GRANT SELECT,INSERT ON platform.curriculum_views,platform.curriculum_events TO %I',role_name);
END $$;
