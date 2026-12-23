import { Inject, Injectable } from "@nestjs/common";
import { sql } from "@platform/database";
import { DatabaseService } from "../../../core/database/database.service.js";

export type TuitionDecision = {
  disciplineId: string;
  allowed: boolean;
  reasonCode: "enforcement_disabled" | "exempt" | "paid" | "upcoming" | "grace_period" |
    "inactive_enrollment" | "missing_agreement" | "ambiguous_agreement" | "missing_billing" |
    "overdue" | "partial_overdue" | "reversed_overdue" | "timezone_unavailable";
  reason: string;
  dueDate?: string;
  gracePeriodDays: number;
  exemptionId?: string;
};

type Agreement = { id: string; startsOn: string; endsOn: string | null; intervalMonths: number; dueDay: number; active: boolean };
type TuitionCharge = { id: string; planId: string; periodStart: string; dueDate: string; originalCents: string; discountCents: string;
  paidCents: string; reversedCents: string; cancelled: boolean };

const day = (value: string) => Date.parse(`${value.slice(0, 10)}T00:00:00.000Z`);
const addDays = (value: string, amount: number) => new Date(day(value) + amount * 86_400_000).toISOString().slice(0, 10);
const monthStart = (value: string) => `${value.slice(0, 7)}-01`;
const monthDistance = (from: string, to: string) => {
  const [fromYear, fromMonth] = from.slice(0, 10).split("-").map(Number);
  const [toYear, toMonth] = to.slice(0, 10).split("-").map(Number);
  return (toYear - fromYear) * 12 + toMonth - fromMonth;
};
const addMonths = (value: string, amount: number) => {
  const [year, month] = value.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + amount, 1)).toISOString().slice(0, 10);
};
const localDate = (timezone: string) => {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};
const result = (disciplineId: string, allowed: boolean, reasonCode: TuitionDecision["reasonCode"], reason: string,
  gracePeriodDays: number, extra: Partial<Pick<TuitionDecision, "dueDate" | "exemptionId">> = {}): TuitionDecision =>
  ({ disciplineId, allowed, reasonCode, reason, gracePeriodDays, ...extra });

@Injectable()
export class TrainingLibraryEligibility {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private get db() { return this.database.connections.martialArts.db; }

