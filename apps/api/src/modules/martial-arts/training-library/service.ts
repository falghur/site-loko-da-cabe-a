import {feedback,manageFeedback,interact,referral,type feedbackInput,type studentInput} from "./community.js";
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "@platform/database";
import { z } from "zod";
import { ImageProcessing, MAX_IMAGE_BYTES } from "../../../core/media/image-processing.js";
import { LocalStorage } from "../../../core/storage/storage.js";
import { DatabaseService } from "../../../core/database/database.service.js";
import { VideoLibrary, VIDEO_MAX_BYTES } from "../../../core/video/video.service.js";
import { TrainingLibraryAccessPolicy } from "./access-policy.js";
import { TrainingLibraryEligibility, type TuitionDecision } from "./eligibility.service.js";

const uuid = z.string().uuid();
export const trainingTargetsInput = z.array(z.object({
  disciplineId: uuid, graduationId: uuid, classId: uuid.nullable().default(null),
})).min(1).max(100).superRefine((rows, ctx) => {
  const keys = rows.map((row) => `${row.disciplineId}:${row.graduationId}:${row.classId ?? "*"}`);
  if (new Set(keys).size !== keys.length) ctx.addIssue({ code: "custom", message: "Remova os públicos repetidos." });
});
export const materialInput = z.object({
  instructorId: uuid.nullable().optional(), title: z.string().trim().min(1).max(160), description: z.string().trim().max(1000).default(""),
  contentMarkdown: z.string().max(20000).default(""), categoryId: uuid, audience: z.enum(["all", "adult", "child"]),
  displayOrder: z.number().int().min(0).max(10000), targets: trainingTargetsInput, revision: z.number().int().nonnegative(),
});
export const settingsInput = z.object({ studentAccessEnabled: z.boolean(), tuitionEnforcementEnabled: z.boolean(),
  gracePeriodDays: z.number().int().min(0).max(365), revision: z.number().int().nonnegative() });
const exemptionInput = z.object({ disciplineId: z.string().uuid().nullable(), startsOn: z.iso.date(), endsOn: z.iso.date(),
  reason: z.string().trim().min(5).max(500) }).refine((value) => value.startsOn <= value.endsOn, { message: "O fim da isenção deve ser igual ou posterior ao início." });
const assetId = z.string().uuid();
const safeFilename = (value: string) => value.replaceAll("\\", "/").split("/").at(-1)!.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 160) || "arquivo";
const slugify = (value: string) => value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
const markdownSafePreview = (value: string) => value; // The portal renders a strict Markdown subset as React nodes.

type Target = z.infer<typeof trainingTargetsInput>[number];
type MaterialRecord = {
  instructorId: string|null; instructorName: string|null; notifyStudents:boolean;
  id: string; title: string; description: string; contentMarkdown: string; categoryId: string; categoryName: string;
  audience: string; state: string; displayOrder: number; revision: number; createdAt: Date; updatedAt: Date;
  publishedAt: Date | null; targets: Array<Target & {disciplineName:string;graduationName:string}>; assets: Array<{ id: string; assetType: "image" | "pdf" | "video"; displayName: string;
    originalName: string; mimeType: string; byteSize: string | number; displayOrder: number; videoState: string | null;
    videoDuration: number | null; videoMediaId: string | null; state: string; scanErrorMessage: string | null }>;
};
const libraryTables = sql`platform.training_materials`;

@Injectable()
export class TrainingLibrary {
  private readonly root = process.env.MEDIA_STORAGE_ROOT ?? "/var/lib/platform/media";
  private readonly storage = new LocalStorage(join(this.root, "martial-arts-training"));
  private readonly policy = new TrainingLibraryAccessPolicy();

  constructor(@Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(ImageProcessing) private readonly images: ImageProcessing,
    @Inject(VideoLibrary) private readonly videos: VideoLibrary,
    @Inject(TrainingLibraryEligibility) private readonly eligibility: TrainingLibraryEligibility) {}

  private get db() { return this.database.connections.martialArts.db; }

  async onModuleInit() {
    await new LocalStorage(this.root).verifyRoot();
    await mkdir(join(this.root, "martial-arts-training"), { recursive: true, mode: 0o700 });
    await this.storage.verifyRoot();
  }

  async settings(organizationId: string) {
    const { rows: [row] } = await this.db.execute<{ studentAccessEnabled: boolean; tuitionEnforcementEnabled: boolean;
      gracePeriodDays: number; policyConfiguredAt: Date | string | null; revision: number }>(sql`
      SELECT student_access_enabled AS "studentAccessEnabled",tuition_enforcement_enabled AS "tuitionEnforcementEnabled",
        grace_period_days AS "gracePeriodDays",policy_configured_at AS "policyConfiguredAt",revision
      FROM platform.training_library_settings WHERE organization_id=${organizationId}
    `);
    const configured = Boolean(row?.studentAccessEnabled);
    const policyConfigured = Boolean(row?.policyConfiguredAt);
    return { studentAccessEnabled: configured, tuitionEnforcementEnabled: row?.tuitionEnforcementEnabled ?? true,
      gracePeriodDays: Number(row?.gracePeriodDays ?? 0), policyConfigured, effectiveStudentAccess: this.policy.canReleaseToStudents(configured, policyConfigured),
      revision: Number(row?.revision ?? 0) };
  }

