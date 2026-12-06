import { ConflictException, HttpException, Inject, Injectable } from "@nestjs/common";
import { sql } from "@platform/database";
import type { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";
import { Enrollments } from "../enrollments/service.js";
import { Finance } from "../finance/service.js";
import { Progression } from "../progression/service.js";
import type { MartialTransaction } from "../database-types.js";
import { Students } from "./service.js";
import { importStudent, type importConfirmRequest } from "./imports.contracts.js";
import { agreementInput } from "../enrollments/contracts.js";

type ImportRecord = z.infer<typeof importStudent>;
type ConfirmRequest = z.infer<typeof importConfirmRequest>;
type ConfirmRow = ConfirmRequest["rows"][number];
type OptionScopes = { modalities: boolean; classes: boolean; graduations: boolean; plans: boolean };
export type StudentDuplicateCandidate = {
  id: string;
  fullName: string;
  preferredName: string | null;
  dateOfBirth: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  externalStudentIdentifier: string | null;
  enrollmentDate: string | null;
  status: string;
  revision: number;
  reasons: string[];
};
type Candidate = StudentDuplicateCandidate;

const updateFields = new Set(["fullName", "preferredName", "dateOfBirth", "phone", "email", "address", "externalStudentIdentifier", "enrollmentDate", "status"]);
const genericFailure = "Não foi possível importar esta linha. Revise as associações selecionadas e tente novamente.";

@Injectable()
export class StudentImports {
  private readonly requestTimes = new Map<string, number[]>();

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(Students) private readonly students: Students,
    @Inject(Enrollments) private readonly enrollments: Enrollments,
    @Inject(Finance) private readonly finance: Finance,
    @Inject(Progression) private readonly progression: Progression,
  ) {}

  private get db() { return this.database.connections.martialArts.db; }

  async findRegistrationCandidates(org: string, record: { fullName: string; dateOfBirth: string; phone: string | null; email: string | null }, tx?: MartialTransaction) {
    return this.findCandidates(org, {
      fullName: record.fullName,
      preferredName: null,
      dateOfBirth: record.dateOfBirth,
      phone: record.phone,
      email: record.email,
      address: null,
      externalStudentIdentifier: null,
      enrollmentDate: null,
      status: "active",
      modalities: [],
      guardian: null,
      membershipAgreement: null,
    }, tx);
  }

  enforceRate(actor: string, organizationId: string, action: "preview" | "confirm" | "history", limit: number) {
    const now = Date.now();
    const key = `${actor}:${organizationId}:${action}`;
    const recent = (this.requestTimes.get(key) ?? []).filter((time) => now - time < 60_000);
    if (recent.length >= limit) throw new HttpException("Muitas solicitações. Aguarde um minuto e tente novamente.", 429);
    recent.push(now);
    this.requestTimes.set(key, recent);
    if (this.requestTimes.size > 1000) {
      for (const [entry, times] of this.requestTimes) if (!times.some((time) => now - time < 60_000)) this.requestTimes.delete(entry);
    }
  }

  async options(org: string, scopes: OptionScopes) {
    const { rows: modalities } = scopes.modalities ? await this.db.execute(sql`
      SELECT d.id,d.slug,d.name FROM platform.disciplines d
      WHERE d.organization_id=${org} AND d.active
        AND (NOT EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id)
          OR EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id AND f.discipline_id=d.id))
      ORDER BY d.display_order,d.name,d.id LIMIT 100
    `) : { rows: [] };
    const { rows: classes } = scopes.classes ? await this.db.execute(sql`
      SELECT id,name,discipline_id AS "disciplineId",capacity FROM platform.classes
      WHERE organization_id=${org} AND active ORDER BY name,id LIMIT 500
    `) : { rows: [] };
    const { rows: graduations } = scopes.graduations ? await this.db.execute(sql`
      SELECT id,name,discipline_id AS "disciplineId",display_order AS "displayOrder" FROM platform.progression_levels
      WHERE organization_id=${org} AND active ORDER BY discipline_id,display_order,id LIMIT 1000
    `) : { rows: [] };
    const { rows: plans } = scopes.plans ? await this.db.execute(sql`
      SELECT p.id,p.name,p.price_cents::text AS "priceCents",p.interval_months AS "intervalMonths",
        ARRAY(SELECT l.discipline_id FROM platform.financial_plan_disciplines l
          WHERE l.organization_id=p.organization_id AND l.plan_id=p.id ORDER BY l.discipline_id) AS "disciplineIds"
      FROM platform.financial_plans p WHERE p.organization_id=${org} AND p.active AND p.archived_at IS NULL
      ORDER BY p.name,p.id LIMIT 500
    `) : { rows: [] };
    const agreementOptions = scopes.plans && scopes.classes && scopes.modalities
      ? await this.enrollments.agreementOptions(org, null)
      : { plans: [], slots: [] };
    return { modalities, classes, graduations, plans, membershipPlans: agreementOptions.plans, membershipSlots: agreementOptions.slots };
  }

  async preview(org: string, actor: string, rows: Array<{ rowKey: string; rowNumber: number; record: unknown }>) {
    const parsed = rows.map((row) => ({ ...row, parsed: importStudent.safeParse(row.record) }));
    const records = parsed.filter((row): row is typeof row & { parsed: { success: true; data: ImportRecord } } => row.parsed.success);
    const seen = new Map<string, number[]>();
    for (const row of records) {
      const record = row.parsed.data;
      const external = record.externalStudentIdentifier?.trim().toLocaleLowerCase("pt-BR");
      const identity = external ? `external:${external}` : `name:${normalizeName(record.fullName)}:${record.dateOfBirth}`;
      seen.set(identity, [...(seen.get(identity) ?? []), row.rowNumber]);
    }
    const duplicatesByRow = new Map<number, number[]>();
    for (const group of seen.values()) if (group.length > 1) for (const rowNumber of group) duplicatesByRow.set(rowNumber, group.filter((other) => other !== rowNumber));

    const results = [];
    for (const row of parsed) {
      if (!row.parsed.success) {
        results.push({ rowKey: row.rowKey, rowNumber: row.rowNumber, status: "invalid", issues: row.parsed.error.issues.map((issue) => issue.path[0] === "modalities" ? "Revise as modalidades e associações." : "Revise os campos mapeados."), candidates: [], candidatesTruncated: false, duplicateRows: duplicatesByRow.get(row.rowNumber) ?? [] });
        continue;
      }
      const record = row.parsed.data;
      const issues = await this.validateRelations(org, record);
      const candidates = await this.findCandidates(org, record);
      const duplicateRows = duplicatesByRow.get(row.rowNumber) ?? [];
      const exactIdentifier = candidates.some((candidate) => candidate.reasons.includes("externalStudentIdentifier"));
      const status = issues.length ? "invalid" : exactIdentifier ? "existing" : candidates.length || duplicateRows.length ? "possibleDuplicate" : "ready";
      results.push({ rowKey: row.rowKey, rowNumber: row.rowNumber, status, issues, candidates, candidatesTruncated: candidates.length === 6, duplicateRows });
    }
    return { rows: results, reviewedAt: new Date().toISOString() };
  }

  async confirm(org: string, actor: string, input: ConfirmRequest) {
    await this.beginBatch(org, input.batchId, actor, "import", input.sourceFormat);
    const results = [];
    for (const row of input.rows) {
      if (row.action === "skip") {
        results.push(await this.recordSkipped(org, input.batchId, actor, row));
        continue;
      }
      try {
        results.push(await this.importOne(org, actor, input.batchId, row));
      } catch (error) {
        const issue = error instanceof ConflictException ? safeMessage(error.message) : genericFailure;
        results.push(await this.recordFailure(org, input.batchId, row, issue));
      }
    }
    if (input.finalize) await this.db.execute(sql`UPDATE platform.student_admin_batches SET completed_at=now() WHERE organization_id=${org} AND id=${input.batchId} AND actor_id=${actor}`);
    const { rows: [summary] } = await this.db.execute(sql`
      SELECT count(*)::int AS total,
        count(*) FILTER (WHERE status='created')::int AS created,
        count(*) FILTER (WHERE status='updated')::int AS updated,
        count(*) FILTER (WHERE status='skipped')::int AS skipped,
        count(*) FILTER (WHERE status='failed')::int AS failed
      FROM platform.student_admin_batch_rows WHERE organization_id=${org} AND batch_id=${input.batchId}
    `);
    return { batchId: input.batchId, rows: results, summary };
  }

  async history(org: string, page: number) {
    const { rows } = await this.db.execute(sql`
      SELECT b.id AS "batchId",b.actor_id AS "actorId",b.source_format AS "sourceFormat",b.created_at AS "createdAt",b.completed_at AS "completedAt",
        count(r.row_key)::int AS total,
        count(*) FILTER (WHERE r.status='created')::int AS created,
        count(*) FILTER (WHERE r.status='updated')::int AS updated,
        count(*) FILTER (WHERE r.status='skipped')::int AS skipped,
        count(*) FILTER (WHERE r.status='failed')::int AS failed
      FROM platform.student_admin_batches b LEFT JOIN platform.student_admin_batch_rows r
        ON r.organization_id=b.organization_id AND r.batch_id=b.id
      WHERE b.organization_id=${org} AND b.kind='import'
      GROUP BY b.organization_id,b.id ORDER BY b.created_at DESC,b.id DESC LIMIT 21 OFFSET ${(page - 1) * 20}
    `);
    const items = rows.slice(0, 20);
    const actorIds = [...new Set(items.map((item) => String(item.actorId)))];
    const actors = actorIds.length
      ? (await this.database.connections.core.db.execute<{ id: string; name: string }>(sql`SELECT id,name FROM platform.users WHERE id IN (${sql.join(actorIds.map((id) => sql`${id}`), sql`, `)})`)).rows
      : [];
    const actorNames = new Map(actors.map((actor) => [actor.id, actor.name]));
    return { items: items.map((item) => ({ ...item, actorName: actorNames.get(String(item.actorId)) ?? "Usuário indisponível" })), hasNext: rows.length > 20, page };
  }

  private async validateRelations(org: string, record: ImportRecord, tx?: MartialTransaction) {
    const query = tx ?? this.db;
    const issues: string[] = [];
    const ids = record.modalities.map((item) => item.disciplineId);
    if (new Set(ids).size !== ids.length) issues.push("Modalidade repetida.");
    if (ids.length && record.status !== "active") issues.push("Só é possível criar matrículas para aluno com situação ativa.");
    if (record.membershipAgreement) {
      const agreement = record.membershipAgreement;
      if (record.modalities.some((item) => item.planId || item.classId)) issues.push("Contrato não pode ser combinado com plano ou turma legados por modalidade.");
      const configuredIds = agreement.modalities.map((item) => item.disciplineId);
      if (configuredIds.length !== ids.length || new Set(configuredIds).size !== configuredIds.length || configuredIds.some((id) => !ids.includes(id))) issues.push("As modalidades do contrato devem coincidir com as modalidades importadas.");
      const { rows: [plan] } = await query.execute(sql`SELECT revision,price_cents::text AS price,target_audience AS audience,
        extract(year FROM age(${agreement.startsOn}::date,${record.dateOfBirth}::date))::int AS age
        FROM platform.financial_plans WHERE organization_id=${org} AND id=${agreement.planId} AND active AND available_for_enrollment AND archived_at IS NULL`);
      if (!plan || Number(plan.revision) !== agreement.planRevision) issues.push("Plano indisponível ou alterado. Revise a linha.");
      if (plan && ((plan.audience === "adult" && Number(plan.age) < 18) || (plan.audience === "children" && Number(plan.age) >= 18))) issues.push("O plano não é destinado à idade do aluno na data de vigência.");
      if (plan && BigInt(String(plan.price)) !== BigInt(agreement.agreedCents) && !agreement.priceOverrideReason) issues.push("Informe o motivo do valor diferente do preço atual do plano.");
      if (plan && BigInt(String(plan.price)) === BigInt(agreement.agreedCents) && agreement.priceOverrideReason) issues.push("Remova o motivo de preço especial quando o valor for igual ao preço do plano.");
      const { rows: limits } = await query.execute(sql`SELECT discipline_id AS "disciplineId",weekly_lessons AS "weeklyLessons" FROM platform.financial_plan_disciplines WHERE organization_id=${org} AND plan_id=${agreement.planId}`);
      if (limits.length !== agreement.modalities.length || agreement.modalities.some((item) => !limits.some((limit) => limit.disciplineId === item.disciplineId && Number(limit.weeklyLessons) === item.weeklyLessons) || item.slots.length !== item.weeklyLessons)) issues.push("Modalidades ou quantidade semanal divergem da configuração atual do plano.");
      const slots = agreement.modalities.flatMap((item) => item.slots.map((slot) => ({ ...slot, disciplineId: item.disciplineId })));
      if (new Set(slots.map((slot) => slot.weeklySessionId)).size !== slots.length) issues.push("Horário repetido no contrato.");
      for (const slot of slots) {
        const { rows: [current] } = await query.execute(sql`SELECT c.revision,c.min_age AS "minAge",c.max_age AS "maxAge" FROM platform.class_weekly_sessions w JOIN platform.classes c ON c.organization_id=w.organization_id AND c.id=w.class_id
          WHERE w.organization_id=${org} AND w.id=${slot.weeklySessionId} AND c.discipline_id=${slot.disciplineId} AND c.active`);
        if (!current || Number(current.revision) !== slot.classRevision || (plan && ((current.minAge !== null && Number(plan.age) < Number(current.minAge)) || (current.maxAge !== null && Number(plan.age) > Number(current.maxAge))))) issues.push("Horário indisponível, alterado ou incompatível com a idade.");
      }
    }
    for (const association of record.modalities) {
      const [discipline] = (await query.execute(sql`
        SELECT d.id FROM platform.disciplines d WHERE d.organization_id=${org} AND d.id=${association.disciplineId} AND d.active
          AND (NOT EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id)
            OR EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id AND f.discipline_id=d.id))
      `)).rows;
      if (!discipline) { issues.push("Modalidade não permitida ou inativa."); continue; }
      if (association.classId) {
        const [klass] = (await query.execute(sql`SELECT id FROM platform.classes WHERE organization_id=${org} AND id=${association.classId} AND discipline_id=${association.disciplineId} AND active`)).rows;
        if (!klass) issues.push("Turma inválida para a modalidade selecionada.");
      }
      if (association.levelId) {
        const [level] = (await query.execute(sql`SELECT id FROM platform.progression_levels WHERE organization_id=${org} AND id=${association.levelId} AND discipline_id=${association.disciplineId} AND active`)).rows;
        if (!level || !association.graduationDate) issues.push("Graduação ou data histórica inválida para a modalidade.");
      } else if (association.graduationDate) issues.push("Selecione um nível para registrar a graduação histórica.");
      if (association.planId) {
        if (!association.planStartsOn || !association.dueDay) issues.push("Plano existente precisa de início e dia de vencimento explícitos.");
        const [plan] = (await query.execute(sql`SELECT id FROM platform.financial_plans WHERE organization_id=${org} AND id=${association.planId} AND active AND archived_at IS NULL`)).rows;
        if (!plan) issues.push("Plano financeiro inexistente, inativo ou arquivado.");
      } else if (association.agreedCents !== null || association.planStartsOn !== null || association.dueDay !== null) {
        issues.push("Preço e vencimento só podem ser informados com um plano existente.");
      }
    }
    return [...new Set(issues)];
  }

  private async findCandidates(org: string, record: ImportRecord, tx?: MartialTransaction): Promise<Candidate[]> {
    const query = tx ?? this.db;
    const external = record.externalStudentIdentifier?.trim() || null;
    const phone = record.phone;
    const email = record.email?.toLocaleLowerCase("pt-BR") ?? null;
    const { rows } = await query.execute(sql`
      SELECT id,full_name AS "fullName",preferred_name AS "preferredName",date_of_birth::text AS "dateOfBirth",
        phone,email,address,external_student_identifier AS "externalStudentIdentifier",
        enrollment_date::text AS "enrollmentDate",status,revision
      FROM platform.students WHERE organization_id=${org} AND (
        (${external}::text IS NOT NULL AND lower(btrim(external_student_identifier))=lower(btrim(${external}::text)))
        OR (lower(btrim(full_name))=lower(btrim(${record.fullName})) AND date_of_birth=${record.dateOfBirth}::date)
        OR (${phone}::text IS NOT NULL AND phone=${phone})
        OR (${email}::text IS NOT NULL AND lower(email)=lower(${email}))
      ) ORDER BY full_name,id LIMIT 6
    `);
    return rows.map((row) => ({
      ...row,
      reasons: [
        ...(external && normalizeName(row.externalStudentIdentifier) === normalizeName(external) ? ["externalStudentIdentifier"] : []),
        ...(normalizeName(row.fullName) === normalizeName(record.fullName) && String(row.dateOfBirth).slice(0, 10) === record.dateOfBirth ? ["nameAndBirthDate"] : []),
        ...(phone && row.phone === phone ? ["phone"] : []),
        ...(email && String(row.email ?? "").toLocaleLowerCase("pt-BR") === email ? ["email"] : []),
      ],
    })) as Candidate[];
  }

  private async beginBatch(org: string, batchId: string, actor: string, kind: "import", sourceFormat: "xlsx" | "csv") {
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`INSERT INTO platform.student_admin_batches (organization_id,id,actor_id,kind,source_format) VALUES (${org},${batchId},${actor},${kind},${sourceFormat}) ON CONFLICT (organization_id,id) DO NOTHING`);
      const { rows: [batch] } = await tx.execute(sql`SELECT actor_id AS actor,kind,source_format AS format FROM platform.student_admin_batches WHERE organization_id=${org} AND id=${batchId} FOR UPDATE`);
      if (!batch || batch.actor !== actor || batch.kind !== kind || batch.format !== sourceFormat) throw new ConflictException("Lote inexistente ou não autorizado.");
    });
  }

  private async importOne(org: string, actor: string, batchId: string, row: ConfirmRow) {
    if (!row.record) throw new ConflictException("Revise a linha antes de importar.");
    const record = importStudent.parse(row.record);
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org + (record.externalStudentIdentifier ?? normalizeName(record.fullName) + record.dateOfBirth)}, 1017))`);
      const { rows: [currentRow] } = await tx.execute(sql`SELECT status,student_id AS "studentId",row_number AS "rowNumber" FROM platform.student_admin_batch_rows WHERE organization_id=${org} AND batch_id=${batchId} AND row_key=${row.rowKey} FOR UPDATE`);
      if (currentRow && Number(currentRow.rowNumber) !== row.rowNumber) throw new ConflictException("A identificação desta linha mudou.");
      if (currentRow && currentRow.status !== "failed") return { rowKey: row.rowKey, rowNumber: row.rowNumber, status: currentRow.status, studentId: currentRow.studentId, issue: null };
      const { rows: [batch] } = await tx.execute(sql`SELECT completed_at AS completed FROM platform.student_admin_batches WHERE organization_id=${org} AND id=${batchId} AND actor_id=${actor}`);
      if (!batch) throw new ConflictException("Lote inexistente ou não autorizado.");
      if (batch.completed && !currentRow) throw new ConflictException("O lote já foi finalizado.");
      const { rows: [locked] } = await tx.execute(sql`INSERT INTO platform.student_admin_batch_rows (organization_id,batch_id,row_key,row_number,status,issue) VALUES (${org},${batchId},${row.rowKey},${row.rowNumber},'failed','') ON CONFLICT (organization_id,batch_id,row_key) DO UPDATE SET attempts=platform.student_admin_batch_rows.attempts+1,issue='' RETURNING status`);
      if (locked.status !== "failed") throw new ConflictException("Esta linha já foi processada.");
      const issues = await this.validateRelations(org, record, tx);
      if (issues.length) throw new ConflictException(issues[0]);
      let studentId: string;
      if (row.action === "update") {
        if (record.modalities.length || record.guardian || record.membershipAgreement) throw new ConflictException("Associações e responsáveis exigem revisão em operação separada para um cadastro existente.");
        studentId = await this.updateExisting(tx, org, actor, row, record);
      } else {
        const candidates = await this.findCandidates(org, record, tx);
        const exactIdentifier = candidates.some((candidate) => candidate.reasons.includes("externalStudentIdentifier"));
        const reviewed = new Set(row.reviewedCandidateIds);
        const unreviewedIds = candidates.filter((candidate) => !reviewed.has(candidate.id)).map((candidate) => candidate.id);
        const batchCreatedIds = unreviewedIds.length ? new Set((await tx.execute(sql`
          SELECT student_id AS id FROM platform.student_admin_batch_rows
          WHERE organization_id=${org} AND batch_id=${batchId} AND status='created'
            AND student_id IN (${sql.join(unreviewedIds.map((id) => sql`${id}`), sql`, `)})
        `)).rows.map((candidate) => String(candidate.id))) : new Set<string>();
        const newUnreviewedMatch = candidates.some((candidate) => !reviewed.has(candidate.id) && (
          !batchCreatedIds.has(candidate.id) || candidate.reasons.includes("externalStudentIdentifier") || candidate.reasons.includes("nameAndBirthDate")
        ));
        const reviewedMatches = candidates.filter((candidate) => reviewed.has(candidate.id));
        if (exactIdentifier || candidates.length >= 6 || newUnreviewedMatch || (reviewedMatches.length && !row.allowPotentialDuplicate)) {
          throw new ConflictException("Há um cadastro que não estava confirmado na revisão. Valide novamente as duplicidades.");
        }
        if (row.action !== "create") throw new ConflictException("Ação de importação inválida.");
        const created = await this.students.saveInTransaction(tx, org, null, actor, {
          revision: 0,
          fullName: record.fullName,
          preferredName: record.preferredName,
          dateOfBirth: record.dateOfBirth,
          phone: record.phone,
          email: record.email,
          address: record.address,
          externalStudentIdentifier: record.externalStudentIdentifier,
          enrollmentDate: record.enrollmentDate,
          status: record.status,
        });
        studentId = created.id;
        await this.applyRelatedRecords(tx, org, actor, studentId, record);
      }
      const finalStatus = row.action === "update" ? "updated" : "created";
      await tx.execute(sql`UPDATE platform.student_admin_batch_rows SET status=${finalStatus},issue=NULL,student_id=${studentId},updated_at=now() WHERE organization_id=${org} AND batch_id=${batchId} AND row_key=${row.rowKey}`);
      return { rowKey: row.rowKey, rowNumber: row.rowNumber, status: finalStatus, studentId, issue: null };
    });
  }

  private async updateExisting(tx: MartialTransaction, org: string, actor: string, row: ConfirmRow, record: ImportRecord) {
    if (!row.existingStudentId || !row.expectedRevision || row.updateFields.length === 0 || row.updateFields.some((field) => !updateFields.has(field))) {
      throw new ConflictException("Selecione um cadastro e os campos que foram revisados.");
    }
    const { rows: [current] } = await tx.execute(sql`
      SELECT id,full_name AS "fullName",preferred_name AS "preferredName",date_of_birth::text AS "dateOfBirth",phone,email,address,
        external_student_identifier AS "externalStudentIdentifier",enrollment_date::text AS "enrollmentDate",
        status,revision FROM platform.students WHERE organization_id=${org} AND id=${row.existingStudentId} FOR UPDATE
    `);
    if (!current || Number(current.revision) !== row.expectedRevision) throw new ConflictException("Cadastro existente ausente ou alterado. Faça a revisão novamente.");
    const candidates = await this.findCandidates(org, record, tx);
    if (!candidates.some((candidate) => candidate.id === row.existingStudentId)) throw new ConflictException("O cadastro selecionado não corresponde à revisão atual.");
    const merged = { ...current } as Record<string, unknown>;
    for (const field of row.updateFields) merged[field] = record[field as keyof ImportRecord];
    return (await this.students.saveInTransaction(tx, org, row.existingStudentId, actor, {
      revision: Number(current.revision),
      fullName: String(merged.fullName),
      preferredName: (merged.preferredName as string | null) ?? null,
      dateOfBirth: String(merged.dateOfBirth).slice(0, 10),
      phone: (merged.phone as string | null) ?? null,
      email: (merged.email as string | null) ?? null,
      address: (merged.address as string | null) ?? null,
      externalStudentIdentifier: (merged.externalStudentIdentifier as string | null) ?? null,
      enrollmentDate: (merged.enrollmentDate as string | null) ?? null,
      status: merged.status as "active" | "inactive" | "suspended" | "former",
    })).id;
  }

  private async applyRelatedRecords(tx: MartialTransaction, org: string, actor: string, studentId: string, record: ImportRecord) {
    if (record.guardian) {
      const guardian = await this.students.saveGuardianInTransaction(tx, org, null, actor, {
        revision: 0, name: record.guardian.name, phone: record.guardian.phone, email: record.guardian.email,
      });
      await this.students.linkInTransaction(tx, org, studentId, actor, {
        guardianId: guardian.id, relationship: record.guardian.relationship, authorizedContact: false,
        responsiblePayer: record.guardian.responsiblePayer,
      });
    }
    const createdEnrollments = new Map<string, { id: string; revision: number }>();
    for (const association of record.modalities) {
      const enrollment = await this.enrollments.saveInTransaction(tx, org, null, actor, {
        revision: 0, studentId, disciplineId: association.disciplineId, startDate: association.enrollmentDate,
        endDate: null, status: "active", observations: null, classIds: association.classId ? [association.classId] : [],
      });
      createdEnrollments.set(association.disciplineId, { id: enrollment.id, revision: Number(enrollment.revision) });
      if (association.levelId && association.graduationDate) {
        await this.progression.promoteInTransaction(tx, org, actor, {
          revision: 0, studentId, disciplineId: association.disciplineId, newLevelId: association.levelId,
          promotionDate: association.graduationDate, instructorId: null, examId: null, examResult: null,
          notes: "Graduação informada como histórico na importação; não representa exame ou graduação realizada por esta importação.",
          eventType: "initial",
        });
      }
      if (association.planId) {
        const [plan] = (await tx.execute(sql`SELECT price_cents::text AS price FROM platform.financial_plans WHERE organization_id=${org} AND id=${association.planId} AND active AND archived_at IS NULL FOR SHARE`)).rows;
        if (!plan || !association.planStartsOn || !association.dueDay) throw new ConflictException("Plano financeiro indisponível ou sem parâmetros revisados.");
        const agreed = association.agreedCents === null ? plan.price : association.agreedCents;
        const agreedCents = Number(BigInt(String(agreed)));
        if (!Number.isSafeInteger(agreedCents)) throw new ConflictException("Valor financeiro inválido.");
        await this.finance.assignInTransaction(tx, org, actor, {
          studentId, planId: association.planId, agreedCents, startsOn: association.planStartsOn,
          endsOn: null, dueDay: association.dueDay,
        });
      }
    }
    if (record.membershipAgreement) {
      const { modalities, ...terms } = record.membershipAgreement;
      const agreement = agreementInput.safeParse({ ...terms, studentId, replacesStudentPlan: null,
        modalities: modalities.map(({ disciplineId, slots }) => ({ disciplineId, slots, enrollmentId: createdEnrollments.get(disciplineId)?.id ?? null, enrollmentRevision: createdEnrollments.get(disciplineId)?.revision ?? null })) });
      if (!agreement.success) throw new ConflictException("Revise os dados do contrato importado.");
      await this.enrollments.createAgreementInTransaction(tx, org, actor, agreement.data);
    }
  }

  private async recordSkipped(org: string, batchId: string, actor: string, row: ConfirmRow) {
    return this.db.transaction(async (tx) => {
      const { rows: [batch] } = await tx.execute(sql`SELECT completed_at AS completed FROM platform.student_admin_batches WHERE organization_id=${org} AND id=${batchId} AND actor_id=${actor} FOR UPDATE`);
      if (!batch) throw new ConflictException("Lote inexistente ou não autorizado.");
      const { rows: [existing] } = await tx.execute(sql`SELECT status,row_number AS "rowNumber",student_id AS "studentId",issue FROM platform.student_admin_batch_rows WHERE organization_id=${org} AND batch_id=${batchId} AND row_key=${row.rowKey} FOR UPDATE`);
      if (existing && Number(existing.rowNumber) !== row.rowNumber) throw new ConflictException("A identificação desta linha mudou.");
      if (existing && existing.status !== "failed") return { rowKey: row.rowKey, rowNumber: row.rowNumber, status: existing.status, studentId: existing.studentId, issue: existing.issue };
      if (batch.completed && !existing) throw new ConflictException("O lote já foi finalizado.");
      const { rows: [result] } = await tx.execute(sql`
        INSERT INTO platform.student_admin_batch_rows (organization_id,batch_id,row_key,row_number,status,issue)
        VALUES (${org},${batchId},${row.rowKey},${row.rowNumber},'skipped',NULL)
        ON CONFLICT (organization_id,batch_id,row_key) DO UPDATE SET
          status='skipped',issue=NULL,attempts=platform.student_admin_batch_rows.attempts+1,updated_at=now()
        RETURNING status,student_id AS "studentId",issue
      `);
      return { rowKey: row.rowKey, rowNumber: row.rowNumber, status: result.status, studentId: result.studentId, issue: result.issue };
    });
  }

  private async recordFailure(org: string, batchId: string, row: ConfirmRow, issue: string) {
    return this.db.transaction(async (tx) => {
      const { rows: [result] } = await tx.execute(sql`
        INSERT INTO platform.student_admin_batch_rows (organization_id,batch_id,row_key,row_number,status,issue)
        VALUES (${org},${batchId},${row.rowKey},${row.rowNumber},'failed',${issue})
        ON CONFLICT (organization_id,batch_id,row_key) DO UPDATE SET status='failed',issue=${issue},attempts=platform.student_admin_batch_rows.attempts+1,updated_at=now()
        WHERE platform.student_admin_batch_rows.status='failed'
        RETURNING status,student_id AS "studentId",issue
      `);
      return { rowKey: row.rowKey, rowNumber: row.rowNumber, status: result?.status ?? "failed", studentId: result?.studentId ?? null, issue: result?.issue ?? "Esta linha já foi concluída." };
    });
  }
}

function normalizeName(value: unknown) {
  return String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, " ");
}

function safeMessage(message: string) {
  const allowed = new Set([
    "Já existe matrícula ativa ou suspensa nesta modalidade.",
    "A turma atingiu a capacidade.",
    "Turma indisponível para esta modalidade.",
    "O aluno precisa de uma matrícula ativa nesta modalidade.",
    "O aluno e sua matrícula precisam estar ativos.",
  ]);
  return allowed.has(message) ? message : genericFailure;
}
