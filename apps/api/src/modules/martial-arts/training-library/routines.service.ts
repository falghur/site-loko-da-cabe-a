import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { sql } from "@platform/database";
import { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";
import { TrainingLibrary, trainingTargetsInput } from "./service.js";

const exerciseInput = z.object({
  name: z.string().trim().min(1).max(160), instructions: z.string().trim().min(1).max(4000),
  sets: z.number().int().min(1).max(100).nullable(), repetitions: z.number().int().min(1).max(10000).nullable(),
  durationSeconds: z.number().int().min(1).max(86400).nullable(), restSeconds: z.number().int().min(0).max(86400).nullable(),
  referencedMaterialId: z.string().uuid().nullable(),
  supervision: z.enum(["independent", "guardian", "instructor", "theoretical"]),
});
const routineInput = z.object({
  title: z.string().trim().min(1).max(160), description: z.string().trim().max(2000).default(""),
  audience: z.enum(["all", "adult", "child"]), estimatedMinutes: z.number().int().min(1).max(1440).nullable(),
  weeklyFrequency: z.number().int().min(1).max(14).nullable(), displayOrder: z.number().int().min(0).max(10000),
  targets: trainingTargetsInput, exercises: z.array(exerciseInput).min(1).max(100), revision: z.number().int().nonnegative(),
});
const targetInput = z.object({ disciplineId: z.string().uuid(), graduationId: z.string().uuid(), classId: z.string().uuid().nullable() });
const idInput = z.string().uuid();
type Target = z.infer<typeof targetInput>;
type Exercise = z.infer<typeof exerciseInput>;
type RoutineInput = z.infer<typeof routineInput>;
type Routine = {
  id: string; title: string; description: string; audience: "all" | "adult" | "child"; estimatedMinutes: number | null;
  weeklyFrequency: number | null; state: "draft" | "published" | "archived"; displayOrder: number; revision: number;
  publishedAt: Date | null; targets: Array<Target & { disciplineName: string; graduationName: string; className: string | null }>;
  exercises: Array<Exercise & { id: string; displayOrder: number; materialTitle: string | null }>;
};
type SessionSnapshot = { id: string; name: string; instructions: string; sets: number | null; repetitions: number | null;
  durationSeconds: number | null; restSeconds: number | null; referencedMaterialId: string | null; supervision: Exercise["supervision"] };

@Injectable()
export class TrainingRoutines {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(TrainingLibrary) private readonly library: TrainingLibrary) {}
  private get db() { return this.database.connections.martialArts.db; }

  private async routineRows(org: string, filter: { state?: string; id?: string } = {}) {
    const { rows } = await this.db.execute<Routine>(sql`SELECT r.id,r.title,r.description,r.audience,
      r.estimated_minutes AS "estimatedMinutes",r.weekly_frequency AS "weeklyFrequency",r.state,
      r.display_order AS "displayOrder",r.revision,r.published_at AS "publishedAt",
      COALESCE((SELECT jsonb_agg(jsonb_build_object('disciplineId',t.discipline_id,'disciplineName',d.name,
        'graduationId',t.graduation_id,'graduationName',level.name,'classId',t.class_id,'className',c.name)
        ORDER BY d.name,level.display_order,c.name) FROM platform.training_routine_targets t
        JOIN platform.disciplines d ON d.organization_id=t.organization_id AND d.id=t.discipline_id
        JOIN platform.progression_levels level ON level.organization_id=t.organization_id AND level.discipline_id=t.discipline_id AND level.id=t.graduation_id
        LEFT JOIN platform.classes c ON c.organization_id=t.organization_id AND c.id=t.class_id
        WHERE t.organization_id=r.organization_id AND t.routine_id=r.id),'[]'::jsonb) AS targets,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',x.id,'displayOrder',x.display_order,'name',x.name,'instructions',x.instructions,
        'sets',x.sets,'repetitions',x.repetitions,'durationSeconds',x.duration_seconds,'restSeconds',x.rest_seconds,
        'referencedMaterialId',x.referenced_material_id,'materialTitle',m.title,'supervision',x.supervision)
        ORDER BY x.display_order,x.id) FROM platform.training_routine_exercises x
        LEFT JOIN platform.training_materials m ON m.organization_id=x.organization_id AND m.id=x.referenced_material_id
        WHERE x.organization_id=r.organization_id AND x.routine_id=r.id),'[]'::jsonb) AS exercises
      FROM platform.training_routines r WHERE r.organization_id=${org}
        AND (${filter.state ?? null}::text IS NULL OR r.state=${filter.state ?? null})
        AND (${filter.id ?? null}::uuid IS NULL OR r.id=${filter.id ?? null}::uuid)
      ORDER BY r.display_order,r.title,r.id LIMIT 500`);
    return rows;
  }

  async listAdmin(org: string, state?: string) { return { items: await this.routineRows(org, { state }) }; }

  async targetsForAccess(org:string,id:string){
    const {rows}=await this.db.execute<Target>(sql`SELECT discipline_id AS "disciplineId",graduation_id AS "graduationId",class_id AS "classId"
      FROM platform.training_routine_targets WHERE organization_id=${org} AND routine_id=${id}`);
    return rows;
  }
  async options(org: string) {
    const [library, materials] = await Promise.all([
      this.library.options(org),
      this.db.execute(sql`SELECT m.id,m.title,m.audience,m.state,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('disciplineId',t.discipline_id,'graduationId',t.graduation_id,'classId',t.class_id))
          FROM platform.training_material_targets t WHERE t.organization_id=m.organization_id AND t.material_id=m.id),'[]'::jsonb) AS targets
        FROM platform.training_materials m WHERE m.organization_id=${org} AND m.state='published' ORDER BY m.title,m.id LIMIT 500`),
    ]);
    return { disciplines: library.disciplines, graduations: library.graduations, classes: library.classes, materials: materials.rows };
  }

  private async validateReferences(org: string, audience: RoutineInput["audience"], targets: Target[], exercises: Exercise[]) {
    await this.library.validateTargets(org, targets);
    for (const materialId of new Set(exercises.map((exercise) => exercise.referencedMaterialId).filter((id): id is string => Boolean(id)))) {
      const { rows: [material] } = await this.db.execute<{ audience: RoutineInput["audience"]; targets: Target[] }>(sql`SELECT m.audience,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('disciplineId',t.discipline_id,'graduationId',t.graduation_id,'classId',t.class_id))
          FROM platform.training_material_targets t WHERE t.organization_id=m.organization_id AND t.material_id=m.id),'[]'::jsonb) AS targets
        FROM platform.training_materials m WHERE m.organization_id=${org} AND m.id=${materialId} AND m.state='published'`);
      if (!material) throw new BadRequestException("Cada material de referência precisa estar publicado nesta escola.");
      const ageCompatible = audience === "all" ? material.audience === "all"
        : material.audience === "all" || material.audience === audience;
      const targetsCompatible = targets.every((target) => material.targets.some((candidate) =>
        candidate.disciplineId === target.disciplineId && candidate.graduationId === target.graduationId &&
        (candidate.classId === null || candidate.classId === target.classId)));
      if (!ageCompatible || !targetsCompatible) throw new BadRequestException("A audiência e os alvos do material de referência precisam cobrir os da rotina.");
    }
  }

  async save(org: string, actor: string, routineId: string | null, raw: unknown) {
    const input = routineInput.parse(raw);
    await this.validateReferences(org, input.audience, input.targets, input.exercises);
    return this.db.transaction(async (tx) => {
      let id: string;
      if (routineId) {
        const { rows: [saved] } = await tx.execute(sql`UPDATE platform.training_routines SET title=${input.title},description=${input.description},
          audience=${input.audience},estimated_minutes=${input.estimatedMinutes},weekly_frequency=${input.weeklyFrequency},
          display_order=${input.displayOrder},revision=revision+1,updated_at=now(),updated_by=${actor}
          WHERE organization_id=${org} AND id=${routineId} AND revision=${input.revision} AND state='draft' RETURNING id`);
        if (!saved) throw new ConflictException("A rotina precisa estar em rascunho e sem alterações concorrentes.");
        id = String(saved.id);
        await tx.execute(sql`DELETE FROM platform.training_routine_targets WHERE organization_id=${org} AND routine_id=${id}`);
        await tx.execute(sql`DELETE FROM platform.training_routine_exercises WHERE organization_id=${org} AND routine_id=${id}`);
      } else {
        if (input.revision !== 0) throw new ConflictException("Revisão inicial inválida.");
        const { rows: [saved] } = await tx.execute(sql`INSERT INTO platform.training_routines
          (organization_id,title,description,audience,estimated_minutes,weekly_frequency,display_order,created_by,updated_by)
          VALUES (${org},${input.title},${input.description},${input.audience},${input.estimatedMinutes},${input.weeklyFrequency},${input.displayOrder},${actor},${actor}) RETURNING id`);
        id = String(saved.id);
      }
      for (const target of input.targets) await tx.execute(sql`INSERT INTO platform.training_routine_targets
        (organization_id,routine_id,discipline_id,graduation_id,class_id) VALUES (${org},${id},${target.disciplineId},${target.graduationId},${target.classId})`);
      for (const [displayOrder, exercise] of input.exercises.entries()) await tx.execute(sql`INSERT INTO platform.training_routine_exercises
        (organization_id,routine_id,display_order,name,instructions,sets,repetitions,duration_seconds,rest_seconds,referenced_material_id,supervision)
        VALUES (${org},${id},${displayOrder},${exercise.name},${exercise.instructions},${exercise.sets},${exercise.repetitions},
          ${exercise.durationSeconds},${exercise.restSeconds},${exercise.referencedMaterialId},${exercise.supervision})`);
      return { id, revision: input.revision + 1 };
    });
  }

  async preview(org: string, raw: unknown) {
    const input = z.object({ audience: z.enum(["all", "adult", "child"]), targets: trainingTargetsInput }).parse(raw);
    return this.library.previewAudience(org, input.audience, input.targets);
  }

  async previewStudents(org: string, id: string) {
    const [routine] = await this.routineRows(org, { id });
    if (!routine) throw new NotFoundException("Rotina não encontrada.");
    await this.validateReferences(org, routine.audience, routine.targets, routine.exercises);
    return this.preview(org, { audience: routine.audience, targets: routine.targets });
  }

  async duplicate(org: string, actor: string, id: string) {
    const [routine] = await this.routineRows(org, { id });
    if (!routine) throw new NotFoundException("Rotina não encontrada.");
    const input = {
      title: `${routine.title} (cópia)`.slice(0, 160), description: routine.description, audience: routine.audience,
      estimatedMinutes: routine.estimatedMinutes, weeklyFrequency: routine.weeklyFrequency, displayOrder: routine.displayOrder,
      revision: 0, targets: routine.targets.map(({ disciplineId, graduationId, classId }) => ({ disciplineId, graduationId, classId })),
      exercises: routine.exercises.map(({ name, instructions, sets, repetitions, durationSeconds, restSeconds, referencedMaterialId, supervision }) =>
        ({ name, instructions, sets, repetitions, durationSeconds, restSeconds, referencedMaterialId, supervision })),
    };
    return this.save(org, actor, null, input);
  }

  async changeState(org: string, actor: string, id: string, revision: number, action: "publish" | "unpublish" | "archive") {
    const [routine] = await this.routineRows(org, { id });
    if (!routine) throw new NotFoundException("Rotina não encontrada.");
    if (action === "publish") await this.validateReferences(org, routine.audience, routine.targets, routine.exercises);
    const state = action === "publish" ? "published" : action === "unpublish" ? "draft" : "archived";
    const { rows: [row] } = await this.db.execute(sql`UPDATE platform.training_routines SET state=${state},
      published_at=CASE WHEN ${action === "publish"} THEN now() ELSE NULL END,revision=revision+1,updated_at=now(),updated_by=${actor}
      WHERE organization_id=${org} AND id=${id} AND revision=${revision}
        AND ((${action === "publish"} AND state='draft') OR (${action === "unpublish"} AND state='published') OR (${action === "archive"} AND state IN ('draft','published')))
      RETURNING id,state,revision`);
    if (!row) throw new ConflictException("A rotina mudou de estado ou revisão. Atualize a página.");
    return row;
  }

  async reorder(org: string, actor: string, ids: string[]) {
    if (!ids.length || ids.length > 500 || new Set(ids).size !== ids.length) throw new BadRequestException("Ordem de rotinas inválida.");
    const { rows } = await this.db.execute(sql`SELECT id FROM platform.training_routines WHERE organization_id=${org}
      AND id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}) AND state<>'archived'`);
    if (rows.length !== ids.length) throw new ConflictException("A lista de rotinas mudou. Atualize antes de reordenar.");
    await this.db.transaction(async (tx) => { for (const [index, id] of ids.entries()) await tx.execute(sql`UPDATE platform.training_routines
      SET display_order=${index},revision=revision+1,updated_at=now(),updated_by=${actor} WHERE organization_id=${org} AND id=${id} AND state<>'archived'`); });
    return { ordered: ids.length };
  }

  async portalData(org: string, student: string, academicAccess: boolean, canRecord: boolean) {
    if (!academicAccess) throw new NotFoundException("Rotinas não encontradas.");
    const settings = await this.library.settings(org);
    if (!settings.effectiveStudentAccess) return { available: false, canRecord, routines: [], sessions: [], counts: [] };
    const routines = await this.routineRows(org, { state: "published" });
    const output: Array<Record<string, unknown>> = [];
    for (const routine of routines) {
      const targets = (await this.library.eligibleTuitionTargets(org, student, routine.audience, routine.targets))
        .map((target) => {
          const details = routine.targets.find((candidate) => candidate.disciplineId === target.disciplineId &&
            candidate.graduationId === target.graduationId && candidate.classId === target.classId);
          return details ? { ...target, disciplineName: details.disciplineName, graduationName: details.graduationName,
            className: details.className } : null;
        }).filter((target): target is NonNullable<typeof target> => target !== null);
      if (!targets.length) continue;
      const exercises: Array<Record<string, unknown>> = [];
      let referencesAllowed = true;
      for (const exercise of routine.exercises) {
        const reference = exercise.referencedMaterialId ? await this.tryStudentMaterial(org, student, exercise.referencedMaterialId, academicAccess) : null;
        if (exercise.referencedMaterialId && !reference) { referencesAllowed = false; break; }
        exercises.push({ ...exercise, material: reference });
      }
      if (referencesAllowed) output.push({ ...routine, targets, exercises });
    }
    const { rows: sessions } = await this.db.execute<{ id: string; routineId: string; disciplineId: string; routineRevision: number;
      routineSnapshot: { title: string; description: string; estimatedMinutes: number | null; weeklyFrequency: number | null; exercises: SessionSnapshot[] };
      startedAt: Date; completedAt: Date | null; exerciseRows: Array<{ exerciseId: string; displayOrder: number; exerciseSnapshot: SessionSnapshot; completedAt: Date | null }> }>(sql`
      SELECT s.id,s.routine_id AS "routineId",s.discipline_id AS "disciplineId",s.routine_revision AS "routineRevision",
        s.routine_snapshot AS "routineSnapshot",s.started_at AS "startedAt",s.completed_at AS "completedAt",
        COALESCE((SELECT jsonb_agg(jsonb_build_object('exerciseId',x.exercise_id,'displayOrder',x.display_order,
          'exerciseSnapshot',x.exercise_snapshot,'completedAt',x.completed_at) ORDER BY x.display_order,x.exercise_id)
          FROM platform.training_session_exercises x WHERE x.organization_id=s.organization_id AND x.session_id=s.id),'[]'::jsonb) AS "exerciseRows"
      FROM platform.training_sessions s JOIN platform.students st ON st.organization_id=s.organization_id AND st.id=s.student_id AND st.status='active'
      JOIN platform.school_settings setting ON setting.organization_id=s.organization_id
      JOIN platform.enrollments e ON e.organization_id=s.organization_id AND e.student_id=s.student_id
        AND e.discipline_id=s.discipline_id AND e.status='active'
      WHERE s.organization_id=${org} AND s.student_id=${student}
        AND e.start_date<=(now() AT TIME ZONE setting.timezone)::date AND (e.end_date IS NULL OR e.end_date>=(now() AT TIME ZONE setting.timezone)::date)
      ORDER BY s.started_at DESC,s.id DESC LIMIT 50`);
    const safeSessions = [];
    for (const session of sessions) {
      if(!output.some(r=>r.id===session.routineId && (r.targets as Target[]).some(t=>t.disciplineId===session.disciplineId)))continue;
      const rows = [];
      for (const row of session.exerciseRows) {
        const materialId = row.exerciseSnapshot.referencedMaterialId;
        const material = materialId ? await this.tryStudentMaterial(org, student, materialId, academicAccess) : null;
        rows.push({ ...row, material });
      }
      safeSessions.push({ ...session, exerciseRows: rows });
    }
    const { rows: counts } = await this.db.execute(sql`SELECT s.discipline_id AS "disciplineId",
      count(*) FILTER (WHERE s.completed_at IS NOT NULL)::int AS "completedCount"
      FROM platform.training_sessions s JOIN platform.students st ON st.organization_id=s.organization_id AND st.id=s.student_id AND st.status='active'
      JOIN platform.school_settings setting ON setting.organization_id=s.organization_id
      JOIN platform.enrollments e ON e.organization_id=s.organization_id AND e.student_id=s.student_id AND e.discipline_id=s.discipline_id AND e.status='active'
      WHERE s.organization_id=${org} AND s.student_id=${student}
        AND e.start_date<=(now() AT TIME ZONE setting.timezone)::date AND (e.end_date IS NULL OR e.end_date>=(now() AT TIME ZONE setting.timezone)::date)
      GROUP BY s.discipline_id`);
    return { available: true, canRecord, routines: output, sessions: safeSessions, counts };
  }

  private async tryStudentMaterial(org: string, student: string, materialId: string, academicAccess: boolean) {
    try { return await this.library.readForStudent(org, "", student, academicAccess, materialId); }
    catch (error) { if (error instanceof NotFoundException) return null; throw error; }
  }

  async start(org: string, student: string, routineId: string, disciplineId: string) {
    if (!(await this.library.settings(org)).effectiveStudentAccess) throw new NotFoundException("Rotina não disponível.");
    const [routine] = await this.routineRows(org, { id: routineId, state: "published" });
    if (!routine) throw new NotFoundException("Rotina não encontrada.");
    const eligibleTargets = await this.library.eligibleTuitionTargets(org, student, routine.audience, routine.targets);
    const target = eligibleTargets.find((item) => item.disciplineId === disciplineId);
    if (!target) throw new NotFoundException("Rotina não disponível para a modalidade e graduação atuais.");
    for (const exercise of routine.exercises) if (exercise.referencedMaterialId &&
      !await this.tryStudentMaterial(org, student, exercise.referencedMaterialId, true)) {
      throw new NotFoundException("Material de referência não disponível.");
    }
    const snapshot = { title: routine.title, description: routine.description, estimatedMinutes: routine.estimatedMinutes,
      weeklyFrequency: routine.weeklyFrequency, exercises: routine.exercises.map((exercise) => ({ id: exercise.id,
        displayOrder: exercise.displayOrder, name: exercise.name, instructions: exercise.instructions, sets: exercise.sets,
        repetitions: exercise.repetitions, durationSeconds: exercise.durationSeconds, restSeconds: exercise.restSeconds,
        referencedMaterialId: exercise.referencedMaterialId, supervision: exercise.supervision })) };
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org + student + routineId + disciplineId},4817))`);
      const { rows: [current] } = await tx.execute(sql`SELECT revision FROM platform.training_routines
        WHERE organization_id=${org} AND id=${routineId} AND state='published' FOR SHARE`);
      if (!current || Number(current.revision) !== Number(routine.revision)) throw new ConflictException("A rotina mudou. Atualize a biblioteca antes de iniciar.");
      const { rows: [active] } = await tx.execute(sql`SELECT id FROM platform.training_sessions WHERE organization_id=${org}
        AND student_id=${student} AND routine_id=${routineId} AND discipline_id=${disciplineId} AND completed_at IS NULL FOR UPDATE`);
      if (active) return { id: String(active.id), resumed: true };
      const { rows: [session] } = await tx.execute(sql`INSERT INTO platform.training_sessions
        (organization_id,routine_id,student_id,discipline_id,routine_revision,routine_snapshot)
        VALUES (${org},${routineId},${student},${disciplineId},${routine.revision},${JSON.stringify(snapshot)}::jsonb) RETURNING id`);
      for (const exercise of snapshot.exercises) await tx.execute(sql`INSERT INTO platform.training_session_exercises
        (organization_id,session_id,exercise_id,display_order,exercise_snapshot)
        VALUES (${org},${session.id},${exercise.id},${exercise.displayOrder},${JSON.stringify(exercise)}::jsonb)`);
      return { id: String(session.id), resumed: false };
    });
  }

  private async authorizedActiveSession(org: string, student: string, sessionId: string, disciplineId?: string) {
    if (!(await this.library.settings(org)).effectiveStudentAccess) throw new NotFoundException("Sessão não disponível.");
    const { rows: [session] } = await this.db.execute<{ id: string; routineId: string; disciplineId: string; routineRevision: number;
      routineSnapshot: { exercises: SessionSnapshot[] }; targets: Target[]; audience: "all" | "adult" | "child"; state: string }>(sql`
      SELECT s.id,s.routine_id AS "routineId",s.discipline_id AS "disciplineId",s.routine_revision AS "routineRevision",
        s.routine_snapshot AS "routineSnapshot",r.audience,r.state,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('disciplineId',t.discipline_id,'graduationId',t.graduation_id,'classId',t.class_id))
          FROM platform.training_routine_targets t WHERE t.organization_id=r.organization_id AND t.routine_id=r.id),'[]'::jsonb) AS targets
      FROM platform.training_sessions s JOIN platform.training_routines r ON r.organization_id=s.organization_id AND r.id=s.routine_id
      WHERE s.organization_id=${org} AND s.student_id=${student} AND s.id=${sessionId} AND s.completed_at IS NULL
        AND r.state='published' AND (${disciplineId ?? null}::uuid IS NULL OR s.discipline_id=${disciplineId ?? null}::uuid)`);
    if (!session) throw new NotFoundException("Sessão ativa não encontrada.");
    const eligible = await this.library.eligibleTuitionTargets(org, student, session.audience, session.targets);
    if (!eligible.some((target) => target.disciplineId === session.disciplineId)) throw new NotFoundException("Acesso à rotina não disponível.");
    for (const exercise of session.routineSnapshot.exercises) if (exercise.referencedMaterialId &&
      !await this.tryStudentMaterial(org, student, exercise.referencedMaterialId, true)) throw new NotFoundException("Material de referência não disponível.");
    return session;
  }

  async completeExercise(org: string, actor: string, student: string, sessionId: string, exerciseId: string) {
    const session = await this.authorizedActiveSession(org, student, sessionId);
    const { rows: [exercise] } = await this.db.execute(sql`UPDATE platform.training_session_exercises SET completed_at=COALESCE(completed_at,now()),
      completed_by=COALESCE(completed_by,${actor}) WHERE organization_id=${org} AND session_id=${session.id} AND exercise_id=${exerciseId} RETURNING exercise_id`);
    if (!exercise) throw new NotFoundException("Exercício não pertence a esta sessão.");
    return { completed: true, sessionId: session.id };
  }

  async finish(org: string, student: string, sessionId: string) {
    const session = await this.authorizedActiveSession(org, student, sessionId);
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT id FROM platform.training_sessions WHERE organization_id=${org} AND id=${session.id} FOR UPDATE`);
      const { rows: [counts] } = await tx.execute<{ total: number; completed: number }>(sql`SELECT count(*)::int AS total,
        count(*) FILTER (WHERE completed_at IS NOT NULL)::int AS completed FROM platform.training_session_exercises
        WHERE organization_id=${org} AND session_id=${session.id}`);
      if (!counts || Number(counts.total) === 0 || Number(counts.total) !== Number(counts.completed)) throw new ConflictException("Marque todos os exercícios antes de concluir a rotina.");
      const { rows: [updated] } = await tx.execute(sql`UPDATE platform.training_sessions SET completed_at=now()
        WHERE organization_id=${org} AND id=${session.id} AND student_id=${student} AND completed_at IS NULL RETURNING completed_at`);
      if (!updated) return { completed: true, alreadyCompleted: true };
      return { completed: true, alreadyCompleted: false, completedAt: updated.completed_at };
    });
  }
}
