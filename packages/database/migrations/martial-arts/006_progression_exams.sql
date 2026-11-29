CREATE TABLE platform.progression_levels (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),discipline_id uuid NOT NULL,
 name text NOT NULL CHECK(length(btrim(name)) BETWEEN 1 AND 120),display_order integer NOT NULL CHECK(display_order>=0),
 color text CHECK(color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$'),minimum_months integer CHECK(minimum_months BETWEEN 0 AND 1200),
 minimum_attendance integer CHECK(minimum_attendance BETWEEN 0 AND 100000),criteria text CHECK(length(criteria)<=4000),
 active boolean NOT NULL DEFAULT true,revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(organization_id,id),UNIQUE(organization_id,discipline_id,id),UNIQUE(organization_id,discipline_id,display_order),
 FOREIGN KEY(organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT
);
CREATE TABLE platform.progression_events (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),student_id uuid NOT NULL,discipline_id uuid NOT NULL,
 previous_level_id uuid,new_level_id uuid NOT NULL,promotion_date date NOT NULL,instructor_id uuid,exam_result text CHECK(length(exam_result)<=500),
 notes text CHECK(length(notes)<=4000),actor_id uuid NOT NULL,event_type text NOT NULL CHECK(event_type IN ('initial','promotion','correction')),
 created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(organization_id,id),
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,discipline_id,previous_level_id) REFERENCES platform.progression_levels(organization_id,discipline_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,discipline_id,new_level_id) REFERENCES platform.progression_levels(organization_id,discipline_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,instructor_id) REFERENCES platform.instructors(organization_id,id) ON DELETE RESTRICT
);
CREATE INDEX progression_student_history ON platform.progression_events(organization_id,student_id,discipline_id,created_at DESC,id DESC);
CREATE TABLE platform.progression_current (
 organization_id uuid NOT NULL,student_id uuid NOT NULL,discipline_id uuid NOT NULL,level_id uuid NOT NULL,event_id uuid NOT NULL,
 revision integer NOT NULL DEFAULT 1 CHECK(revision>0),PRIMARY KEY(organization_id,student_id,discipline_id),
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,discipline_id,level_id) REFERENCES platform.progression_levels(organization_id,discipline_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,event_id) REFERENCES platform.progression_events(organization_id,id) ON DELETE RESTRICT
);
CREATE TABLE platform.graduation_exams (
 organization_id uuid NOT NULL,id uuid NOT NULL DEFAULT gen_random_uuid(),discipline_id uuid NOT NULL,exam_date date NOT NULL,
 location text CHECK(length(location)<=300),notes text CHECK(length(notes)<=4000),revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(organization_id,id),UNIQUE(organization_id,discipline_id,id),
 FOREIGN KEY(organization_id,discipline_id) REFERENCES platform.disciplines(organization_id,id) ON DELETE RESTRICT
);
CREATE TABLE platform.exam_participants (
 organization_id uuid NOT NULL,exam_id uuid NOT NULL,student_id uuid NOT NULL,result text NOT NULL DEFAULT 'pending' CHECK(result IN ('pending','approved','not_approved','absent')),
 observations text CHECK(length(observations)<=4000),revision integer NOT NULL DEFAULT 1 CHECK(revision>0),
 PRIMARY KEY(organization_id,exam_id,student_id),FOREIGN KEY(organization_id,exam_id) REFERENCES platform.graduation_exams(organization_id,id) ON DELETE RESTRICT,
 FOREIGN KEY(organization_id,student_id) REFERENCES platform.students(organization_id,id) ON DELETE RESTRICT
);
DO $$
DECLARE runtime_name text := CASE current_database() WHEN 'martial_arts_test' THEN 'platform_martial_arts_runtime_test' ELSE 'platform_martial_arts_runtime' END;
BEGIN
 EXECUTE format('GRANT SELECT, INSERT, UPDATE ON platform.progression_levels,platform.progression_current,platform.graduation_exams,platform.exam_participants TO %I',runtime_name);
 EXECUTE format('GRANT SELECT, INSERT ON platform.progression_events TO %I',runtime_name);
END $$;