  async saveSettings(organizationId: string, actor: string, raw: unknown) {
    const input = settingsInput.parse(raw);
    return this.db.transaction(async (tx) => {
      if (input.revision === 0) {
        if (input.studentAccessEnabled) throw new ConflictException("Salve primeiro a política financeira com a biblioteca desligada.");
        const value = { studentAccessEnabled: false, tuitionEnforcementEnabled: input.tuitionEnforcementEnabled, gracePeriodDays: input.gracePeriodDays };
        const { rows: [row] } = await tx.execute(sql`INSERT INTO platform.training_library_settings
          (organization_id,student_access_enabled,tuition_enforcement_enabled,grace_period_days,policy_configured_at,policy_configured_by,revision,updated_by)
          VALUES (${organizationId},false,${input.tuitionEnforcementEnabled},${input.gracePeriodDays},now(),${actor},1,${actor})
          ON CONFLICT DO NOTHING RETURNING revision`);
        if (!row) throw new ConflictException("As configurações foram alteradas. Atualize a página.");
        await tx.execute(sql`INSERT INTO platform.training_library_policy_events
          (organization_id,actor_id,event_type,previous_value,new_value)
          VALUES (${organizationId},${actor},'settings_updated','{}'::jsonb,${JSON.stringify(value)}::jsonb)`);
        return { revision: Number(row.revision) };
      }
      const { rows: [current] } = await tx.execute<{ studentAccessEnabled: boolean; tuitionEnforcementEnabled: boolean;
        gracePeriodDays: number; policyConfiguredAt: Date | string | null; revision: number }>(sql`SELECT
        student_access_enabled AS "studentAccessEnabled",tuition_enforcement_enabled AS "tuitionEnforcementEnabled",
        grace_period_days AS "gracePeriodDays",policy_configured_at AS "policyConfiguredAt",revision
        FROM platform.training_library_settings WHERE organization_id=${organizationId} FOR UPDATE`);
      if (!current || Number(current.revision) !== input.revision) throw new ConflictException("As configurações foram alteradas. Atualize a página.");
      if (input.studentAccessEnabled && !current.policyConfiguredAt)
        throw new ConflictException("Salve primeiro a política financeira com a biblioteca desligada.");
      const before = { studentAccessEnabled: current.studentAccessEnabled,
        tuitionEnforcementEnabled: current.tuitionEnforcementEnabled, gracePeriodDays: Number(current.gracePeriodDays) };
      const after = { studentAccessEnabled: input.studentAccessEnabled,
        tuitionEnforcementEnabled: input.tuitionEnforcementEnabled, gracePeriodDays: input.gracePeriodDays };
      const changed = !current.policyConfiguredAt || Object.keys(after).some((key) => before[key as keyof typeof before] !== after[key as keyof typeof after]);
      const { rows: [row] } = await tx.execute(sql`UPDATE platform.training_library_settings SET
        student_access_enabled=${input.studentAccessEnabled},tuition_enforcement_enabled=${input.tuitionEnforcementEnabled},
        grace_period_days=${input.gracePeriodDays},policy_configured_at=COALESCE(policy_configured_at,now()),
        policy_configured_by=COALESCE(policy_configured_by,${actor}),revision=revision+1,updated_at=now(),updated_by=${actor}
        WHERE organization_id=${organizationId} AND revision=${input.revision} RETURNING revision`);
      if (!row) throw new ConflictException("As configurações foram alteradas. Atualize a página.");
      if (changed) await tx.execute(sql`INSERT INTO platform.training_library_policy_events
        (organization_id,actor_id,event_type,previous_value,new_value)
        VALUES (${organizationId},${actor},'settings_updated',${JSON.stringify(before)}::jsonb,${JSON.stringify(after)}::jsonb)`);
      return { revision: Number(row.revision) };
    });
  }

  async tuitionPreview(organizationId: string, studentId: string) {
    const settings = await this.settings(organizationId);
    return this.eligibility.previewStudent(organizationId, studentId, settings);
  }

  async tuitionStudents(organizationId: string) {
    const { rows } = await this.db.execute(sql`SELECT id,full_name AS name FROM platform.students
      WHERE organization_id=${organizationId} AND status='active' ORDER BY full_name,id LIMIT 500`);
    return rows;
  }

  async exemptions(organizationId: string, studentId: string) {
    const { rows } = await this.db.execute(sql`SELECT x.id,x.student_id AS "studentId",x.discipline_id AS "disciplineId",
      d.name AS "disciplineName",x.starts_on AS "startsOn",x.ends_on AS "endsOn",x.reason,x.created_by AS "createdBy",
      x.created_at AS "createdAt",x.revoked_by AS "revokedBy",x.revoked_at AS "revokedAt",x.revocation_reason AS "revocationReason"
      FROM platform.training_library_exemptions x LEFT JOIN platform.disciplines d
        ON d.organization_id=x.organization_id AND d.id=x.discipline_id
      WHERE x.organization_id=${organizationId} AND x.student_id=${studentId} ORDER BY x.created_at DESC,x.id DESC LIMIT 100`);
    return rows;
  }

  async grantExemption(organizationId: string, actor: string, studentId: string, raw: unknown) {
    const input = exemptionInput.parse(raw);
    const { rows: [student] } = await this.db.execute(sql`SELECT 1 FROM platform.students WHERE organization_id=${organizationId} AND id=${studentId}`);
    if (!student) throw new NotFoundException("Aluno não encontrado.");
    if (input.disciplineId) {
      const { rows: [discipline] } = await this.db.execute(sql`SELECT 1 FROM platform.disciplines
        WHERE organization_id=${organizationId} AND id=${input.disciplineId} AND active`);
      if (!discipline) throw new BadRequestException("Selecione uma modalidade ativa desta escola.");
    }
    return this.db.transaction(async (tx) => {
      const { rows: [row] } = await tx.execute(sql`INSERT INTO platform.training_library_exemptions
        (organization_id,student_id,discipline_id,starts_on,ends_on,reason,created_by)
        VALUES (${organizationId},${studentId},${input.disciplineId},${input.startsOn},${input.endsOn},${input.reason},${actor})
        RETURNING id`);
      await tx.execute(sql`INSERT INTO platform.training_library_policy_events
        (organization_id,actor_id,event_type,resource_id,new_value)
        VALUES (${organizationId},${actor},'exemption_granted',${row.id},${JSON.stringify(input)}::jsonb)`);
      return { id: String(row.id) };
    });
  }

  async revokeExemption(organizationId: string, actor: string, id: string, rawReason: unknown) {
    const reason = z.string().trim().min(5).max(500).parse(rawReason);
    return this.db.transaction(async (tx) => {
      const { rows: [row] } = await tx.execute(sql`UPDATE platform.training_library_exemptions SET revoked_by=${actor},
        revoked_at=now(),revocation_reason=${reason} WHERE organization_id=${organizationId} AND id=${id} AND revoked_at IS NULL RETURNING id,student_id AS "studentId"`);
      if (!row) throw new NotFoundException("Isenção ativa não encontrada.");
      await tx.execute(sql`INSERT INTO platform.training_library_policy_events
        (organization_id,actor_id,event_type,resource_id,previous_value,new_value)
        VALUES (${organizationId},${actor},'exemption_revoked',${row.id},'{"active":true}'::jsonb,${JSON.stringify({ active: false, reason })}::jsonb)`);
      return { revoked: true, studentId: String(row.studentId) };
    });
  }

  async options(organizationId: string) {
    const [categories, disciplines, graduations, classes] = await Promise.all([
      this.db.execute(sql`SELECT id,name,slug,display_order AS "displayOrder",active,revision FROM platform.training_library_categories
        WHERE organization_id=${organizationId} ORDER BY display_order,name,id`),
      this.db.execute(sql`SELECT id,name FROM platform.disciplines WHERE organization_id=${organizationId} AND active ORDER BY name,id`),
      this.db.execute(sql`SELECT id,discipline_id AS "disciplineId",name,display_order AS "displayOrder" FROM platform.progression_levels
        WHERE organization_id=${organizationId} AND active ORDER BY discipline_id,display_order,id`),
      this.db.execute(sql`SELECT id,discipline_id AS "disciplineId",name FROM platform.classes WHERE organization_id=${organizationId} AND active ORDER BY name,id`),
    ]);
    const {rows:instructors}=await this.db.execute(sql`SELECT id,name FROM platform.instructors
      WHERE organization_id=${organizationId} AND active ORDER BY name`);
    return { instructors, categories: categories.rows, disciplines: disciplines.rows, graduations: graduations.rows, classes: classes.rows,
      settings: await this.settings(organizationId) };
  }