  async evaluate(organizationId: string, studentId: string, disciplineId: string,
    policy: { tuitionEnforcementEnabled: boolean; gracePeriodDays: number }): Promise<TuitionDecision> {
    const grace = policy.gracePeriodDays;
    const { rows: [school] } = await this.db.execute<{ timezone: string | null }>(sql`SELECT timezone FROM platform.school_settings WHERE organization_id=${organizationId}`);
    if (!school?.timezone) return result(disciplineId, false, "timezone_unavailable", "Fuso horário da escola indisponível; a cobrança não pode ser confirmada.", grace);
    let today: string;
    try { today = localDate(school.timezone); }
    catch { return result(disciplineId, false, "timezone_unavailable", "Fuso horário da escola inválido; a cobrança não pode ser confirmada.", grace); }

    const { rows: [enrollment] } = await this.db.execute<{ active: boolean }>(sql`SELECT EXISTS (
      SELECT 1 FROM platform.students s JOIN platform.enrollments e ON e.organization_id=s.organization_id AND e.student_id=s.id
      WHERE s.organization_id=${organizationId} AND s.id=${studentId} AND s.status='active'
        AND e.discipline_id=${disciplineId} AND e.status='active' AND e.start_date<=${today}::date
        AND (e.end_date IS NULL OR e.end_date>=${today}::date)
    ) AS active`);
    if (!enrollment?.active) return result(disciplineId, false, "inactive_enrollment", "Não há matrícula ativa nesta modalidade.", grace);

    const { rows: [exemption] } = await this.db.execute<{ id: string }>(sql`SELECT id FROM platform.training_library_exemptions
      WHERE organization_id=${organizationId} AND student_id=${studentId} AND revoked_at IS NULL
        AND starts_on<=${today}::date AND ends_on>=${today}::date
        AND (discipline_id=${disciplineId} OR discipline_id IS NULL)
      ORDER BY (discipline_id IS NOT NULL) DESC,created_at DESC,id LIMIT 1`);
    if (exemption) return result(disciplineId, true, "exempt", "Isenção autorizada vigente.", grace, { exemptionId: String(exemption.id) });

    const { rows: agreements } = await this.db.execute<Agreement>(sql`SELECT DISTINCT sp.id,sp.starts_on::text AS "startsOn",
      sp.ends_on::text AS "endsOn",sp.interval_months AS "intervalMonths",sp.due_day AS "dueDay",sp.active
      FROM platform.student_plans sp
      JOIN platform.student_plan_modalities modality ON modality.organization_id=sp.organization_id AND modality.student_plan_id=sp.id
        AND modality.discipline_id=${disciplineId}
      JOIN platform.student_plan_enrollments link ON link.organization_id=sp.organization_id AND link.student_plan_id=sp.id
        AND link.student_id=sp.student_id AND link.discipline_id=modality.discipline_id
      JOIN platform.enrollments e ON e.organization_id=link.organization_id AND e.id=link.enrollment_id
        AND e.student_id=link.student_id AND e.discipline_id=link.discipline_id
      WHERE sp.organization_id=${organizationId} AND sp.student_id=${studentId} AND sp.active
        AND sp.starts_on<=${today}::date AND (sp.ends_on IS NULL OR sp.ends_on>=${today}::date)
        AND e.status='active' AND e.start_date<=${today}::date AND (e.end_date IS NULL OR e.end_date>=${today}::date)`);
    const { rows: allAgreements } = await this.db.execute<Agreement>(sql`SELECT DISTINCT sp.id,sp.starts_on::text AS "startsOn",
      sp.ends_on::text AS "endsOn",sp.interval_months AS "intervalMonths",sp.due_day AS "dueDay",sp.active
      FROM platform.student_plans sp JOIN platform.student_plan_modalities modality
        ON modality.organization_id=sp.organization_id AND modality.student_plan_id=sp.id AND modality.discipline_id=${disciplineId}
      WHERE sp.organization_id=${organizationId} AND sp.student_id=${studentId}`);
    const planIds = allAgreements.map((item) => item.id);
    const { rows: charges } = planIds.length ? await this.db.execute<TuitionCharge>(sql`SELECT c.id,c.student_plan_id AS "planId",
      c.period_start::text AS "periodStart",c.due_date::text AS "dueDate",c.original_cents::text AS "originalCents",
      c.discount_cents::text AS "discountCents",
      COALESCE(sum(p.amount_cents) FILTER (WHERE p.reversed_at IS NULL),0)::text AS "paidCents",
      COALESCE(sum(p.amount_cents) FILTER (WHERE p.reversed_at IS NOT NULL),0)::text AS "reversedCents",
      c.cancelled_at IS NOT NULL AS cancelled
      FROM platform.charges c LEFT JOIN platform.payments p ON p.organization_id=c.organization_id AND p.charge_id=c.id
      WHERE c.organization_id=${organizationId} AND c.student_id=${studentId} AND c.student_plan_id IN (${sql.join(planIds.map((id) => sql`${id}::uuid`), sql`, `)})
        AND c.kind='recurring'
      GROUP BY c.organization_id,c.id,c.student_plan_id,c.period_start,c.due_date,c.original_cents,c.discount_cents,c.cancelled_at
      ORDER BY c.due_date,c.id`) : { rows: [] };

    const chargeByPeriod = new Map(charges.filter((charge) => !charge.cancelled)
      .map((charge) => [`${charge.planId}:${charge.periodStart.slice(0, 10)}`, charge]));
    const missingExpected: string[] = [];
    let scheduledUpcoming: string | undefined;
    const currentPlanIds = new Set(agreements.map((item) => item.id));
    for (const agreement of allAgreements) {
      const isCurrent = currentPlanIds.has(agreement.id);
      if (!isCurrent && !agreement.endsOn) continue;
      const finalDate = agreement.endsOn ?? addMonths(monthStart(today), agreement.intervalMonths);
      const cap = monthStart(finalDate);
      const anchor = monthStart(agreement.startsOn);
      const periods = Math.min(1000, Math.max(1, Math.floor(monthDistance(anchor, cap) / agreement.intervalMonths) + 2));
      for (let index = 0; index < periods; index++) {
        const periodStart = addMonths(anchor, index * agreement.intervalMonths);
        if (periodStart < agreement.startsOn || periodStart > cap || (agreement.endsOn && periodStart > agreement.endsOn)) continue;
        const expectedDueDate = addDays(periodStart, agreement.dueDay - 1);
        if (day(expectedDueDate) >= day(today)) { scheduledUpcoming ??= expectedDueDate; continue; }
        if (!chargeByPeriod.has(`${agreement.id}:${periodStart}`)) missingExpected.push(expectedDueDate);
      }
    }
    let withinGrace: string | undefined;
    let upcoming: string | undefined;
    for (const charge of charges) {
      if (charge.cancelled) continue;
      const remaining = BigInt(charge.originalCents) - BigInt(charge.discountCents) - BigInt(charge.paidCents);
      if (remaining <= 0n) continue;
      if (day(charge.dueDate) >= day(today)) { upcoming ??= charge.dueDate.slice(0, 10); continue; }
      const graceEnds = addDays(charge.dueDate, grace);
      if (day(today) <= day(graceEnds)) { withinGrace ??= charge.dueDate.slice(0, 10); continue; }
      const paid = BigInt(charge.paidCents);
      const reversed = BigInt(charge.reversedCents);
      if (paid > 0n) return result(disciplineId, false, "partial_overdue", "Há mensalidade parcialmente paga e vencida além da carência.", grace, { dueDate: charge.dueDate.slice(0, 10) });
      if (reversed > 0n) return result(disciplineId, false, "reversed_overdue", "Um pagamento estornado deixou mensalidade vencida além da carência.", grace, { dueDate: charge.dueDate.slice(0, 10) });
      return result(disciplineId, false, "overdue", "Há mensalidade vencida além da carência configurada.", grace, { dueDate: charge.dueDate.slice(0, 10) });
    }
    if (!policy.tuitionEnforcementEnabled) return result(disciplineId, true, "enforcement_disabled", "Sem débito vencido. A confirmação do plano é opcional.", grace);

    if (!agreements.length) return result(disciplineId, false, "missing_agreement", "Não foi possível confirmar um acordo de mensalidade ligado a esta matrícula.", grace);
    if (agreements.length > 1) return result(disciplineId, false, "ambiguous_agreement", "Há mais de um acordo vigente para esta modalidade; revise o financeiro.", grace);

    if (missingExpected.length) return result(disciplineId, false, "missing_billing",
      "Há períodos de mensalidade vencidos sem registro de cobrança; revise o financeiro.", grace,
      { dueDate: missingExpected.sort()[0] });

    if (withinGrace) return result(disciplineId, true, "grace_period", "Mensalidade dentro do prazo de carência.", grace, { dueDate: withinGrace });
    if (upcoming) return result(disciplineId, true, "upcoming", "Próxima mensalidade ainda não venceu.", grace, { dueDate: upcoming });

    if (scheduledUpcoming) return result(disciplineId, true, "upcoming", "Próximo vencimento ainda não chegou.", grace, { dueDate: scheduledUpcoming });
    return result(disciplineId, true, "paid", "Mensalidades registradas estão quitadas.", grace);
  }

