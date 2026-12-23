import { createHash } from "node:crypto";
import { Inject, Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from "@nestjs/common";
import { sql } from "@platform/database";
import webPush from "web-push";
import { DatabaseService } from "../../../../core/database/database.service.js";
import { TrainingLibrary } from "../../training-library/service.js";
import { Achievements } from "../../achievements/service.js";
import { PortalAnnouncements } from "../announcements.service.js";
import { PortalAuth } from "../auth.service.js";
import { pushConfig, type pushCategories } from "./service.js";

type Config = NonNullable<ReturnType<typeof pushConfig>>;
type Category = typeof pushCategories[number];
type Scope = "academic" | "financial" | "contract";
type Candidate = { key: string; student: string; scope: Scope; category: Category };
type Device = { id: string; userId: string; since: Date; categories: Category[] };
export const genericPush = JSON.stringify({ title: "Portal do aluno", body: "Há uma atualização no portal. Entre para consultar." });
const noticeCategories: Record<string, Category> = {
  announcement: "announcements", graduation_recorded: "academic", event_registration: "events",
  tuition_upcoming: "financial", tuition_overdue: "financial", payment_confirmed: "financial",
};
export type PushTransport = (subscription: webPush.PushSubscription, topic: string, config: Config, payload: string) => Promise<unknown>;
const transport: PushTransport = (subscription, topic, config, payload) => webPush.sendNotification(subscription, payload, {
  vapidDetails: config, TTL: 300, topic, timeout: 5000,
});

@Injectable()
export class PortalPushWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PortalPushWorker.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  private cursor = "00000000-0000-0000-0000-000000000000";

  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PortalAuth) private readonly auth: PortalAuth,
    @Inject(PortalAnnouncements) private readonly announcements: PortalAnnouncements,
    @Inject(TrainingLibrary) private readonly library: TrainingLibrary,
    @Inject(Achievements) private readonly achievements: Achievements,
  ) {}
  private get core() { return this.database.connections.core.db; }
  private get school() { return this.database.connections.martialArts.db; }

  onModuleInit() {
    if (process.env.NODE_ENV === "test" || !pushConfig()) return;
    this.timer = setInterval(() => void this.tick(), 60_000);
    this.timer.unref();
  }
  onModuleDestroy() { clearInterval(this.timer); }

  async tick(send: PushTransport = transport) {
    const config = pushConfig();
    if (!config || this.running) return;
    this.running = true;
    try {
      const org = await this.auth.organizationId();
      await this.core.execute(sql`
        DELETE FROM platform.portal_push_devices d USING platform.sessions s
        WHERE d.organization_id=${org} AND s.id=d.session_id AND
          (s.revoked_at IS NOT NULL OR s.expires_at<=now() OR d.expires_at<=now())
      `);
      const { rows: devices } = await this.core.execute<Device>(sql`
        SELECT d.id,d.user_id AS "userId",d.enabled_since AS since,d.categories
        FROM platform.portal_push_devices d
        JOIN platform.portal_push_settings settings ON settings.organization_id=d.organization_id AND settings.enabled
        JOIN platform.portal_accounts a ON (a.organization_id,a.user_id)=(d.organization_id,d.user_id) AND a.status='active'
        JOIN platform.users u ON u.id=d.user_id AND u.is_active
        JOIN platform.sessions s ON (s.id,s.organization_id,s.user_id)=(d.session_id,d.organization_id,d.user_id)
          AND s.audience='martial_portal' AND s.revoked_at IS NULL AND s.expires_at>now()
        WHERE d.organization_id=${org} AND d.id>${this.cursor} ORDER BY d.id LIMIT 50
      `);
      this.cursor = devices.length === 50 ? devices.at(-1)!.id : "00000000-0000-0000-0000-000000000000";
      for (const device of devices) {
        try {
          for (const candidate of await this.candidates(org,device)) await this.deliver(org,device,candidate,config,send);
        } catch { this.logger.warn("Falha ao processar notificações de um dispositivo."); }
      }
    } catch { this.logger.warn("Fila de notificações push temporariamente indisponível."); }
    finally { this.running = false; }
  }

  private async candidates(org: string, device: Device): Promise<Candidate[]> {
    const { dependents } = await this.auth.dependents(device.userId);
    if (!dependents.length) return [];
    const since = new Date(Math.max(new Date(device.since).getTime(), Date.now() - 72 * 3600_000));
    await this.announcements.generate(org,device.userId,dependents,since);
    const { rows: notices } = await this.school.execute<{id:string;source:string;student:string;scope:Scope;category:string}>(sql`
      SELECT n.id,n.source_key AS source,n.student_id AS student,n.required_scope AS scope,n.category
      FROM platform.portal_notifications n
      LEFT JOIN platform.portal_announcements a ON (a.organization_id,a.id)=(n.organization_id,n.announcement_id)
      WHERE n.organization_id=${org} AND n.recipient_user_id=${device.userId}
        AND n.source_key NOT LIKE 'academic:%' AND n.source_key NOT LIKE 'event-change:%'
        AND n.category IN ('announcement','graduation_recorded','event_registration','tuition_upcoming','tuition_overdue','payment_confirmed')
        AND CASE WHEN n.announcement_id IS NULL THEN n.created_at>=${since}
          ELSE a.state='published' AND a.starts_at<=now() AND (a.expires_at IS NULL OR a.expires_at>now())
            AND GREATEST(a.starts_at,n.created_at)>=${since} END
      ORDER BY n.created_at DESC LIMIT 200
    `);
    const result: Candidate[] = notices.flatMap(notice => {
      const category = noticeCategories[notice.category];
      return category && device.categories.includes(category)
        ? [{ key: `notice:${notice.source}`,student: notice.student,scope: notice.scope,category }] : [];
    });
    for (const student of dependents.filter(item => item.academicAccess)) {
      if (device.categories.includes("achievements")) await this.achievements.forStudent(org,student.id);
      const { rows } = await this.school.execute<{key:string;category:Category}>(sql`
        SELECT 'assessment:'||a.id||':'||e.revision AS key,'academic' AS category
        FROM platform.student_assessments a JOIN platform.student_assessment_events e
          ON (e.organization_id,e.assessment_id)=(a.organization_id,a.id)
        WHERE a.organization_id=${org} AND a.student_id=${student.id} AND a.published
          AND e.action IN ('publish','correct') AND e.revision=a.revision AND e.occurred_at>=${since}
        UNION ALL
        SELECT 'achievement:'||id,'achievements' FROM platform.student_achievement_awards
          WHERE organization_id=${org} AND student_id=${student.id} AND NOT revoked AND created_at>=${since}
        UNION ALL
        SELECT 'certificate:'||id,'events' FROM platform.school_certificates
          WHERE organization_id=${org} AND student_id=${student.id} AND status='active' AND issued_at>=${since}
        UNION ALL
        SELECT 'session:'||cs.id||':'||cs.revision,'academic' FROM platform.class_sessions cs
          JOIN platform.enrollment_classes ec ON (ec.organization_id,ec.class_id)=(cs.organization_id,cs.class_id)
          JOIN platform.enrollments e ON (e.organization_id,e.id)=(ec.organization_id,ec.enrollment_id)
          JOIN platform.student_events change ON (change.organization_id,change.resource_id,change.revision)=(cs.organization_id,cs.id,cs.revision)
            AND change.resource_type='session'
          WHERE cs.organization_id=${org} AND e.student_id=${student.id} AND e.status='active' AND ec.ended_at IS NULL
            AND cs.status IN ('cancelled','rescheduled') AND change.created_at>=${since}
            AND e.start_date<=COALESCE(cs.occurrence_date,cs.session_date)
            AND (e.end_date IS NULL OR e.end_date>=COALESCE(cs.occurrence_date,cs.session_date))
            AND (
              NOT EXISTS (
                SELECT 1 FROM platform.student_plan_enrollments link
                JOIN platform.student_plans plan ON (plan.organization_id,plan.id)=(link.organization_id,link.student_plan_id)
                WHERE (link.organization_id,link.enrollment_id)=(e.organization_id,e.id)
                  AND COALESCE(cs.occurrence_date,cs.session_date) BETWEEN plan.starts_on AND COALESCE(plan.ends_on,'infinity'::date)
              ) OR EXISTS (
                SELECT 1 FROM platform.student_plan_enrollments link
                JOIN platform.student_plans plan ON (plan.organization_id,plan.id)=(link.organization_id,link.student_plan_id)
                JOIN platform.student_plan_class_slots slot ON (slot.organization_id,slot.student_plan_id)=(plan.organization_id,plan.id)
                WHERE (link.organization_id,link.enrollment_id)=(e.organization_id,e.id)
                  AND COALESCE(cs.occurrence_date,cs.session_date) BETWEEN plan.starts_on AND COALESCE(plan.ends_on,'infinity'::date)
                  AND slot.class_id=cs.class_id AND slot.discipline_id=e.discipline_id
                  AND (slot.weekly_session_id=cs.source_weekly_session_id OR
                    (cs.source_weekly_session_id IS NULL AND cs.occurrence_date IS NOT NULL
                      AND (slot.weekday,slot.starts_at,slot.ends_at)=(cs.occurrence_weekday,cs.occurrence_starts_at,cs.occurrence_ends_at)))
              )
            )
      `);
      for (const row of rows) if (device.categories.includes(row.category)) {
        result.push({...row,student:student.id,scope:"academic"});
      }
      if (device.categories.includes("training")) {
        const { rows: published } = await this.school.execute<{id:string;publishedAt:Date}>(sql`
          SELECT id,published_at AS "publishedAt" FROM platform.training_materials
          WHERE organization_id=${org} AND state='published' AND notify_students AND published_at>=${since}
        `);
        if (published.length) {
          const available = await this.library.listForStudent(org,device.userId,student.id,true);
          const eligible = new Set(available.items.map(item=>item.id));
          for (const material of published) if (eligible.has(material.id)) result.push({
            key:`material:${material.id}`,
            student:student.id,scope:"academic",category:"training",
          });
        }
      }
    }
    return result;
  }

  private async authorized(org: string, userId: string, candidate: Candidate) {
    const recipients = await this.announcements.recipientsFor(org,[candidate.student],candidate.scope,true);
    if (!recipients.some(recipient=>recipient.userId===userId)) return false;
    if (candidate.scope!=="financial") return true;
    const { rows: students } = await this.core.execute<{id:string}>(sql`
      SELECT student_id AS id FROM platform.portal_access WHERE organization_id=${org}
        AND user_id=${userId} AND access_kind='student' AND revoked_at IS NULL
    `);
    if (!students.length) return true;
    const { rows } = await this.school.execute(sql`
      SELECT 1 FROM platform.students WHERE organization_id=${org}
        AND id IN (${sql.join(students.map(student=>sql`${student.id}::uuid`),sql`, `)})
        AND date_of_birth>((now() AT TIME ZONE 'America/Sao_Paulo')::date-interval '18 years')::date LIMIT 1
    `);
    return !rows.length;
  }

  private async deliver(org: string, device: Device, candidate: Candidate, config: Config, send: PushTransport) {
    if (!(await this.authorized(org,device.userId,candidate))) return;
    // Reserve the attempt before contacting the provider. An ambiguous outcome
    // stays terminal so a crash after acceptance cannot replay the notification.
    const { rows: [reservation] } = await this.core.execute<{attempts:number}>(sql`
      INSERT INTO platform.portal_push_deliveries(device_id,notification_key,attempts,finished_at)
      SELECT d.id,${candidate.key},1,now() FROM platform.portal_push_devices d
      WHERE d.id=${device.id} AND d.organization_id=${org} AND d.user_id=${device.userId}
      ON CONFLICT(device_id,notification_key) DO UPDATE
        SET attempts=portal_push_deliveries.attempts+1,finished_at=now()
        WHERE portal_push_deliveries.finished_at IS NULL AND portal_push_deliveries.next_attempt_at<=now()
          AND portal_push_deliveries.attempts<4
      RETURNING attempts
    `);
    if (!reservation) return;
    await this.core.transaction(async tx => {
      const { rows: [target] } = await tx.execute<{endpoint:string;publicKey:string;authKey:string}>(sql`
        SELECT d.endpoint,d.public_key AS "publicKey",d.auth_key AS "authKey"
        FROM platform.portal_push_devices d
        JOIN platform.portal_push_settings settings ON settings.organization_id=d.organization_id AND settings.enabled
        JOIN platform.portal_accounts a ON (a.organization_id,a.user_id)=(d.organization_id,d.user_id) AND a.status='active'
        JOIN platform.users u ON u.id=d.user_id AND u.is_active
        JOIN platform.sessions s ON (s.id,s.organization_id,s.user_id)=(d.session_id,d.organization_id,d.user_id)
          AND s.audience='martial_portal' AND s.revoked_at IS NULL AND s.expires_at>now()
        WHERE d.id=${device.id} AND d.organization_id=${org} AND d.user_id=${device.userId}
          AND (d.expires_at IS NULL OR d.expires_at>now()) AND ${candidate.category}=ANY(d.categories)
          AND ${candidate.category}=ANY(settings.categories) FOR UPDATE OF d,s
      `);
      if (!target) return;
      if (!(await this.authorized(org,device.userId,candidate))) return;
      const topic = createHash("sha256").update(candidate.key).digest("base64url").slice(0,32);
      const attempts = reservation.attempts;
      let retry = false;
      try {
        await send({endpoint:target.endpoint,keys:{p256dh:target.publicKey,auth:target.authKey}},topic,config,genericPush);
      } catch (error) {
        const code = typeof error === "object" && error && "statusCode" in error ? Number(error.statusCode) : 0;
        if (code===404 || code===410) {
          await tx.execute(sql`DELETE FROM platform.portal_push_devices WHERE id=${device.id}`);
          return;
        }
        retry = attempts<4 && (code===429 || (code>=500 && code<=599));
      }
      if (retry) await tx.execute(sql`
        UPDATE platform.portal_push_deliveries SET next_attempt_at=now()+(${2**attempts}*interval '1 minute'),finished_at=NULL
        WHERE device_id=${device.id} AND notification_key=${candidate.key}
      `);
    });
  }
}
