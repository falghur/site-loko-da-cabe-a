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
  title: z.string().trim().min(1).max(160), description: z.string().trim().max(1000).default(""),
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
  id: string; title: string; description: string; contentMarkdown: string; categoryId: string; categoryName: string;
  audience: string; state: string; displayOrder: number; revision: number; createdAt: Date; updatedAt: Date;
  publishedAt: Date | null; targets: Target[]; assets: Array<{ id: string; assetType: "image" | "pdf" | "video"; displayName: string;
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
    return { categories: categories.rows, disciplines: disciplines.rows, graduations: graduations.rows, classes: classes.rows,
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

  async changeState(organizationId: string, actor: string, id: string, revision: number, action: "publish" | "unpublish" | "archive") {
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
      const { rows: [row] } = await tx.execute(sql`UPDATE platform.training_materials SET state=${next},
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
          JOIN platform.progression_current pc ON pc.organization_id=e.organization_id AND pc.student_id=e.student_id AND pc.discipline_id=e.discipline_id AND pc.level_id=r."graduationId"
          JOIN platform.progression_levels pl ON pl.organization_id=pc.organization_id AND pl.discipline_id=pc.discipline_id AND pl.id=pc.level_id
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
        'originalName',a.original_name,'mimeType',a.mime_type,'byteSize',a.byte_size,'displayOrder',a.display_order,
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
        ORDER BY a.display_order,a.id) FROM platform.training_material_assets a
        LEFT JOIN platform.video_media video ON video.organization_id=a.organization_id AND video.id=a.video_media_id
        WHERE a.organization_id=m.organization_id AND a.material_id=m.id AND a.removed_at IS NULL
          AND (${!publishedOnly} OR a.asset_type<>'pdf' OR a.pdf_scan_state='approved')),'[]'::jsonb) AS assets
      FROM platform.training_materials m JOIN platform.training_library_categories category
        ON category.organization_id=m.organization_id AND category.id=m.category_id
      WHERE m.organization_id=${organizationId} AND (${!publishedOnly} OR m.state='published')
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
        AND pc.discipline_id=e.discipline_id AND pc.level_id=r."graduationId"
      JOIN platform.progression_levels level ON level.organization_id=pc.organization_id AND level.discipline_id=pc.discipline_id AND level.id=pc.level_id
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

  async listForStudent(organizationId: string, userId: string, studentId: string, academicAccess: boolean) {
    if (!academicAccess) return { items: [] };
    const config = await this.settings(organizationId);
    if (!this.policy.canReleaseToStudents(config.studentAccessEnabled, config.policyConfigured)) return { items: [], available: false };
    const all = await this.materialRows(organizationId, true);
    const eligible: MaterialRecord[] = [];
    const decisions: TuitionDecision[] = [];
    for (const material of all) {
      const targets = await this.eligibleTargets(organizationId, studentId, material.audience as "all" | "adult" | "child", material.targets);
      for (const disciplineId of new Set(targets.map((target) => target.disciplineId))) {
        const decision = await this.eligibility.evaluate(organizationId, studentId, disciplineId, config);
        if (decision.allowed) { eligible.push(material); break; }
        decisions.push(decision);
      }
    }
    const hasFinancialDetail = await this.canShowFinancialDetail(organizationId, userId, studentId);
    return { available: true, items: eligible.map((item) => this.studentView(item, studentId)),
      restriction: eligible.length ? undefined : { message: "Ainda não há conteúdos disponíveis para este aluno.",
        detail: hasFinancialDetail ? decisions : undefined, financialLink: hasFinancialDetail ? "/portal/financeiro/" : undefined } };
  }

  async readForStudent(organizationId: string, userId: string, studentId: string, academicAccess: boolean, materialId: string) {
    const listing = await this.listForStudent(organizationId, userId, studentId, academicAccess);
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

  private studentView(item: MaterialRecord, studentId: string) {
    return { id: item.id, title: item.title, description: item.description, contentMarkdown: markdownSafePreview(item.contentMarkdown),
      category: item.categoryName, displayOrder: item.displayOrder, assets: item.assets.filter((asset) => asset.assetType !== "video" || asset.videoState === "ready")
        .map((asset) => ({ id: asset.id, assetType: asset.assetType, displayName: asset.displayName, mimeType: asset.mimeType,
          byteSize: Number(asset.byteSize), href: `/api/portal/training-library/${studentId}/materials/${item.id}/assets/${asset.id}/content`,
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