  async previewStudent(organizationId: string, studentId: string,
    policy: { tuitionEnforcementEnabled: boolean; gracePeriodDays: number }) {
    const { rows: [school] } = await this.db.execute<{ timezone: string | null }>(sql`SELECT timezone
      FROM platform.school_settings WHERE organization_id=${organizationId}`);
    if (!school?.timezone) return { studentExists: false, modalities: [] as Array<TuitionDecision & { disciplineName: string; graduationName: string | null }> };
    let today: string;
    try { today = localDate(school.timezone); }
    catch { return { studentExists: true, modalities: [] as Array<TuitionDecision & { disciplineName: string; graduationName: string | null }> }; }
    const { rows: [student] } = await this.db.execute(sql`SELECT id FROM platform.students
      WHERE organization_id=${organizationId} AND id=${studentId}`);
    if (!student) return { studentExists: false, modalities: [] as Array<TuitionDecision & { disciplineName: string; graduationName: string | null }> };
    const { rows } = await this.db.execute<{ disciplineId: string; disciplineName: string; graduationName: string | null }>(sql`
      SELECT DISTINCT d.id AS "disciplineId",d.name AS "disciplineName",level.name AS "graduationName"
      FROM platform.students s JOIN platform.enrollments e ON e.organization_id=s.organization_id AND e.student_id=s.id
      JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id AND d.active
      LEFT JOIN platform.progression_current current ON current.organization_id=e.organization_id AND current.student_id=s.id AND current.discipline_id=e.discipline_id
      LEFT JOIN platform.progression_levels level ON level.organization_id=current.organization_id AND level.discipline_id=current.discipline_id AND level.id=current.level_id
      WHERE s.organization_id=${organizationId} AND s.id=${studentId} AND s.status='active' AND e.status='active'
        AND e.start_date<=${today}::date AND (e.end_date IS NULL OR e.end_date>=${today}::date)
      ORDER BY d.name,d.id`);
    const modalities = [];
    for (const modality of rows) {
      if (!modality.graduationName) {
        modalities.push({ disciplineName: modality.disciplineName, graduationName: null,
          ...result(modality.disciplineId, false, "inactive_enrollment", "Não há graduação atual configurada para esta modalidade.", policy.gracePeriodDays) });
        continue;
      }
      modalities.push({ disciplineName: modality.disciplineName, graduationName: modality.graduationName,
        ...await this.evaluate(organizationId, studentId, modality.disciplineId, policy) });
    }
    return { studentExists: true, modalities };
  }
}