  async createCategory(organizationId: string, actor: string, rawName: unknown) {
    const name = z.string().trim().min(1).max(80).parse(rawName);
    const slug = slugify(name);
    if (!slug) throw new BadRequestException("Informe um nome válido para a categoria.");
    const { rows: [row] } = await this.db.execute(sql`INSERT INTO platform.training_library_categories
      (organization_id,slug,name,display_order,created_by,updated_by) VALUES (${organizationId},${slug},${name},
      COALESCE((SELECT max(display_order)+1 FROM platform.training_library_categories WHERE organization_id=${organizationId}),0),${actor},${actor})
      RETURNING id,name,slug,display_order AS "displayOrder",active,revision`);
    return row;
  }

  async matchTitles(org:string,term:string){
    const {rows}=await this.db.execute<{id:string;title:string;targets:{classId:string|null;disciplineId:string}[]}>(sql`
      SELECT m.id,m.title,coalesce((SELECT jsonb_agg(jsonb_build_object('classId',t.class_id,'disciplineId',t.discipline_id))
        FROM platform.training_material_targets t WHERE t.organization_id=m.organization_id AND t.material_id=m.id),'[]') AS targets
      FROM platform.training_materials m WHERE m.organization_id=${org} AND strpos(lower(m.title),lower(${term}))>0
      ORDER BY m.title,m.id LIMIT 80`);
    return rows;
  }

  async listAdmin(organizationId: string, filter: { state?: string; categoryId?: string }) {
    const records = await this.materialRows(organizationId, false, filter);
    return { items: records, settings: await this.settings(organizationId) };
  }

  async saveMaterial(organizationId: string, actor: string, materialId: string | null, raw: unknown) {
    const input = materialInput.parse(raw);
    await this.validateTargets(organizationId, input.targets);
    return this.db.transaction(async (tx) => {
      const { rows: [category] } = await tx.execute(sql`SELECT 1 FROM platform.training_library_categories
        WHERE organization_id=${organizationId} AND id=${input.categoryId} AND active`);
      if (!category) throw new BadRequestException("Selecione uma categoria ativa desta escola.");
      if(input.instructorId){
        const {rows}=await tx.execute(sql`SELECT id FROM platform.instructors WHERE organization_id=${organizationId}
          AND active AND id=${input.instructorId} FOR SHARE`);
        if(!rows.length)throw new BadRequestException("Professor indisponível.");
      }
      let savedId: string;
      if (materialId) {
        const { rows: [saved] } = await tx.execute(sql`UPDATE platform.training_materials SET title=${input.title},description=${input.description},
          content_markdown=${input.contentMarkdown},category_id=${input.categoryId},audience=${input.audience},display_order=${input.displayOrder},
          revision=revision+1,updated_at=now(),updated_by=${actor}
          WHERE organization_id=${organizationId} AND id=${materialId} AND revision=${input.revision} AND state='draft' RETURNING id`);
        if (!saved) throw new ConflictException("O material precisa estar em rascunho e sem alterações concorrentes.");
        savedId = String(saved.id);
        await tx.execute(sql`DELETE FROM platform.training_material_targets WHERE organization_id=${organizationId} AND material_id=${savedId}`);
      } else {
        if (input.revision !== 0) throw new ConflictException("Revisão inicial inválida.");
        const { rows: [saved] } = await tx.execute(sql`INSERT INTO platform.training_materials
          (organization_id,category_id,title,description,content_markdown,audience,display_order,created_by,updated_by)
          VALUES (${organizationId},${input.categoryId},${input.title},${input.description},${input.contentMarkdown},${input.audience},
            ${input.displayOrder},${actor},${actor}) RETURNING id`);
        savedId = String(saved.id);
      }
      if(input.instructorId!==undefined)await tx.execute(sql`UPDATE platform.training_materials SET instructor_id=${input.instructorId}
        WHERE organization_id=${organizationId} AND id=${savedId}`);
      for (const target of input.targets) await tx.execute(sql`INSERT INTO platform.training_material_targets
        (organization_id,material_id,discipline_id,graduation_id,class_id)
        VALUES (${organizationId},${savedId},${target.disciplineId},${target.graduationId},${target.classId})`);
      return { id: savedId, revision: input.revision + 1 };
    });
  }

  async validateTargets(organizationId: string, targets: Target[]) {
    for (const target of targets) {
      const { rows: [level] } = await this.db.execute(sql`SELECT 1 FROM platform.progression_levels
        WHERE organization_id=${organizationId} AND id=${target.graduationId} AND discipline_id=${target.disciplineId} AND active`);
      if (!level) throw new BadRequestException("Cada graduação deve existir e pertencer à modalidade escolhida.");
      if (target.classId) {
        const { rows: [classRow] } = await this.db.execute(sql`SELECT 1 FROM platform.classes
          WHERE organization_id=${organizationId} AND id=${target.classId} AND discipline_id=${target.disciplineId} AND active`);
        if (!classRow) throw new BadRequestException("Cada turma deve ser ativa e pertencer à modalidade escolhida.");
      }
    }
  }

  async changeState(organizationId: string, actor: string, id: string, revision: number, action: "publish" | "unpublish" | "archive", notify=false) {
    const next = action === "publish" ? "published" : action === "unpublish" ? "draft" : "archived";
    return this.db.transaction(async (tx) => {
      const { rows: [current] } = await tx.execute(sql`SELECT state,revision FROM platform.training_materials
        WHERE organization_id=${organizationId} AND id=${id} FOR UPDATE`);
      if (!current || Number(current.revision) !== revision ||
        !((action === "publish" && current.state === "draft") || (action === "unpublish" && current.state === "published") ||
          (action === "archive" && ["draft", "published"].includes(String(current.state))))) {
        throw new ConflictException("O material mudou de estado ou revisão. Atualize a página.");
      }
      if (action === "publish") {
        const { rows: [pending] } = await tx.execute(sql`SELECT count(*)::int AS count FROM platform.training_material_assets
          WHERE organization_id=${organizationId} AND material_id=${id} AND asset_type='pdf' AND removed_at IS NULL
            AND pdf_scan_state <> 'approved'`);
        if (Number(pending.count) > 0) throw new ConflictException("Aguarde a aprovação de todos os PDFs antes de publicar.");
      }
      const { rows: [row] } = await tx.execute(sql`UPDATE platform.training_materials SET state=${next},notify_students=${action==="publish"&&notify},
        published_at=CASE WHEN ${action === "publish"} THEN now() ELSE NULL END,revision=revision+1,updated_at=now(),updated_by=${actor}
        WHERE organization_id=${organizationId} AND id=${id} AND revision=${revision} RETURNING id,state,revision`);
      if (!row) throw new ConflictException("O material mudou de estado ou revisão. Atualize a página.");
      return row;
    });
  }

