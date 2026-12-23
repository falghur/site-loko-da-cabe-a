import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { sql } from "@platform/database";
import { z } from "zod";
import type { DatabaseService } from "../../../core/database/database.service.js";
import type { trainingScope } from "../training-library/scope.js";
import { uuid } from "../content/contracts.js";
import { installed, journeys, ruleFields } from "./journey-data.js";
import type { Rule } from "./journey.js";

type Db = DatabaseService["connections"]["martialArts"]["db"];
type Scope = Awaited<ReturnType<typeof trainingScope>>;
const field = z.string().trim().max(2000);
export const ruleInput = z.strictObject({
  revision: z.number().int().min(0).max(2147483646),
  classes: z.number().int().positive().max(100000).nullable(),
  frequency: z.number().int().positive().max(100).nullable(),
  proximity: z.number().int().positive().max(36500).nullable(),
  interruptions: z.enum(["include", "exclude"]).nullable(),
  technical: field,
  curriculum: z.boolean(),
  routines: z.boolean(),
  finalReview: z.boolean(),
});
export const feedbackInput = z
  .strictObject({
    discipline: uuid,
    strengths: field,
    development: field,
    guidance: field,
    shared: z.boolean(),
  })
  .refine((v) => v.strengths || v.development || v.guidance, "Registre uma observação.");

export async function rules(db: Db, org: string, level: string, actor: string, input?: Rule) {
  if (!(await installed(db))) throw new ServiceUnavailableException("Configuração de jornada indisponível.");
  if (!input) {
    const { rows } =
      await db.execute(sql`SELECT ${ruleFields},created_at AS "savedAt" FROM platform.journey_rules
      WHERE organization_id=${org} AND level_id=${level} ORDER BY revision DESC`);
    return rows;
  }
  const { rows } = await db.execute(sql`INSERT INTO platform.journey_rules
    (organization_id,discipline_id,level_id,revision,actor_id,classes,frequency,proximity,interruptions,curriculum,routines,technical,final_review)
    SELECT organization_id,discipline_id,id,${input.revision + 1},${actor},${input.classes},${input.frequency},${input.proximity},
      ${input.interruptions},${input.curriculum},${input.routines},${input.technical},${input.finalReview}
    FROM platform.progression_levels WHERE organization_id=${org} AND id=${level} AND active
    AND coalesce((SELECT max(revision) FROM platform.journey_rules WHERE organization_id=${org} AND level_id=${level}),0)=${input.revision}
    ON CONFLICT DO NOTHING RETURNING revision`);
  if (!rows.length)
    throw new ConflictException("Nível indisponível ou requisitos alterados. Atualize antes de continuar.");
  return rows[0];
}

export async function authorizedPaths(db: Db, org: string, student: string, scope: Scope) {
  const { rows } = await db.execute<{
    id: string;
  }>(sql`SELECT DISTINCT e.discipline_id id FROM platform.enrollments e
    JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id
    LEFT JOIN platform.school_settings sc ON sc.organization_id=e.organization_id
    WHERE e.organization_id=${org} AND e.student_id=${student} AND e.status='active'
    AND (now() AT TIME ZONE coalesce(sc.timezone,'America/Sao_Paulo'))::date BETWEEN e.start_date AND coalesce(e.end_date,'infinity')
    AND ec.started_at<=now() AND (ec.ended_at IS NULL OR ec.ended_at>now())
    AND EXISTS(SELECT 1 FROM jsonb_to_recordset(${JSON.stringify(scope.assigned)}::jsonb) a("classId" uuid,"disciplineId" uuid)
      WHERE a."classId"=ec.class_id AND a."disciplineId"=e.discipline_id)`);
  if (!scope.global && !rows.length) throw new ForbiddenException();
  return (await journeys(db, org, [student])).filter(
    (p) => scope.global || rows.some((r) => r.id === p.discipline),
  );
}

export async function feedback(
  db: Db,
  org: string,
  student: string,
  scope: Scope,
  v: z.infer<typeof feedbackInput>,
) {
  const path = (await authorizedPaths(db, org, student, scope)).find((r) => r.discipline === v.discipline);
  if (!path) throw new NotFoundException();
  if (!path.enabled) throw new ServiceUnavailableException();
  const context = {
    level: path.rank.name,
    event: path.rank.event,
    since: path.rank.since,
    ...path.objective.stats,
  };
  const {
    rows: [result],
  } = await db.execute(sql`INSERT INTO platform.journey_feedback
    (organization_id,student_id,discipline_id,actor_id,recorded_on,context,strengths,development,guidance,shared)
    VALUES (${org},${student},${v.discipline},${scope.actor},${path.today},${JSON.stringify(context)}::jsonb,
      ${v.strengths},${v.development},${v.guidance},${v.shared}) RETURNING id`);
  return result;
}
