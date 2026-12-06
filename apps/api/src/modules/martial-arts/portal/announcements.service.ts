import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { sql } from "@platform/database";
import { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";

export const announcementAudienceInput = z.object({
  studentIds: z.array(z.string().uuid()).max(500).default([]),
  disciplineId: z.string().uuid().nullable().default(null),
  classId: z.string().uuid().nullable().default(null),
  graduationId: z.string().uuid().nullable().default(null),
  ageGroup: z.enum(["all","adult","child"]).default("all"),
  includeGuardians: z.boolean().default(false),
});
export const announcementInput = z.object({
  title: z.string().trim().min(1).max(160), message: z.string().trim().min(1).max(5000),
  startsAt: z.string().datetime({ offset: true }), expiresAt: z.string().datetime({ offset: true }).nullable(),
  audience: announcementAudienceInput, revision: z.number().int().nonnegative(),
}).superRefine((value, ctx) => {
  if (value.expiresAt && Date.parse(value.expiresAt) <= Date.parse(value.startsAt)) ctx.addIssue({ code: "custom", path: ["expiresAt"], message: "A expiração deve ser posterior à publicação." });
});
export const announcementSettingsInput = z.object({
  upcomingTuitionEnabled: z.boolean(), overdueTuitionEnabled: z.boolean(), paymentConfirmedEnabled: z.boolean(),
  graduationRecordedEnabled: z.boolean(), contractDecisionEnabled: z.boolean(), storePickupEnabled: z.boolean(),
  tuitionReminderDays: z.number().int().min(0).max(30), revision: z.number().int().nonnegative(),
});
type Audience = z.infer<typeof announcementAudienceInput>;
type Dependent = { id: string; fullName: string; preferredName: string | null; dateOfBirth: string; academicAccess: boolean; financialAccess: boolean; contractAccess: boolean };
type AccessMap = Map<string, Set<string>>;

@Injectable()
export class PortalAnnouncements {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private get core() { return this.database.connections.core.db; }
  private get school() { return this.database.connections.martialArts.db; }

  async settings(org: string) {
    const { rows: [row] } = await this.school.execute<{ upcomingTuitionEnabled:boolean; overdueTuitionEnabled:boolean; paymentConfirmedEnabled:boolean;
      graduationRecordedEnabled:boolean; contractDecisionEnabled:boolean; storePickupEnabled:boolean; tuitionReminderDays:number; revision:number }>(sql`SELECT upcoming_tuition_enabled AS "upcomingTuitionEnabled",
      overdue_tuition_enabled AS "overdueTuitionEnabled",payment_confirmed_enabled AS "paymentConfirmedEnabled",
      graduation_recorded_enabled AS "graduationRecordedEnabled",contract_decision_enabled AS "contractDecisionEnabled",
      store_pickup_enabled AS "storePickupEnabled",tuition_reminder_days AS "tuitionReminderDays",revision
      FROM platform.portal_announcement_settings WHERE organization_id=${org}`);
    return row ?? { upcomingTuitionEnabled: true, overdueTuitionEnabled: true, paymentConfirmedEnabled: true,
      graduationRecordedEnabled: true, contractDecisionEnabled: true, storePickupEnabled: true, tuitionReminderDays: 3, revision: 0 };
  }

  async saveSettings(org: string, input: z.infer<typeof announcementSettingsInput>) {
    const { rows: [row] } = await this.school.execute(sql`INSERT INTO platform.portal_announcement_settings
      (organization_id,upcoming_tuition_enabled,overdue_tuition_enabled,payment_confirmed_enabled,graduation_recorded_enabled,
       contract_decision_enabled,store_pickup_enabled,tuition_reminder_days,revision)
      VALUES (${org},${input.upcomingTuitionEnabled},${input.overdueTuitionEnabled},${input.paymentConfirmedEnabled},
        ${input.graduationRecordedEnabled},${input.contractDecisionEnabled},${input.storePickupEnabled},${input.tuitionReminderDays},1)
      ON CONFLICT (organization_id) DO UPDATE SET upcoming_tuition_enabled=excluded.upcoming_tuition_enabled,
        overdue_tuition_enabled=excluded.overdue_tuition_enabled,payment_confirmed_enabled=excluded.payment_confirmed_enabled,
        graduation_recorded_enabled=excluded.graduation_recorded_enabled,contract_decision_enabled=excluded.contract_decision_enabled,
        store_pickup_enabled=excluded.store_pickup_enabled,tuition_reminder_days=excluded.tuition_reminder_days,revision=platform.portal_announcement_settings.revision+1
      WHERE platform.portal_announcement_settings.revision=${input.revision} RETURNING revision`);
    if (!row) throw new BadRequestException("As configurações foram alteradas. Atualize a página.");
    return { revision: row.revision };
  }

  async list(org: string) {
    const { rows } = await this.school.execute(sql`SELECT id,title,message,state,starts_at AS "startsAt",expires_at AS "expiresAt",
      audience,revision,created_at AS "createdAt",published_at AS "publishedAt" FROM platform.portal_announcements
      WHERE organization_id=${org} ORDER BY created_at DESC,id DESC LIMIT 200`);
    return { items: rows, settings: await this.settings(org) };
  }

  async audienceOptions(org: string) {
    const [disciplines, classes, graduations, students] = await Promise.all([
      this.school.execute(sql`SELECT id,name FROM platform.disciplines WHERE organization_id=${org} AND active ORDER BY name,id LIMIT 500`),
      this.school.execute(sql`SELECT id,name FROM platform.classes WHERE organization_id=${org} AND active ORDER BY name,id LIMIT 500`),
      this.school.execute(sql`SELECT id,name FROM platform.progression_levels WHERE organization_id=${org} ORDER BY name,id LIMIT 500`),
      this.school.execute(sql`SELECT id,full_name AS name FROM platform.students WHERE organization_id=${org} AND status='active' ORDER BY full_name,id LIMIT 1000`),
    ]);
    return { disciplines: disciplines.rows, classes: classes.rows, graduations: graduations.rows, students: students.rows };
  }

  async save(org: string, actor: string, id: string | null, raw: unknown) {
    const input = announcementInput.parse(raw);
    if (id) {
      const { rows: [row] } = await this.school.execute(sql`UPDATE platform.portal_announcements SET title=${input.title},message=${input.message},
        starts_at=${input.startsAt},expires_at=${input.expiresAt},audience=${JSON.stringify(input.audience)}::jsonb,revision=revision+1
        WHERE organization_id=${org} AND id=${id} AND state='draft' AND revision=${input.revision} RETURNING id,revision`);
      if (!row) throw new BadRequestException("Rascunho ausente, publicado ou alterado.");
      return row;
    }
    if (input.revision !== 0) throw new BadRequestException("Revisão inicial inválida.");
    const { rows: [row] } = await this.school.execute(sql`INSERT INTO platform.portal_announcements
      (organization_id,title,message,starts_at,expires_at,audience,created_by) VALUES (${org},${input.title},${input.message},
      ${input.startsAt},${input.expiresAt},${JSON.stringify(input.audience)}::jsonb,${actor}) RETURNING id,revision`);
    return row;
  }

  async preview(org: string, raw: unknown) {
    const audience = announcementAudienceInput.parse(raw);
    const students = await this.resolveStudents(org, audience);
    const recipients = await this.recipientsFor(org, students.map((student) => student.id), "academic", audience.includeGuardians);
    return { students: students.map((student) => ({ id: student.id, name: student.preferredName || student.fullName })),
      studentCount: students.length, accountCount: recipients.length };
  }

  async publish(org: string, announcementId: string, revision: number) {
    return this.school.transaction(async (tx) => {
      const { rows: [announcement] } = await tx.execute<{title:string;message:string;state:string;revision:number;startsAt:string;expiresAt:string|null;audience:unknown}>(sql`SELECT title,message,state,revision,starts_at AS "startsAt",expires_at AS "expiresAt",audience
        FROM platform.portal_announcements WHERE organization_id=${org} AND id=${announcementId} FOR UPDATE`);
      if (!announcement || announcement.state !== "draft" || Number(announcement.revision) !== revision) throw new BadRequestException("Rascunho ausente, publicado ou alterado.");
      const audience = announcementAudienceInput.parse(announcement.audience);
      const students = await this.resolveStudents(org, audience);
      const recipients = await this.recipientsFor(org, students.map((student) => student.id), "academic", audience.includeGuardians);
      for (const recipient of recipients) await tx.execute(sql`INSERT INTO platform.portal_notifications
        (organization_id,recipient_user_id,student_id,announcement_id,category,required_scope,source_key,title,message,href)
        VALUES (${org},${recipient.userId},${recipient.studentId},${announcementId},'announcement','academic',${`announcement:${announcementId}`},
          ${announcement.title},${announcement.message},'/portal/notifications') ON CONFLICT DO NOTHING`);
      const { rows: [result] } = await tx.execute(sql`UPDATE platform.portal_announcements SET state='published',published_at=now(),revision=revision+1
        WHERE organization_id=${org} AND id=${announcementId} RETURNING id,revision,state`);
      return { ...result, recipientAccounts: recipients.length };
    });
  }

  async archive(org: string, id: string, revision: number) {
    const { rows: [row] } = await this.school.execute(sql`UPDATE platform.portal_announcements SET state='archived',published_at=NULL,revision=revision+1
      WHERE organization_id=${org} AND id=${id} AND revision=${revision} AND state IN ('draft','published') RETURNING id,state,revision`);
    if (!row) throw new BadRequestException("Anúncio ausente ou alterado.");
    return row;
  }

  async inbox(org: string, userId: string, dependents: Dependent[], unreadOnly = false) {
    const allowed = this.allowedScopes(dependents);
    if (!allowed.size) return { items: [], unreadCount: 0 };
    await this.generate(org, userId, dependents);
    const studentIds = [...allowed.keys()];
    const { rows } = await this.school.execute(sql`SELECT n.id,n.student_id AS "studentId",s.full_name AS "studentName",n.category,
      n.required_scope AS "requiredScope",n.title,n.message,n.href,n.created_at AS "createdAt",n.read_at AS "readAt"
      FROM platform.portal_notifications n JOIN platform.students s ON s.organization_id=n.organization_id AND s.id=n.student_id
      LEFT JOIN platform.portal_announcements a ON a.organization_id=n.organization_id AND a.id=n.announcement_id
      WHERE n.organization_id=${org} AND n.recipient_user_id=${userId} AND n.student_id IN (${sql.join(studentIds.map((id) => sql`${id}::uuid`), sql`, `)})
        AND (${unreadOnly}::boolean=false OR n.read_at IS NULL) AND (n.announcement_id IS NULL OR
          (a.state='published' AND a.starts_at<=now() AND (a.expires_at IS NULL OR a.expires_at>now())))
      ORDER BY n.created_at DESC,n.id DESC LIMIT 200`);
    const items = rows.filter((row) => allowed.get(String(row.studentId))?.has(String(row.requiredScope)));
    return { items, unreadCount: items.filter((item) => !item.readAt).length };
  }

  async markRead(org: string, userId: string, notificationId: string, dependents: Dependent[]) {
    const inbox = await this.inbox(org, userId, dependents);
    if (!inbox.items.some((item) => String(item.id) === notificationId)) throw new NotFoundException("Notificação indisponível.");
    await this.school.execute(sql`UPDATE platform.portal_notifications SET read_at=COALESCE(read_at,now())
      WHERE organization_id=${org} AND recipient_user_id=${userId} AND id=${notificationId}`);
    return { status: "read" };
  }

  async markAllRead(org: string, userId: string, dependents: Dependent[]) {
    const inbox = await this.inbox(org, userId, dependents);
    const ids = inbox.items.filter((item) => !item.readAt).map((item) => String(item.id));
    if (ids.length) await this.school.execute(sql`UPDATE platform.portal_notifications SET read_at=now()
      WHERE organization_id=${org} AND recipient_user_id=${userId} AND id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`);
    return { updated: ids.length };
  }

  private allowedScopes(dependents: Dependent[]) {
    const allowed: AccessMap = new Map();
    for (const student of dependents) {
      const scopes = new Set<string>();
      if (student.academicAccess) scopes.add("academic");
      if (student.financialAccess) scopes.add("financial");
      if (student.contractAccess) scopes.add("contract");
      if (scopes.size) allowed.set(student.id, scopes);
    }
    return allowed;
  }

  private async resolveStudents(org: string, audience: Audience) {
    const filters: ReturnType<typeof sql>[] = [sql`s.organization_id=${org}`,sql`s.status='active'`];
    if (audience.studentIds.length) filters.push(sql`s.id IN (${sql.join(audience.studentIds.map((id) => sql`${id}::uuid`), sql`, `)})`);
    if (audience.disciplineId) filters.push(sql`EXISTS (SELECT 1 FROM platform.enrollments e WHERE e.organization_id=s.organization_id AND e.student_id=s.id AND e.discipline_id=${audience.disciplineId} AND e.status='active')`);
    if (audience.classId) filters.push(sql`EXISTS (SELECT 1 FROM platform.enrollment_classes ec JOIN platform.enrollments e ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id WHERE ec.organization_id=s.organization_id AND ec.class_id=${audience.classId} AND e.student_id=s.id AND e.status='active')`);
    if (audience.graduationId) filters.push(sql`EXISTS (SELECT 1 FROM platform.progression_current pc WHERE pc.organization_id=s.organization_id AND pc.student_id=s.id AND pc.level_id=${audience.graduationId})`);
    if (audience.ageGroup !== "all") filters.push(audience.ageGroup === "adult"
      ? sql`s.date_of_birth <= ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date`
      : sql`s.date_of_birth > ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date`);
    const { rows } = await this.school.execute<{id:string;fullName:string;preferredName:string|null;dateOfBirth:string}>(sql`SELECT s.id,s.full_name AS "fullName",s.preferred_name AS "preferredName",s.date_of_birth AS "dateOfBirth"
      FROM platform.students s WHERE ${sql.join(filters, sql` AND `)} ORDER BY s.full_name,s.id LIMIT 5000`);
    return rows.map((student) => ({ ...student, id: String(student.id) }));
  }

  async recipientsFor(org: string, studentIds: string[], scope: "academic" | "financial" | "contract", includeGuardians: boolean) {
    if (!studentIds.length) return [];
    const field = scope === "academic" ? "academic_access" : scope === "financial" ? "financial_access" : "contract_access";
    const { rows: grants } = await this.core.execute(sql`SELECT DISTINCT pa.user_id AS "userId",pa.student_id AS "studentId",pa.access_kind AS kind,pa.guardian_id AS "guardianId"
      FROM platform.portal_access pa JOIN platform.portal_accounts a ON a.organization_id=pa.organization_id AND a.user_id=pa.user_id AND a.status='active'
      JOIN platform.users u ON u.id=pa.user_id AND u.is_active
      WHERE pa.organization_id=${org} AND pa.student_id IN (${sql.join(studentIds.map((id) => sql`${id}::uuid`), sql`, `)})
        AND pa.revoked_at IS NULL AND pa.${sql.raw(field)} AND (pa.access_kind='student' OR ${includeGuardians})`);
    const guardianGrants = grants.filter((grant) => grant.kind === "guardian" || grant.kind === "payer");
    const validGuardians = new Set<string>();
    if (guardianGrants.length) {
      const verified = await this.school.execute(sql`SELECT sg.student_id AS "studentId",sg.guardian_id AS "guardianId",sg.authorized_contact AS "authorizedContact",sg.responsible_payer AS "responsiblePayer"
        FROM platform.student_guardians sg WHERE sg.organization_id=${org} AND sg.student_id IN (${sql.join(guardianGrants.map((grant) => sql`${grant.studentId}::uuid`), sql`, `)})
          AND sg.guardian_id IN (${sql.join(guardianGrants.map((grant) => sql`${grant.guardianId}::uuid`), sql`, `)})`);
      for (const grant of guardianGrants) if (verified.rows.some((row) => String(row.studentId) === String(grant.studentId) && String(row.guardianId) === String(grant.guardianId)
        && (scope === "financial" ? row.responsiblePayer : row.authorizedContact))) validGuardians.add(`${grant.userId}:${grant.studentId}`);
    }
    const ownStudentIds = grants.filter((grant) => grant.kind === "student").map((grant) => String(grant.studentId));
    const ownMinorIds = new Set<string>();
    if (scope === "financial" && ownStudentIds.length) {
      const minors = await this.school.execute<{id:string}>(sql`SELECT id FROM platform.students
        WHERE organization_id=${org} AND id IN (${sql.join(ownStudentIds.map((id) => sql`${id}::uuid`), sql`, `)})
          AND date_of_birth > ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date`);
      for (const minor of minors.rows) ownMinorIds.add(String(minor.id));
    }
    return grants.filter((grant) => grant.kind === "student" ? !ownMinorIds.has(String(grant.studentId))
      : (grant.kind === "guardian" || grant.kind === "payer") && validGuardians.has(`${grant.userId}:${grant.studentId}`))
      .map((grant) => ({ userId: String(grant.userId), studentId: String(grant.studentId) }));
  }

  async generate(org: string, userId: string, dependents: Dependent[], since: Date | null = null) {
    const settings = await this.settings(org), targets = dependents.map((student) => ({ ...student, id: String(student.id) }));
    const today = sql`(now() AT TIME ZONE 'America/Sao_Paulo')::date`;
    const insert = async (studentId: string, scope: "academic" | "financial" | "contract", category: string, key: string, title: string, message: string, href: string) => {
      const recipients = await this.recipientsFor(org,[studentId],scope,true);
      if (!recipients.some((item) => item.userId === userId && item.studentId === studentId)) return;
      await this.school.execute(sql`INSERT INTO platform.portal_notifications(organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href)
        VALUES (${org},${userId},${studentId},${category},${scope},${key},${title},${message},${href}) ON CONFLICT DO NOTHING`);
    };
    for (const student of targets) {
      if (student.financialAccess) {
        if (settings.upcomingTuitionEnabled || settings.overdueTuitionEnabled) {
          const { rows } = await this.school.execute<{id:string;description:string;dueDate:string;dueDays:number;amount:string;discount:string;paid:string}>(sql`SELECT c.id,c.description,c.due_date::text AS "dueDate",
            (c.due_date-${today})::int AS "dueDays",c.original_cents::text AS amount,c.discount_cents::text AS discount,
            COALESCE((SELECT sum(p.amount_cents) FILTER (WHERE p.reversed_at IS NULL) FROM platform.payments p WHERE p.organization_id=c.organization_id AND p.charge_id=c.id),0)::text paid
            FROM platform.charges c WHERE c.organization_id=${org} AND c.student_id=${student.id} AND c.kind='recurring' AND c.cancelled_at IS NULL
              AND (c.period_start IS NULL OR c.period_start<=${today}) ORDER BY c.due_date DESC LIMIT 200`);
          for (const charge of rows) {
            const balance = BigInt(charge.amount)-BigInt(charge.discount)-BigInt(charge.paid); if(balance<=0n)continue;
            const dueDays = Number(charge.dueDays);
            if (dueDays < 0 && settings.overdueTuitionEnabled) await insert(student.id,"financial","tuition_overdue",`overdue:${charge.id}`,"Mensalidade em atraso",`${charge.description} está vencida em ${charge.dueDate}. Consulte o financeiro do portal.`,"/portal/financeiro/");
            else if(dueDays>=0&&dueDays<=settings.tuitionReminderDays&&settings.upcomingTuitionEnabled)await insert(student.id,"financial","tuition_upcoming",`upcoming:${charge.id}`,"Lembrete de mensalidade",`${charge.description} vence em ${charge.dueDate}. Consulte o financeiro do portal.`,"/portal/financeiro/");
          }
        }
        if (settings.paymentConfirmedEnabled) {
          const { rows } = await this.school.execute(sql`SELECT p.id,p.amount_cents::text AS amount,p.payment_date::text AS date FROM platform.payments p
            JOIN platform.charges c ON c.organization_id=p.organization_id AND c.id=p.charge_id
            WHERE p.organization_id=${org} AND c.student_id=${student.id} AND p.reversed_at IS NULL AND (${since}::timestamptz IS NULL OR p.created_at>=${since}) ORDER BY p.created_at DESC LIMIT 100`);
          for (const payment of rows) await insert(student.id,"financial","payment_confirmed",`payment:${payment.id}`,"Pagamento registrado",`Pagamento registrado em ${payment.date}. Consulte o financeiro do portal.`,"/portal/financeiro/");
        }
        if (settings.storePickupEnabled) {
          const { rows } = await this.school.execute(sql`SELECT o.id,o.reservation_expires_at AS expires FROM platform.store_orders o
            JOIN platform.store_sales sale ON sale.organization_id=o.organization_id AND sale.order_id=o.id
            WHERE o.organization_id=${org} AND sale.student_id=${student.id} AND o.status='ready' AND o.reservation_expires_at>now() LIMIT 100`);
          for (const order of rows) await insert(student.id,"financial","store_pickup",`pickup:${order.id}`,"Pedido pronto para retirada","Seu pedido está pronto para retirada na escola.","/portal/financeiro/");
        }
      }
      if (student.academicAccess && settings.graduationRecordedEnabled) {
        const { rows } = await this.school.execute(sql`SELECT event.id,discipline.name AS "disciplineName",level.name AS "levelName" FROM platform.progression_events event
          JOIN platform.disciplines discipline ON discipline.organization_id=event.organization_id AND discipline.id=event.discipline_id
          JOIN platform.progression_levels level ON level.organization_id=event.organization_id AND level.id=event.new_level_id
          WHERE event.organization_id=${org} AND event.student_id=${student.id} AND (${since}::timestamptz IS NULL OR event.created_at>=${since}) ORDER BY event.created_at DESC LIMIT 100`);
        for (const event of rows) await insert(student.id,"academic","graduation_recorded",`graduation:${event.id}`,"Graduação registrada",`${event.disciplineName}: ${event.levelName}.`,"/portal/");
      }
      if (student.contractAccess && settings.contractDecisionEnabled) {
        const { rows } = await this.school.execute(sql`SELECT id,status,request_type AS type FROM platform.portal_contract_requests
          WHERE organization_id=${org} AND student_id=${student.id} AND status IN ('approved','rejected') ORDER BY decided_at DESC LIMIT 100`);
        for (const request of rows) await insert(student.id,"contract","contract_decision",`contract:${request.id}`,"Solicitação contratual atualizada",
          request.status==='approved'?"Sua solicitação contratual foi aprovada.":"Sua solicitação contratual foi recusada.","/portal/");
      }
    }
  }
}