  async retryPdfScan(organizationId: string, materialId: string, assetId: string) {
    const { rows: [row] } = await this.db.execute(sql`UPDATE platform.training_material_assets
      SET pdf_scan_state='pending_scan',pdf_scan_attempts=0,pdf_scan_started_at=NULL,pdf_scan_finished_at=NULL,
        pdf_scan_lease_until=NULL,pdf_scan_job_token=NULL,pdf_scan_error_code=NULL
      WHERE organization_id=${organizationId} AND material_id=${materialId} AND id=${assetId} AND asset_type='pdf'
        AND removed_at IS NULL AND pdf_scan_state='scan_failure' RETURNING id`);
    if (!row) throw new ConflictException("Somente PDFs com falha de verificação podem ser reenviados para análise.");
    return { id: String(row.id), state: "pending_scan" };
  }

  async reorder(organizationId: string, actor: string, ids: string[]) {
    if (!ids.length || ids.length > 500 || new Set(ids).size !== ids.length) throw new BadRequestException("Ordem de materiais inválida.");
    const { rows } = await this.db.execute(sql`SELECT id FROM platform.training_materials WHERE organization_id=${organizationId} AND id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}) AND state<>'archived'`);
    if (rows.length !== ids.length) throw new ConflictException("A lista de materiais mudou. Atualize antes de reordenar.");
    await this.db.transaction(async (tx) => {
      for (const [index, id] of ids.entries()) await tx.execute(sql`UPDATE platform.training_materials SET display_order=${index},revision=revision+1,
        updated_at=now(),updated_by=${actor} WHERE organization_id=${organizationId} AND id=${id} AND state<>'archived'`);
    });
    return { ordered: ids.length };
  }

  async previewAudience(organizationId: string, audience: "all" | "adult" | "child", targets: Target[]) {
    await this.validateTargets(organizationId, targets);
    const requested = JSON.stringify(targets);
    const ageClause = audience === "all" ? sql`true` : audience === "adult"
      ? sql`s.date_of_birth <= ((now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${organizationId}),'America/Sao_Paulo'))::date-interval '18 years')::date`
      : sql`s.date_of_birth > ((now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${organizationId}),'America/Sao_Paulo'))::date-interval '18 years')::date`;
    const { rows } = await this.db.execute(sql`WITH requested AS (
      SELECT * FROM jsonb_to_recordset(${requested}::jsonb) AS x("disciplineId" uuid,"graduationId" uuid,"classId" uuid)
    ) SELECT DISTINCT s.id,s.full_name AS name FROM platform.students s
      WHERE s.organization_id=${organizationId} AND s.status='active' AND ${ageClause}
        AND EXISTS (SELECT 1 FROM requested r JOIN platform.enrollments e ON e.organization_id=s.organization_id
          AND e.student_id=s.id AND e.discipline_id=r."disciplineId" AND e.status='active'
          AND e.start_date <= (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${organizationId}),'America/Sao_Paulo'))::date
          AND (e.end_date IS NULL OR e.end_date >= (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${organizationId}),'America/Sao_Paulo'))::date)
          JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id AND d.active
          JOIN platform.progression_current pc ON pc.organization_id=e.organization_id AND pc.student_id=e.student_id AND pc.discipline_id=e.discipline_id
          JOIN platform.progression_levels pl ON pl.organization_id=pc.organization_id AND pl.discipline_id=pc.discipline_id AND pl.id=pc.level_id AND pl.active
        JOIN platform.progression_levels required_level ON required_level.organization_id=pc.organization_id
          AND required_level.discipline_id=pc.discipline_id AND required_level.id=r."graduationId" AND required_level.active
          AND (required_level.id=pc.level_id OR (required_level.official_position<pl.official_position OR
            (required_level.official_position IS NULL AND pl.official_position IS NULL AND required_level.display_order<pl.display_order)))
          WHERE r."classId" IS NULL OR EXISTS (SELECT 1 FROM platform.enrollment_classes ec JOIN platform.classes c
            ON c.organization_id=ec.organization_id AND c.id=ec.class_id AND c.active
            WHERE ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.class_id=r."classId"
              AND ec.started_at<=now() AND (ec.ended_at IS NULL OR ec.ended_at>now())))
      ORDER BY name,s.id LIMIT 1000`);
    return { students: rows.map((row) => ({ id: String(row.id), name: row.name })), studentCount: rows.length };
  }

  async previewMaterial(organizationId: string, id: string) {
    const [item] = await this.materialRows(organizationId, false, { id });
    if (!item) throw new NotFoundException("Material não encontrado.");
    return item;
  }

  async previewStudents(organizationId: string, id: string) {
    const { rows: [material] } = await this.db.execute<{ audience: "all" | "adult" | "child" }>(sql`SELECT audience FROM platform.training_materials WHERE organization_id=${organizationId} AND id=${id}`);
    if (!material) throw new NotFoundException("Material não encontrado.");
    const { rows } = await this.db.execute<Target>(sql`SELECT discipline_id AS "disciplineId",graduation_id AS "graduationId",class_id AS "classId"
      FROM platform.training_material_targets WHERE organization_id=${organizationId} AND material_id=${id}`);
    return this.previewAudience(organizationId, material.audience, rows);
  }

