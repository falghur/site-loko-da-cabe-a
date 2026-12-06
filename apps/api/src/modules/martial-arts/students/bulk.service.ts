import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { sql } from "@platform/database";
import type { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";
import { Enrollments } from "../enrollments/service.js";
import { Finance } from "../finance/service.js";
import type { MartialTransaction } from "../database-types.js";
import type { bulkExecuteRequest, bulkOperation, exportPreviewRequest, exportRequest } from "./imports.contracts.js";

type BulkPreview = z.infer<typeof bulkOperation>;
type BulkExecute = z.infer<typeof bulkExecuteRequest>;
type ExportInput = z.infer<typeof exportRequest>;
type ExportPreviewInput = z.infer<typeof exportPreviewRequest>;
type OperationKind = "bulk_modality" | "bulk_class" | "bulk_plan";
type StudentRecord = { id: string; fullName: string; preferredName: string | null; dateOfBirth: string; phone: string | null; email: string | null; address: string | null; externalStudentIdentifier: string | null; enrollmentDate: string | null; status: "active" | "inactive" | "suspended" | "former" };
const genericFailure = "Operação não aplicada. Revise os conflitos e tente novamente.";

@Injectable()
export class StudentBulkOperations {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(Enrollments) private readonly enrollments: Enrollments,
    @Inject(Finance) private readonly finance: Finance,
  ) {}

  private get db() { return this.database.connections.martialArts.db; }

  async preview(org: string, input: BulkPreview) {
    const students = await this.getSelectedStudents(org, input.studentIds);
    if (students.length !== input.studentIds.length) throw new ConflictException("Um ou mais alunos não pertencem a esta organização.");
    const reasons = new Map<string, string>();
    let classCapacity: number | null = null;
    let classCurrentCount = 0;
    let classId: string | null = null;
    if (input.operation === "modality") {
      const [discipline] = (await this.db.execute(sql`
        SELECT d.id FROM platform.disciplines d WHERE d.organization_id=${org} AND d.id=${input.disciplineId} AND d.active
          AND (NOT EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id)
            OR EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id AND f.discipline_id=d.id))
      `)).rows;
      if (!discipline) throw new ConflictException("Modalidade não permitida ou inativa.");
      if (input.classId) {
        const [klass] = (await this.db.execute(sql`SELECT id,discipline_id AS "disciplineId",capacity FROM platform.classes WHERE organization_id=${org} AND id=${input.classId} AND active`)).rows;
        if (!klass || klass.disciplineId !== input.disciplineId) throw new ConflictException("Turma indisponível para esta modalidade.");
        classCapacity = klass.capacity === null ? null : Number(klass.capacity); classId = input.classId;
        const [count] = (await this.db.execute(sql`SELECT count(*)::int AS total FROM platform.enrollment_classes ec JOIN platform.enrollments e ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id WHERE ec.organization_id=${org} AND ec.class_id=${input.classId} AND ec.ended_at IS NULL AND e.status IN ('active','suspended')`)).rows;
        classCurrentCount = Number(count.total);
      }
      for (const student of students) {
        if (student.status !== "active") reasons.set(student.id, "O aluno precisa estar ativo para receber uma nova matrícula.");
        const [existing] = (await this.db.execute(sql`SELECT id FROM platform.enrollments WHERE organization_id=${org} AND student_id=${student.id} AND discipline_id=${input.disciplineId} AND status IN ('active','suspended') LIMIT 1`)).rows;
        if (existing) reasons.set(student.id, "Já existe matrícula ativa ou suspensa nesta modalidade.");
      }
    } else if (input.operation === "class") {
      const [klass] = (await this.db.execute(sql`SELECT id,discipline_id AS "disciplineId",capacity FROM platform.classes WHERE organization_id=${org} AND id=${input.classId} AND active`)).rows;
      if (!klass) throw new ConflictException("Turma inexistente ou inativa.");
      classId = input.classId; classCapacity = klass.capacity === null ? null : Number(klass.capacity);
      const [count] = (await this.db.execute(sql`SELECT count(*)::int AS total FROM platform.enrollment_classes ec JOIN platform.enrollments e ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id WHERE ec.organization_id=${org} AND ec.class_id=${input.classId} AND ec.ended_at IS NULL AND e.status IN ('active','suspended')`)).rows;
      classCurrentCount = Number(count.total);
      for (const student of students) {
        if (student.status !== "active") reasons.set(student.id, "O aluno precisa estar ativo para entrar em uma turma.");
        const [enrollment] = (await this.db.execute(sql`SELECT e.id,e.status FROM platform.enrollments e WHERE e.organization_id=${org} AND e.student_id=${student.id} AND e.discipline_id=${klass.disciplineId} AND e.status IN ('active','suspended') LIMIT 1`)).rows;
        if (!enrollment) { reasons.set(student.id, "Não há matrícula ativa nesta modalidade."); continue; }
        if (enrollment.status !== "active") reasons.set(student.id, "A matrícula precisa estar ativa.");
        const [membership] = (await this.db.execute(sql`SELECT 1 FROM platform.enrollment_classes WHERE organization_id=${org} AND enrollment_id=${enrollment.id} AND class_id=${input.classId} AND ended_at IS NULL`)).rows;
        if (membership) reasons.set(student.id, "O aluno já está vinculado a esta turma.");
      }
    } else {
      const [plan] = (await this.db.execute(sql`SELECT id FROM platform.financial_plans WHERE organization_id=${org} AND id=${input.planId} AND active AND archived_at IS NULL`)).rows;
      if (!plan) throw new ConflictException("Plano inexistente, inativo ou arquivado.");
      for (const student of students) {
        const [existing] = (await this.db.execute(sql`SELECT 1 FROM platform.student_plans WHERE organization_id=${org} AND student_id=${student.id} AND plan_id=${input.planId} AND active LIMIT 1`)).rows;
        if (existing) reasons.set(student.id, "Este aluno já tem uma atribuição ativa para o plano.");
      }
    }

    let remainingCapacity = classCapacity === null ? null : Math.max(0, classCapacity - classCurrentCount);
    const results = students.map((student) => {
      let reason = reasons.get(student.id) ?? null;
      if (!reason && remainingCapacity !== null) {
        if (remainingCapacity <= 0) reason = "A turma não tem vagas disponíveis para todos os alunos selecionados.";
        else remainingCapacity -= 1;
      }
      return { studentId: student.id, fullName: student.fullName, ready: reason === null, reason };
    });
    return { operation: input.operation, total: results.length, eligible: results.filter((item) => item.ready).length, conflicts: results.filter((item) => !item.ready).length, rows: results };
  }

  async execute(org: string, actor: string, input: BulkExecute) {
    const preview = await this.preview(org, input);
    const kind: OperationKind = input.operation === "modality" ? "bulk_modality" : input.operation === "class" ? "bulk_class" : "bulk_plan";
    await this.beginBatch(org, input.batchId, actor, kind);
    const rows = [];
    for (const [index, studentId] of input.studentIds.entries()) {
      try {
        rows.push(await this.applyOne(org, actor, input.batchId, `student:${studentId}`, index + 1, studentId, input));
      } catch (error) {
        const issue = error instanceof ConflictException ? safeMessage(error.message) : genericFailure;
        rows.push(await this.recordFailure(org, input.batchId, `student:${studentId}`, index + 1, issue));
      }
    }
    await this.db.execute(sql`UPDATE platform.student_admin_batches SET completed_at=now() WHERE organization_id=${org} AND id=${input.batchId} AND actor_id=${actor}`);
    return { batchId: input.batchId, operation: input.operation, preview, rows };
  }

  async previewExport(org: string, input: ExportPreviewInput) {
    const students = await this.getSelectedStudents(org, input.studentIds);
    if (students.length !== input.studentIds.length) throw new ConflictException("Um ou mais alunos não pertencem a esta organização.");
    const extra = new Map<string, Record<string, string>>();
    for (const studentId of input.studentIds) {
      const values: Record<string, string> = {};
      if (input.fields.includes("modalities")) {
        const { rows } = await this.db.execute(sql`SELECT string_agg(DISTINCT d.name, '; ' ORDER BY d.name) AS value FROM platform.enrollments e JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id WHERE e.organization_id=${org} AND e.student_id=${studentId} AND e.status IN ('active','suspended')`);
        values.modalities = String(rows[0]?.value ?? "");
      }
      if (input.fields.includes("classes")) {
        const { rows } = await this.db.execute(sql`SELECT string_agg(DISTINCT c.name, '; ' ORDER BY c.name) AS value FROM platform.enrollment_classes ec JOIN platform.enrollments e ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id JOIN platform.classes c ON c.organization_id=ec.organization_id AND c.id=ec.class_id WHERE ec.organization_id=${org} AND e.student_id=${studentId} AND ec.ended_at IS NULL AND e.status IN ('active','suspended')`);
        values.classes = String(rows[0]?.value ?? "");
      }
      if (input.fields.includes("graduations")) {
        const { rows } = await this.db.execute(sql`SELECT string_agg(d.name || ': ' || l.name, '; ' ORDER BY d.name) AS value FROM platform.progression_current p JOIN platform.disciplines d ON d.organization_id=p.organization_id AND d.id=p.discipline_id JOIN platform.progression_levels l ON l.organization_id=p.organization_id AND l.discipline_id=p.discipline_id AND l.id=p.level_id WHERE p.organization_id=${org} AND p.student_id=${studentId}`);
        values.graduations = String(rows[0]?.value ?? "");
      }
      extra.set(studentId, values);
    }
    const rows = students.map((student) => {
      const value: Record<string, unknown> = {};
      for (const field of input.fields) value[field] = ["modalities", "classes", "graduations"].includes(field) ? (extra.get(student.id)?.[field] ?? "") : student[field as keyof typeof student];
      return value;
    });
    return { fields: input.fields, rows };
  }

  async export(org: string, actor: string, input: ExportInput) {
    const result = await this.previewExport(org, input);
    await this.beginBatch(org, input.batchId, actor, "export");
    await this.db.transaction(async (tx) => {
      const { rows: [batch] } = await tx.execute(sql`SELECT completed_at AS completed FROM platform.student_admin_batches WHERE organization_id=${org} AND id=${input.batchId} AND actor_id=${actor} AND kind='export' FOR UPDATE`);
      if (!batch) throw new ConflictException("Lote inexistente ou não autorizado.");
      const { rows: existingRows } = await tx.execute(sql`SELECT row_key AS "rowKey",row_number AS "rowNumber",student_id AS "studentId",status FROM platform.student_admin_batch_rows WHERE organization_id=${org} AND batch_id=${input.batchId} ORDER BY row_number FOR UPDATE`);
      if (existingRows.length && (existingRows.length !== input.studentIds.length || existingRows.some((row, index) => row.rowKey !== `student:${input.studentIds[index]}` || Number(row.rowNumber) !== index + 1 || row.studentId !== input.studentIds[index] || row.status !== "applied"))) {
        throw new ConflictException("A seleção deste lote de exportação mudou.");
      }
      if (batch.completed && existingRows.length !== input.studentIds.length) throw new ConflictException("O lote de exportação já foi finalizado com outra seleção.");
      for (const [index, studentId] of input.studentIds.entries()) {
        await tx.execute(sql`INSERT INTO platform.student_admin_batch_rows (organization_id,batch_id,row_key,row_number,status,student_id) VALUES (${org},${input.batchId},${`student:${studentId}`},${index + 1},'applied',${studentId}) ON CONFLICT (organization_id,batch_id,row_key) DO NOTHING`);
      }
      await tx.execute(sql`UPDATE platform.student_admin_batches SET completed_at=COALESCE(completed_at,now()) WHERE organization_id=${org} AND id=${input.batchId} AND actor_id=${actor}`);
    });
    return result;
  }

  private async applyOne(org: string, actor: string, batchId: string, rowKey: string, rowNumber: number, studentId: string, input: BulkExecute) {
    return this.db.transaction(async (tx) => {
      const { rows: [existing] } = await tx.execute(sql`SELECT status,row_number AS "rowNumber",student_id AS "studentId" FROM platform.student_admin_batch_rows WHERE organization_id=${org} AND batch_id=${batchId} AND row_key=${rowKey} FOR UPDATE`);
      if (existing) {
        if (Number(existing.rowNumber) !== rowNumber) throw new ConflictException("A seleção deste lote mudou.");
        if (existing.status === "applied") return { studentId, status: "applied", issue: null };
      }
      const { rows: [batch] } = await tx.execute(sql`SELECT completed_at AS completed FROM platform.student_admin_batches WHERE organization_id=${org} AND id=${batchId} AND actor_id=${actor}`);
      if (!batch || (batch.completed && !existing)) throw new ConflictException("Lote inexistente ou já finalizado.");
      await tx.execute(sql`INSERT INTO platform.student_admin_batch_rows (organization_id,batch_id,row_key,row_number,status,issue) VALUES (${org},${batchId},${rowKey},${rowNumber},'failed','') ON CONFLICT (organization_id,batch_id,row_key) DO UPDATE SET attempts=platform.student_admin_batch_rows.attempts+1,issue=''`);
      if (input.operation === "modality") {
        await this.enrollments.saveInTransaction(tx, org, null, actor, { revision: 0, studentId, disciplineId: input.disciplineId, startDate: input.startDate, endDate: null, status: "active", observations: null, classIds: input.classId ? [input.classId] : [] });
      } else if (input.operation === "class") {
        await this.enrollments.setClassStudentInTransaction(tx, org, input.classId, studentId, actor, true);
      } else {
        const [plan] = (await tx.execute(sql`SELECT price_cents::text AS price FROM platform.financial_plans WHERE organization_id=${org} AND id=${input.planId} AND active AND archived_at IS NULL FOR SHARE`)).rows;
        if (!plan) throw new ConflictException("Plano indisponível.");
        const cents = input.agreedCents ?? String(plan.price);
        const agreedCents = Number(BigInt(cents));
        if (!Number.isSafeInteger(agreedCents)) throw new ConflictException("Valor acordado inválido.");
        await this.finance.assignInTransaction(tx, org, actor, { studentId, planId: input.planId, agreedCents, startsOn: input.startsOn, endsOn: input.endsOn, dueDay: input.dueDay });
      }
      await tx.execute(sql`UPDATE platform.student_admin_batch_rows SET status='applied',issue=NULL,student_id=${studentId},updated_at=now() WHERE organization_id=${org} AND batch_id=${batchId} AND row_key=${rowKey}`);
      return { studentId, status: "applied", issue: null };
    });
  }

  private async beginBatch(org: string, batchId: string, actor: string, kind: OperationKind | "export") {
    await this.db.transaction(async (tx) => {
      await tx.execute(sql`INSERT INTO platform.student_admin_batches (organization_id,id,actor_id,kind,source_format) VALUES (${org},${batchId},${actor},${kind},NULL) ON CONFLICT (organization_id,id) DO NOTHING`);
      const { rows: [batch] } = await tx.execute(sql`SELECT actor_id AS actor,kind FROM platform.student_admin_batches WHERE organization_id=${org} AND id=${batchId} FOR UPDATE`);
      if (!batch || batch.actor !== actor || batch.kind !== kind) throw new ConflictException("Lote inexistente ou não autorizado.");
    });
  }

  private async recordFailure(org: string, batchId: string, rowKey: string, rowNumber: number, issue: string) {
    const { rows: [result] } = await this.db.execute(sql`
      INSERT INTO platform.student_admin_batch_rows (organization_id,batch_id,row_key,row_number,status,issue)
      VALUES (${org},${batchId},${rowKey},${rowNumber},'failed',${issue})
      ON CONFLICT (organization_id,batch_id,row_key) DO UPDATE SET status='failed',issue=${issue},attempts=platform.student_admin_batch_rows.attempts+1,updated_at=now()
      WHERE platform.student_admin_batch_rows.status='failed'
      RETURNING status,issue
    `);
    return { studentId: rowKey.slice("student:".length), status: result?.status ?? "applied", issue: result?.issue ?? null };
  }

  private async getSelectedStudents(org: string, ids: string[]): Promise<StudentRecord[]> {
    if (new Set(ids).size !== ids.length) throw new ConflictException("A seleção contém alunos repetidos.");
    const { rows } = await this.db.execute<StudentRecord>(sql`SELECT id,full_name AS "fullName",preferred_name AS "preferredName",date_of_birth::text AS "dateOfBirth",phone,email,address,external_student_identifier AS "externalStudentIdentifier",enrollment_date::text AS "enrollmentDate",status FROM platform.students WHERE organization_id=${org} AND id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) ORDER BY full_name,id`);
    const byId = new Map(rows.map((student) => [student.id, student]));
    return ids.flatMap((id) => {
      const student = byId.get(id);
      return student ? [student] : [];
    });
  }
}

function safeMessage(message: string) {
  const allowed = new Set([
    "Já existe matrícula ativa ou suspensa nesta modalidade.",
    "A turma atingiu a capacidade.",
    "Turma indisponível para esta modalidade.",
    "O aluno precisa de uma matrícula ativa nesta modalidade.",
    "O aluno e sua matrícula precisam estar ativos.",
    "O aluno já está vinculado a esta turma.",
    "O aluno precisa estar ativo.",
  ]);
  return allowed.has(message) ? message : genericFailure;
}
