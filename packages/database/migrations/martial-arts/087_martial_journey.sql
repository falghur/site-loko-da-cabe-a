-- Append-only. Official order, time requirements and the promotion ledger stay unchanged.
CREATE TABLE platform.journey_rules (
 organization_id uuid NOT NULL, discipline_id uuid NOT NULL, level_id uuid NOT NULL,
 revision integer NOT NULL CHECK(revision > 0), actor_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 classes integer CHECK(classes BETWEEN 1 AND 100000),
 frequency integer CHECK(frequency BETWEEN 1 AND 100),
 interruptions text CHECK(interruptions IN ('include','exclude')),
 proximity integer CHECK(proximity BETWEEN 1 AND 36500),
 curriculum boolean NOT NULL, routines boolean NOT NULL, final_review boolean NOT NULL,
 technical text NOT NULL CHECK(length(technical)<=2000),
 PRIMARY KEY(organization_id,level_id,revision),
 FOREIGN KEY(organization_id,discipline_id,level_id) REFERENCES platform.progression_levels(organization_id,discipline_id,id)
);

CREATE TABLE platform.journey_feedback (
 organization_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(),
 student_id uuid NOT NULL, discipline_id uuid NOT NULL, actor_id uuid NOT NULL,
 recorded_at timestamptz NOT NULL DEFAULT now(), recorded_on date NOT NULL,
 context jsonb NOT NULL, strengths text NOT NULL, development text NOT NULL, guidance text NOT NULL,
 shared boolean NOT NULL DEFAULT false,
 CHECK(length(strengths)<=2000 AND length(development)<=2000 AND length(guidance)<=2000
   AND length(btrim(strengths||development||guidance))>0),
 PRIMARY KEY(organization_id,id),
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id),
 FOREIGN KEY(organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id)
);
DO $$ DECLARE runtime_name text:=CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT,INSERT ON platform.journey_rules,platform.journey_feedback TO %I',runtime_name);
END $$;