  private async materialRows(organizationId: string, publishedOnly: boolean, filter: { state?: string; categoryId?: string; id?: string } = {}) {
    const { rows } = await this.db.execute<MaterialRecord>(sql`SELECT m.id,m.title,m.description,m.content_markdown AS "contentMarkdown",
      m.notify_students AS "notifyStudents",m.instructor_id AS "instructorId",
      (SELECT i.name FROM platform.instructors i WHERE i.organization_id=m.organization_id AND i.active
        AND (i.id=m.instructor_id OR (m.instructor_id IS NULL AND i.platform_user_id=m.created_by)) LIMIT 1) AS "instructorName",
      m.category_id AS "categoryId",category.name AS "categoryName",m.audience,m.state,m.display_order AS "displayOrder",m.revision,
      m.created_at AS "createdAt",m.updated_at AS "updatedAt",m.published_at AS "publishedAt",
      COALESCE((SELECT jsonb_agg(jsonb_build_object('disciplineId',t.discipline_id,'disciplineName',d.name,
        'graduationId',t.graduation_id,'graduationName',level.name,'classId',t.class_id,'className',c.name)
        ORDER BY d.name,level.display_order,c.name) FROM platform.training_material_targets t
        JOIN platform.disciplines d ON d.organization_id=t.organization_id AND d.id=t.discipline_id
        JOIN platform.progression_levels level ON level.organization_id=t.organization_id AND level.discipline_id=t.discipline_id AND level.id=t.graduation_id
        LEFT JOIN platform.classes c ON c.organization_id=t.organization_id AND c.id=t.class_id
        WHERE t.organization_id=m.organization_id AND t.material_id=m.id),'[]'::jsonb) AS targets,
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id',a.id,'assetType',a.asset_type,'displayName',a.display_name,
        'revision',a.revision,'originalName',a.original_name,'mimeType',a.mime_type,'byteSize',a.byte_size,'displayOrder',a.display_order,
        'state',CASE WHEN a.asset_type='pdf' THEN a.pdf_scan_state WHEN a.video_media_id IS NULL THEN 'ready' ELSE video.state END,
        'scanErrorMessage',CASE a.pdf_scan_error_code
          WHEN 'malformed_pdf' THEN 'O arquivo está danificado ou não é um PDF válido.'
          WHEN 'unsupported_pdf_content' THEN 'Este PDF contém formulários, scripts ou anexos não aceitos.'
          WHEN 'encrypted_pdf' THEN 'PDFs protegidos por senha não podem ser verificados.'
          WHEN 'malware_detected' THEN 'A verificação encontrou conteúdo suspeito; o arquivo foi bloqueado.'
          WHEN 'scanner_unavailable' THEN 'O serviço de verificação está indisponível. Tente novamente mais tarde.'
          WHEN 'scanner_timeout' THEN 'A verificação excedeu o tempo limite. Tente novamente.'
          WHEN 'signature_database_stale' THEN 'As assinaturas do verificador estão desatualizadas. Tente novamente mais tarde.'
          WHEN 'storage_missing' THEN 'O arquivo armazenado não está disponível.'
          WHEN 'scan_internal' THEN 'Não foi possível verificar o arquivo. Tente novamente.' ELSE NULL END,
        'videoState',CASE WHEN a.video_media_id IS NULL THEN 'ready' ELSE video.state END,
        'durationSeconds',video.duration_seconds,'videoDuration',video.duration_seconds,'videoMediaId',a.video_media_id)
        ORDER BY a.display_order,a.created_at,a.id) FROM platform.training_material_assets a
        LEFT JOIN platform.video_media video ON video.organization_id=a.organization_id AND video.id=a.video_media_id
        WHERE a.organization_id=m.organization_id AND a.material_id=m.id AND a.removed_at IS NULL
          AND (${!publishedOnly} OR a.asset_type<>'pdf' OR a.pdf_scan_state='approved')),'[]'::jsonb) AS assets
      FROM platform.training_materials m JOIN platform.training_library_categories category
        ON category.organization_id=m.organization_id AND category.id=m.category_id
      WHERE m.organization_id=${organizationId} AND (${!publishedOnly} OR (m.state='published' AND category.active))
        AND (${filter.state ?? null}::text IS NULL OR m.state=${filter.state ?? null})
        AND (${filter.categoryId ?? null}::uuid IS NULL OR m.category_id=${filter.categoryId ?? null}::uuid)
        AND (${filter.id ?? null}::uuid IS NULL OR m.id=${filter.id ?? null}::uuid)
      ORDER BY m.display_order,m.title,m.id LIMIT 500`);
    return rows;
  }

  async eligibleTargets(organizationId: string, studentId: string, audience: "all" | "adult" | "child", targets: Target[]) {
    if (!targets.length) return [] as Target[];
    const requested = JSON.stringify(targets);
    const ageClause = audience === "all" ? sql`true` : audience === "adult"
      ? sql`s.date_of_birth <= ((now() AT TIME ZONE setting.timezone)::date-interval '18 years')::date`
      : sql`s.date_of_birth > ((now() AT TIME ZONE setting.timezone)::date-interval '18 years')::date`;
    const { rows } = await this.db.execute<Target>(sql`WITH requested AS (
        SELECT * FROM jsonb_to_recordset(${requested}::jsonb) AS x("disciplineId" uuid,"graduationId" uuid,"classId" uuid)
      ) SELECT DISTINCT r."disciplineId",r."graduationId",r."classId"
      FROM requested r JOIN platform.students s ON s.organization_id=${organizationId} AND s.id=${studentId} AND s.status='active'
      JOIN platform.school_settings setting ON setting.organization_id=s.organization_id
      JOIN platform.enrollments e ON e.organization_id=s.organization_id AND e.student_id=s.id
        AND e.discipline_id=r."disciplineId" AND e.status='active'
      JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id AND d.active
      JOIN platform.progression_current pc ON pc.organization_id=e.organization_id AND pc.student_id=s.id
        AND pc.discipline_id=e.discipline_id
      JOIN platform.progression_levels level ON level.organization_id=pc.organization_id AND level.discipline_id=pc.discipline_id AND level.id=pc.level_id AND level.active
        JOIN platform.progression_levels required_level ON required_level.organization_id=pc.organization_id
          AND required_level.discipline_id=pc.discipline_id AND required_level.id=r."graduationId" AND required_level.active
          AND (required_level.id=pc.level_id OR (required_level.official_position<level.official_position OR
            (required_level.official_position IS NULL AND level.official_position IS NULL AND required_level.display_order<level.display_order)))
      WHERE e.start_date <= (now() AT TIME ZONE setting.timezone)::date
        AND (e.end_date IS NULL OR e.end_date >= (now() AT TIME ZONE setting.timezone)::date) AND ${ageClause}
        AND (r."classId" IS NULL OR EXISTS (SELECT 1 FROM platform.enrollment_classes ec JOIN platform.classes c
          ON c.organization_id=ec.organization_id AND c.id=ec.class_id AND c.active
          WHERE ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.class_id=r."classId"
            AND ec.started_at<=now() AND (ec.ended_at IS NULL OR ec.ended_at>now())))
      ORDER BY r."disciplineId",r."graduationId",r."classId"`);
    return rows;
  }

  async eligibleTuitionTargets(organizationId: string, studentId: string, audience: "all" | "adult" | "child", targets: Target[]) {
    const settings = await this.settings(organizationId);
    if (!this.policy.canReleaseToStudents(settings.studentAccessEnabled, settings.policyConfigured)) return [] as Target[];
    const academic = await this.eligibleTargets(organizationId, studentId, audience, targets);
    const allowed: Target[] = [];
    for (const disciplineId of new Set(academic.map((target) => target.disciplineId))) {
      if ((await this.eligibility.evaluate(organizationId, studentId, disciplineId, settings)).allowed)
        allowed.push(...academic.filter((target) => target.disciplineId === disciplineId));
    }
    return allowed;
  }

