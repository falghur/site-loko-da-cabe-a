import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { sql } from "@platform/database";
import type { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";
import { createAssessmentInput, editAssessmentInput, templateInput, validResults, visibilityInput } from "./contracts.js";

type TemplateInput = z.infer<typeof templateInput>;
type Template = Omit<TemplateInput, "revision"> & { id: string; revision: number };

const templateFields = sql`id, discipline_id AS "disciplineId", class_id AS "classId",
  level_id AS "levelId", audience, name, description, criteria, active, revision`;

@Injectable()
export class AcademicAssessments {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  private get db() {
    return this.database.connections.martialArts.db;
  }

  async options(org: string) {
    const [{ rows: disciplines }, { rows: graduations }, { rows: classes }, { rows: students }] = await Promise.all([
      this.db.execute(sql`SELECT id,name FROM platform.disciplines WHERE organization_id=${org} AND active ORDER BY name,id`),
      this.db.execute(sql`SELECT id,name,discipline_id AS "disciplineId" FROM platform.progression_levels WHERE organization_id=${org} AND active ORDER BY display_order,id`),
      this.db.execute(sql`SELECT id,name,discipline_id AS "disciplineId" FROM platform.classes WHERE organization_id=${org} AND active ORDER BY name,id`),
      this.db.execute(sql`SELECT id,full_name AS "fullName" FROM platform.students WHERE organization_id=${org} AND status='active' ORDER BY full_name,id`),
    ]);
    return { disciplines, graduations, classes, students };
  }

  async templates(org: string, discipline: string) {
    const { rows } = await this.db.execute<Template>(sql`
      SELECT ${templateFields} FROM platform.academic_assessment_templates
      WHERE curriculum_id IS NULL AND organization_id=${org} AND discipline_id=${discipline} ORDER BY name,id`);
    return rows;
  }

  async saveTemplate(org: string, id: string | null, input: TemplateInput) {
    const { rows: [scope] } = await this.db.execute<{ valid: boolean }>(sql`
      SELECT EXISTS (
        SELECT 1 FROM platform.disciplines d WHERE d.organization_id=${org} AND d.id=${input.disciplineId}
          AND (${input.classId}::uuid IS NULL OR EXISTS (
            SELECT 1 FROM platform.classes c WHERE c.organization_id=d.organization_id
              AND c.discipline_id=d.id AND c.id=${input.classId}
          ))
          AND (${input.levelId}::uuid IS NULL OR EXISTS (
            SELECT 1 FROM platform.progression_levels l WHERE l.organization_id=d.organization_id
              AND l.discipline_id=d.id AND l.id=${input.levelId}
          ))
      ) AS valid`);
    if (!scope?.valid) throw new BadRequestException("Modalidade, turma ou graduação inválida.");
    const criteria = JSON.stringify(input.criteria);
    if (!id) {
      if (input.revision !== 0) throw new BadRequestException("Revisão inicial inválida.");
      const { rows: [created] } = await this.db.execute<Template>(sql`
        INSERT INTO platform.academic_assessment_templates
          (organization_id,discipline_id,class_id,level_id,audience,name,description,criteria,active)
        VALUES (${org},${input.disciplineId},${input.classId},${input.levelId},${input.audience},
          ${input.name},${input.description},${criteria}::jsonb,${input.active})
        RETURNING ${templateFields}`);
      return created;
    }
    const { rows: [saved] } = await this.db.execute<Template>(sql`
      UPDATE platform.academic_assessment_templates SET class_id=${input.classId},level_id=${input.levelId},
        audience=${input.audience},name=${input.name},description=${input.description},criteria=${criteria}::jsonb,
        active=${input.active},revision=revision+1
      WHERE curriculum_id IS NULL AND organization_id=${org} AND id=${id} AND discipline_id=${input.disciplineId} AND revision=${input.revision}
      RETURNING ${templateFields}`);
    if (!saved) throw new ConflictException("Modelo alterado ou indisponível. Atualize a página.");
    return saved;
  }

  async create(org: string, actor: string, input: z.infer<typeof createAssessmentInput>) {
    return this.db.transaction(async (tx) => {
      const { rows: [template] } = await tx.execute<Template>(sql`
        SELECT ${templateFields} FROM platform.academic_assessment_templates
        WHERE curriculum_id IS NULL AND organization_id=${org} AND id=${input.templateId} AND active
          AND revision=${input.templateRevision} FOR SHARE`);
      if (!template) throw new ConflictException("Modelo alterado ou indisponível.");
      if (!validResults(template.criteria, input.results)) throw new BadRequestException("Revise os resultados e as escalas.");
      const { rows: [created] } = await tx.execute(sql`
        INSERT INTO platform.student_assessments (organization_id,student_id,discipline_id,level_id,
          template_id,assessed_on,template_snapshot,results,feedback,internal_notes,created_by)
        SELECT s.organization_id,s.id,d.id,l.id,${template.id},${input.assessedOn}::date,
          ${JSON.stringify(template)}::jsonb || jsonb_build_object('disciplineName',d.name,'levelName',l.name),
          ${JSON.stringify(input.results)}::jsonb,${input.feedback},${input.internalNotes},${actor}
        FROM platform.students s
        JOIN platform.disciplines d ON d.organization_id=s.organization_id AND d.id=${template.disciplineId} AND d.active
        JOIN platform.progression_current pc ON pc.organization_id=s.organization_id AND pc.student_id=s.id AND pc.discipline_id=d.id
        JOIN platform.progression_levels l ON l.organization_id=pc.organization_id AND l.discipline_id=d.id AND l.id=pc.level_id
        WHERE s.organization_id=${org} AND s.id=${input.studentId} AND s.status='active'
          AND (${template.levelId}::uuid IS NULL OR l.id=${template.levelId})
          AND s.date_of_birth <= ${input.assessedOn}::date
          AND ((s.date_of_birth + interval '18 years')::date <= ${input.assessedOn}::date) = ${template.audience === "adult"}
          AND ${input.assessedOn}::date <= (now() AT TIME ZONE COALESCE(
            (SELECT timezone FROM platform.school_settings WHERE organization_id=${org}), 'America/Sao_Paulo'))::date
          AND EXISTS (
            SELECT 1 FROM platform.enrollments e
            WHERE e.organization_id=s.organization_id AND e.student_id=s.id AND e.discipline_id=d.id
              AND e.status='active' AND e.start_date<=${input.assessedOn}::date
              AND (e.end_date IS NULL OR e.end_date>=${input.assessedOn}::date)
              AND (${template.classId}::uuid IS NULL OR EXISTS (
                SELECT 1 FROM platform.enrollment_classes ec
                JOIN platform.classes c ON c.organization_id=ec.organization_id AND c.id=ec.class_id AND c.active
                WHERE ec.organization_id=e.organization_id AND ec.enrollment_id=e.id
                  AND ec.class_id=${template.classId} AND ec.started_at<=now() AND (ec.ended_at IS NULL OR ec.ended_at>now())
              ))
          ) RETURNING id,revision,published`);
      if (!created) throw new BadRequestException("Aluno, graduação, turma ou data incompatível com o modelo.");
      return created;
    });
  }

  async change(org: string, id: string, actor: string, input: z.infer<typeof editAssessmentInput> | z.infer<typeof visibilityInput>) {
    return this.db.transaction(async (tx) => {
      const { rows: [current] } = await tx.execute<{ template: Template; published: boolean }>(sql`
        SELECT template_snapshot AS template,published FROM platform.student_assessments
        WHERE curriculum_id IS NULL AND organization_id=${org} AND id=${id} AND revision=${input.revision} FOR UPDATE`);
      if (!current) throw new ConflictException("Avaliação alterada ou indisponível.");
      const visibility = "published" in input;
      if (visibility && current.published === input.published) return { id, revision: input.revision, published: current.published };
      if (!visibility && !validResults(current.template.criteria, input.results)) {
        throw new BadRequestException("Revise os resultados e as escalas originais.");
      }
      const changes = visibility ? sql`published=${input.published}` :
        sql`results=${JSON.stringify(input.results)}::jsonb,feedback=${input.feedback},internal_notes=${input.internalNotes}`;
      const { rows: [saved] } = await tx.execute(sql`
        UPDATE platform.student_assessments SET ${changes},revision=revision+1
        WHERE organization_id=${org} AND id=${id} RETURNING id,revision,published`);
      const action = visibility ? (input.published ? "publish" : "unpublish") : "correct";
      await tx.execute(sql`
        INSERT INTO platform.student_assessment_events (organization_id,assessment_id,actor_id,action,revision)
        VALUES (${org},${id},${actor},${action},${saved.revision})`);
      return saved;
    });
  }

  async adminHistory(org: string, studentId: string) {
    const { rows } = await this.db.execute(sql`
      SELECT id,discipline_id AS "disciplineId",assessed_on::text AS "assessedOn",template_id AS "templateId",
        template_snapshot AS template,results,feedback,internal_notes AS "internalNotes",published,revision
      FROM platform.student_assessments WHERE curriculum_id IS NULL AND organization_id=${org} AND student_id=${studentId}
      ORDER BY assessed_on DESC,created_at DESC,id`);
    return rows;
  }

  async sharedHistory(org: string, studentId: string) {
    const { rows } = await this.db.execute(sql`
      SELECT a.id,a.discipline_id AS "disciplineId",a.assessed_on::text AS "assessedOn",
        a.template_id AS "templateId",a.template_snapshot AS "template",a.results,a.feedback
      FROM platform.student_assessments a
      WHERE a.organization_id=${org} AND a.student_id=${studentId} AND a.published
      ORDER BY a.assessed_on DESC,a.created_at DESC,a.id`);
    return rows;
  }
}