  async listForStudent(organizationId: string, userId: string, studentId: string, academicAccess: boolean, materialId?:string) {
    if (!academicAccess) return { items: [] };
    const config = await this.settings(organizationId);
    if (!this.policy.canReleaseToStudents(config.studentAccessEnabled, config.policyConfigured)) return { items: [], available: false };
    const all = await this.materialRows(organizationId,true,{id:materialId});
    const {modalities}=await this.eligibility.previewStudent(organizationId,studentId,config);
    const allowed=new Set(modalities.filter(m=>m.allowed).map(m=>m.disciplineId));
    const eligible:MaterialRecord[]=[];
    const key=(target:Target)=>[target.disciplineId,target.graduationId,target.classId].join('/');
    const matches=new Map<string,Set<string>>();
    for(const audience of ["all","adult","child"] as const){
      const targets=all.filter(m=>m.audience===audience).flatMap(m=>m.targets).filter(t=>allowed.has(t.disciplineId));
      matches.set(audience,new Set((await this.eligibleTargets(organizationId,studentId,audience,targets)).map(key)));
    }
    for(const item of all){
      const targets=item.targets.filter(t=>matches.get(item.audience)?.has(key(t)));
      if(targets.length)eligible.push({...item,targets});
    }
    const {rows:positions}=await this.db.execute<{id:string;seconds:number}>(sql`
      SELECT asset_id AS id,position_seconds AS seconds FROM platform.training_playback
      WHERE organization_id=${organizationId} AND student_id=${studentId}`);
    const progress=new Map(positions.map(p=>[p.id,p.seconds]));
    const decisions=modalities.filter(m=>!m.allowed);
    const hasFinancialDetail=await this.canShowFinancialDetail(organizationId,userId,studentId);
    const {rows:levels}=modalities.length ? await this.db.execute(sql`SELECT l.id,l.name,l.color,l.discipline_id AS "disciplineId",
        l.display_order AS "displayOrder",NOT (l.id=current_level.id OR COALESCE(l.official_position<current_level.official_position,
          l.official_position IS NULL AND current_level.official_position IS NULL AND l.display_order<current_level.display_order)) AS locked,l.id=current_level.id AS current
      FROM platform.progression_current pc JOIN platform.progression_levels current_level ON current_level.organization_id=pc.organization_id
        AND current_level.discipline_id=pc.discipline_id AND current_level.id=pc.level_id AND current_level.active
      JOIN platform.progression_levels l ON l.organization_id=pc.organization_id AND l.discipline_id=pc.discipline_id AND l.active
      WHERE pc.organization_id=${organizationId} AND pc.student_id=${studentId}
        AND l.discipline_id IN (${sql.join(modalities.map(m=>sql`${m.disciplineId}::uuid`),sql`,`)})
      ORDER BY l.official_position,l.display_order`) : {rows:[]};
    const placements=eligible.length?(await this.db.execute<{id:string;version:number;document:boolean;event:string|null}>(sql`
      SELECT DISTINCT ON(p.material_id) p.material_id AS id,p.material_revision AS version,p.document,
       CASE WHEN e.state='published' AND EXISTS(SELECT 1 FROM platform.school_event_registrations r
         WHERE r.organization_id=p.organization_id AND r.event_id=e.id AND r.status='confirmed' AND r.student_id=${studentId}) THEN e.id END AS event
      FROM platform.material_placements p LEFT JOIN platform.school_events e ON e.organization_id=p.organization_id AND e.id=p.event_id
      WHERE p.organization_id=${organizationId} AND p.material_id IN (${sql.join(eligible.map(i=>sql`${i.id}::uuid`),sql`,`)})
      ORDER BY p.material_id,p.revision DESC`)).rows:[];
    const byId=new Map(placements.map(p=>[p.id,p]));
    return {available:true,levels,modalities:modalities.map(m=>({
      id:m.disciplineId,name:m.disciplineName,allowed:m.allowed,
      reason:m.allowed?null:!m.graduationName?"grade":!hasFinancialDetail?"restricted":
        ["overdue","partial_overdue","reversed_overdue"].includes(m.reasonCode)?"overdue":"unknown"
    })),items:eligible.map(item=>{
        const info=byId.get(item.id);
        return {...this.studentView(item,studentId,progress),...(info?.version===item.revision?{document:info.document,event:info.event}:{})};
      }),
      restriction: decisions.length || !modalities.length ? {
        message: modalities.length?"Alguns conteúdos estão temporariamente indisponíveis.":"Nenhuma matrícula ativa para consultar a biblioteca.",
        detail:hasFinancialDetail?decisions:undefined,financialLink:hasFinancialDetail?"/portal/financeiro/":undefined
      }:undefined};
  }

  async linkedEvent(org:string,id:string){
    const {rows:[last]}=await this.db.execute(sql`SELECT event_id FROM platform.material_placements WHERE organization_id=${org} AND material_id=${id} ORDER BY revision DESC LIMIT 1`);
    return last?.event_id??null;
  }
  async community(org:string,material:string){
    return feedback(this.db,org,material);
  }
  async moderate(org:string,material:string,actor:string,input:z.infer<typeof feedbackInput>){
    return this.db.transaction(tx=>manageFeedback(tx,org,material,actor,input));
  }
  async studentInteraction(org:string,material:string,student:string,user:string,input:z.infer<typeof studentInput>){
    await this.readForStudent(org,user,student,true,material);
    return this.db.transaction(tx=>interact(tx,org,material,student,input));
  }
  async referral(org:string,student:string,action:"get"|"create"|"revoke"){
    return this.db.transaction(tx=>referral(tx,org,student,action));
  }
  async studyList(org:string, student:string, kind:"routine"|"material", ids:string[]){
    if(!ids.length)return [];
    const {rows}=await this.db.execute(sql`SELECT resource_id AS id,saved,visited_at AS visited FROM platform.study_list
      WHERE organization_id=${org} AND student_id=${student} AND kind=${kind}
      AND resource_id IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)
      ORDER BY visited_at DESC NULLS LAST`);
    return rows;
  }

  async studyAction(org:string,student:string,kind:"material"|"routine",id:string,action:"visit"|"save"|"remove"){
    const {rows}=await this.db.execute(sql`INSERT INTO platform.study_list(organization_id,student_id,kind,resource_id,saved,visited_at)
      VALUES(${org},${student},${kind},${id},${action==="save"},CASE WHEN ${action==="visit"} THEN now() END)
      ON CONFLICT(organization_id,student_id,kind,resource_id) DO UPDATE SET
      saved=CASE WHEN ${action==="visit"} THEN study_list.saved ELSE excluded.saved END,
      visited_at=coalesce(excluded.visited_at,study_list.visited_at)
      RETURNING resource_id AS id,saved,visited_at AS visited`);
    return rows[0];
  }

  async savePlayback(org:string,student:string,material:string,asset:string,seconds:number){
    const item=await this.readForStudent(org,"",student,true,material);
    const video=item.assets.find(a=>a.id===asset && a.assetType==="video");
    if(!video?.durationSeconds)throw new NotFoundException("Vídeo não disponível.");
    const position=Math.min(seconds,video.durationSeconds);
    await this.db.execute(sql`INSERT INTO platform.training_playback(organization_id,student_id,asset_id,position_seconds)
      VALUES (${org},${student},${asset},${position}) ON CONFLICT(organization_id,student_id,asset_id)
      DO UPDATE SET position_seconds=excluded.position_seconds,updated_at=now()`);
    return {position};
  }

  async readForStudent(organizationId: string, userId: string, studentId: string, academicAccess: boolean, materialId: string) {
    const listing = await this.listForStudent(organizationId, userId, studentId, academicAccess,materialId);
    if (!listing.available) throw new NotFoundException("Conteúdo não encontrado.");
    const item = listing.items.find((entry) => entry.id === materialId);
    if (!item) throw new NotFoundException("Conteúdo não encontrado.");
    return item;
  }

  private async canShowFinancialDetail(organizationId: string, userId: string, studentId: string) {
    if (!userId) return false;
    const { rows: [student] } = await this.db.execute<{ adult: boolean }>(sql`SELECT
      date_of_birth <= ((now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${organizationId}),'America/Sao_Paulo'))::date - interval '18 years')::date AS adult
      FROM platform.students WHERE organization_id=${organizationId} AND id=${studentId}`);
    if (!student?.adult) return false;
    const { rows: [grant] } = await this.database.connections.core.db.execute<{ allowed: boolean }>(sql`SELECT EXISTS(
      SELECT 1 FROM platform.portal_access g WHERE g.organization_id=${organizationId} AND g.user_id=${userId}
        AND g.access_kind='student' AND g.student_id=${studentId} AND g.revoked_at IS NULL AND g.financial_access) AS allowed`);
    return Boolean(grant?.allowed);
  }

  private studentView(item: MaterialRecord, studentId: string, progress: Map<string,number>) {
    return { id: item.id, revision:item.revision, title: item.title, description: item.description, contentMarkdown: markdownSafePreview(item.contentMarkdown),
      category: item.categoryName, instructorName:item.instructorName,targets:item.targets,notifyStudents:item.notifyStudents,
      videoUnavailable:item.assets.some(a=>a.assetType==="video"&&a.videoState!=="ready"),displayOrder: item.displayOrder, assets: item.assets.filter((asset) => asset.assetType !== "video" || asset.videoState === "ready")
        .map((asset) => ({ id: asset.id, assetType: asset.assetType, displayName: asset.displayName, mimeType: asset.mimeType,
          durationSeconds:asset.videoDuration,position:progress.get(asset.id)??0,byteSize: Number(asset.byteSize), href: `/api/portal/training-library/${studentId}/materials/${item.id}/assets/${asset.id}/content`,
          thumbnailHref: asset.assetType === "image" || asset.assetType === "video"
            ? `/api/portal/training-library/${studentId}/materials/${item.id}/assets/${asset.id}/thumbnail` : null })) };
  }

  async assetData(organizationId: string, materialId: string, id: string) {
    const { rows: [row] } = await this.db.execute<{ id: string; materialId: string; assetType: "image" | "pdf" | "video";
      displayName: string; originalName: string; storageKey: string | null; thumbnailKey: string | null; videoMediaId: string | null;
      mimeType: string; byteSize: string | number; state: string | null; scanErrorCode: string | null }>(sql`SELECT a.id,a.material_id AS "materialId",a.asset_type AS "assetType",
        a.display_name AS "displayName",a.original_name AS "originalName",a.storage_key AS "storageKey",a.thumbnail_key AS "thumbnailKey",
        a.video_media_id AS "videoMediaId",a.mime_type AS "mimeType",a.byte_size AS "byteSize",
        CASE WHEN a.asset_type='pdf' THEN a.pdf_scan_state ELSE video.state END AS state,a.pdf_scan_error_code AS "scanErrorCode"
        FROM platform.training_material_assets a LEFT JOIN platform.video_media video
          ON video.organization_id=a.organization_id AND video.id=a.video_media_id
        WHERE a.organization_id=${organizationId} AND a.material_id=${materialId} AND a.id=${id} AND a.removed_at IS NULL`);
    if (!row) throw new NotFoundException("Arquivo não encontrado.");
    return row;
  }

  async uploadImage(organizationId: string, actor: string, materialId: string, name: string, originalName: string, input: Buffer) {
    if (input.length > MAX_IMAGE_BYTES) throw new BadRequestException("A imagem deve ter até 12 MiB.");
    const variants = await this.images.process(input);
    const main = variants.find((v) => v.name === "main"), thumb = variants.find((v) => v.name === "thumb");
    if (!main || !thumb) throw new BadRequestException("Não foi possível processar a imagem.");
    const prefix = randomUUID().replaceAll("-", "");
    const mainKey = `${prefix}-training-main.webp`, thumbKey = `${prefix}-training-thumb.webp`;
    await this.storage.write(mainKey, main.data);
    try { await this.storage.write(thumbKey, thumb.data); }
    catch (error) { await this.storage.delete(mainKey).catch(() => undefined); throw error; }
    try {
      const { rows: [row] } = await this.db.execute(sql`INSERT INTO platform.training_material_assets
        (organization_id,material_id,asset_type,display_name,original_name,storage_key,thumbnail_key,mime_type,byte_size,created_by)
        SELECT ${organizationId},m.id,'image',${name},${safeFilename(originalName)},${mainKey},${thumbKey},'image/webp',${main.data.length},${actor}
        FROM platform.training_materials m WHERE m.organization_id=${organizationId} AND m.id=${materialId} AND m.state='draft'
        RETURNING id,asset_type AS "assetType",display_name AS "displayName",mime_type AS "mimeType",byte_size AS "byteSize",revision`);
      if (!row) throw new ConflictException("Arquivos só podem ser adicionados a um rascunho.");
      return row;
    } catch (error) { await Promise.allSettled([this.storage.delete(mainKey), this.storage.delete(thumbKey)]); throw error; }
  }

  async uploadPdf(organizationId: string, actor: string, materialId: string, name: string, originalName: string, input: Buffer) {
    const maximum = 20 * 1024 * 1024;
    if (!input.length || input.length > maximum) throw new BadRequestException("O PDF deve ter até 20 MiB.");
    const head = input.subarray(0, Math.min(input.length, 1024)).toString("latin1");
    if (!/%PDF-(?:1\.[0-7]|2\.0)(?:\s|$)/.test(head)) throw new BadRequestException("O conteúdo não tem uma assinatura PDF reconhecida.");
    const key = `${randomUUID().replaceAll("-", "")}-training.pdf`;
    await this.storage.write(key, input);
    try {
      return await this.db.transaction(async (tx) => {
        const { rows: [material] } = await tx.execute(sql`SELECT id FROM platform.training_materials
          WHERE organization_id=${organizationId} AND id=${materialId} AND state='draft' FOR UPDATE`);
        if (!material) throw new ConflictException("Arquivos só podem ser adicionados a um rascunho.");
        const { rows: [row] } = await tx.execute(sql`INSERT INTO platform.training_material_assets
          (organization_id,material_id,asset_type,display_name,original_name,storage_key,mime_type,byte_size,created_by,pdf_scan_state)
          VALUES (${organizationId},${materialId},'pdf',${name},${safeFilename(originalName)},${key},'application/pdf',${input.length},${actor},'pending_scan')
          RETURNING id,asset_type AS "assetType",display_name AS "displayName",mime_type AS "mimeType",byte_size AS "byteSize",revision,
            pdf_scan_state AS state,pdf_scan_error_code AS "scanErrorCode"`);
        return row;
      });
    } catch (error) { await this.storage.delete(key).catch(() => undefined); throw error; }
  }

  async uploadVideo(organizationId: string, actor: string, materialId: string, name: string, originalName: string,
    input: NodeJS.ReadableStream) {
    const { rows: [material] } = await this.db.execute<{ title: string }>(sql`SELECT title FROM platform.training_materials
      WHERE organization_id=${organizationId} AND id=${materialId} AND state='draft'`);
    if (!material) throw new ConflictException("Vídeos só podem ser adicionados a um rascunho.");
    const video = await this.videos.upload("martial-arts", organizationId, actor, input as import("node:stream").Readable,
      { title: material.title, description: name, transcript: null }, false, undefined, undefined, "training_library");
    try {
      const { rows: [asset] } = await this.db.execute(sql`INSERT INTO platform.training_material_assets
        (organization_id,material_id,asset_type,display_name,original_name,video_media_id,mime_type,byte_size,created_by)
        VALUES (${organizationId},${materialId},'video',${name},${safeFilename(originalName)},${video.id},'video/mp4',${video.sourceBytes},${actor})
        RETURNING id,asset_type AS "assetType",display_name AS "displayName",mime_type AS "mimeType",byte_size AS "byteSize",revision`);
      return { ...asset, state: video.state };
    } catch (error) { await this.videos.removeTrainingVideo("martial-arts", organizationId, video.id, actor, Number(video.revision ?? 1)).catch(() => undefined); throw error; }
  }

  async removeAsset(organizationId: string, actor: string, materialId: string, id: string, revision: number) {
    const { rows: [row] } = await this.db.execute<{ assetType: "image" | "pdf" | "video"; storageKey: string | null;
      thumbnailKey: string | null; videoMediaId: string | null }>(sql`UPDATE platform.training_material_assets
      SET removed_at=now(),revision=revision+1,pdf_cleanup_pending=(asset_type='pdf')
      WHERE organization_id=${organizationId} AND material_id=${materialId} AND id=${id}
        AND revision=${revision} AND removed_at IS NULL AND EXISTS (SELECT 1 FROM platform.training_materials m WHERE m.organization_id=training_material_assets.organization_id AND m.id=training_material_assets.material_id AND m.state='draft')
      RETURNING asset_type AS "assetType",storage_key AS "storageKey",thumbnail_key AS "thumbnailKey",video_media_id AS "videoMediaId"`);
    if (!row) {
      const { rows: [removedPdf] } = await this.db.execute<{ cleanupPending: boolean }>(sql`SELECT pdf_cleanup_pending AS "cleanupPending"
        FROM platform.training_material_assets WHERE organization_id=${organizationId} AND material_id=${materialId}
          AND id=${id} AND asset_type='pdf' AND removed_at IS NOT NULL`);
      if (removedPdf) return { removed: true, cleanupPending: removedPdf.cleanupPending };
      throw new ConflictException("Arquivo indisponível ou o material não está em rascunho.");
    }
    if (row.assetType === "pdf") return { removed: true, cleanupPending: true };
    if (row.videoMediaId) {
      const { rows: [video] } = await this.db.execute<{ revision: number }>(sql`SELECT revision FROM platform.video_media
        WHERE organization_id=${organizationId} AND id=${row.videoMediaId} AND visibility='training_library'`);
      if (video) await this.videos.removeTrainingVideo("martial-arts", organizationId, row.videoMediaId, actor, Number(video.revision));
    } else {
      await Promise.all([row.storageKey, row.thumbnailKey].filter((key): key is string => Boolean(key))
        .map((key) => this.storage.delete(key).catch(() => undefined)));
    }
    return { removed: true, cleanupPending: false };
  }

  async studentAsset(organizationId: string, studentId: string, materialId: string, id: string,
    academicAccess: boolean, thumbnail: boolean, range?: string, userId = "") {
    const material = await this.readForStudent(organizationId, userId, studentId, academicAccess, materialId);
    const asset = await this.assetData(organizationId, materialId, id);
    if (!material.assets.some((item) => item.id === id)) throw new NotFoundException("Arquivo não encontrado.");
    return this.readAsset(organizationId, asset, thumbnail, range);
  }

  async adminAsset(organizationId: string, materialId: string, id: string, thumbnail: boolean, range?: string) {
    const asset = await this.assetData(organizationId, materialId, id);
    const [material] = await this.materialRows(organizationId, false, { id: materialId });
    if (!material) throw new NotFoundException("Material não encontrado.");
    return this.readAsset(organizationId, asset, thumbnail, range);
  }

  private async readAsset(organizationId: string, asset: Awaited<ReturnType<TrainingLibrary["assetData"]>>, thumbnail: boolean, range?: string) {
    if (asset.assetType === "video") {
      if (asset.state !== "ready" || !asset.videoMediaId) throw new NotFoundException("Vídeo indisponível.");
      return thumbnail
        ? this.videos.poster("martial-arts", organizationId, asset.videoMediaId, false, "training_library")
        : this.videos.playback("martial-arts", organizationId, asset.videoMediaId, range, false, "training_library");
    }
    if (asset.assetType === "pdf" && asset.state !== "approved") throw new NotFoundException("Arquivo não encontrado.");
    const key = thumbnail ? asset.thumbnailKey : asset.storageKey;
    if (!key || !await this.storage.exists(key)) throw new NotFoundException("Arquivo indisponível.");
    const size = await this.storage.size(key);
    const type = asset.assetType === "image" ? "image/webp" : "application/pdf";
    return { stream: await this.storage.read(key), length: size, type, filename: asset.originalName, assetType: asset.assetType };
  }
}
