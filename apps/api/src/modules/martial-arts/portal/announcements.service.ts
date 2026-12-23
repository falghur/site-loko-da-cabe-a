import {periodNotices} from "../progression/journey-data.js";
import {SchoolEvents} from "../events/service.js";
import {PortalAuth} from "./auth.service.js";
import { adult } from "../training-library/community.js";
import { TrainingLibrary } from "../training-library/service.js";
import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { sql } from "@platform/database";
import { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";

export const announcementAudienceInput = z.object({
  template:z.boolean().default(false),
  enrollmentId:z.uuid().nullable().default(null),
  studentIds: z.array(z.string().uuid()).max(500).default([]),
  disciplineId: z.string().uuid().nullable().default(null),
  classId: z.string().uuid().nullable().default(null),
  graduationId: z.string().uuid().nullable().default(null),
  ageGroup: z.enum(["all","adult","child"]).default("all"),
  includeGuardians: z.boolean().default(false),
  channelScope:z.enum(["academic","guardians","financial"]).default("academic"),
  topic:z.enum(["general","welcome","absence","tuition","event","graduation","birthday","trial","order"]).default("general"),
});
export const experienceInput=z.discriminatedUnion("action",[
 z.strictObject({action:z.literal("get")}),
 z.strictObject({action:z.literal("send"),category:z.enum(["suggestion","event","class","portal","survey"]),announcementId:z.uuid().nullable(),score:z.number().int().min(1).max(5).nullable(),message:z.string().trim().min(3).max(1200)}).refine(x=>(x.category==="survey")===!!x.announcementId)
]);
export const announcementInput = z.object({
  survey:z.boolean().default(false),
  title: z.string().trim().min(1).max(160), message: z.string().trim().min(1).max(5000),
  startsAt: z.string().datetime({ offset: true }), expiresAt: z.string().datetime({ offset: true }).nullable(),
  audience: announcementAudienceInput, revision: z.number().int().nonnegative(),
}).superRefine((value, ctx) => {
  if (value.expiresAt && Date.parse(value.expiresAt) <= Date.parse(value.startsAt)) ctx.addIssue({ code: "custom", path: ["expiresAt"], message: "A expiração deve ser posterior à publicação." });
});
export const announcementSettingsInput = z.object({
  eventNoticesEnabled:z.boolean().default(false),scheduleChangesEnabled:z.boolean().default(false),examInvitesEnabled:z.boolean().default(false),
  upcomingTuitionEnabled: z.boolean(), overdueTuitionEnabled: z.boolean(), paymentConfirmedEnabled: z.boolean(),
  graduationRecordedEnabled: z.boolean(), contractDecisionEnabled: z.boolean(), storePickupEnabled: z.boolean(),
  tuitionReminderDays: z.number().int().min(0).max(30), revision: z.number().int().nonnegative(),
});
type Audience = z.infer<typeof announcementAudienceInput>;
type Dependent = { id: string; fullName: string; preferredName: string | null; dateOfBirth: string; academicAccess: boolean; financialAccess: boolean; contractAccess: boolean };
type AccessMap = Map<string, Set<string>>;

@Injectable()
export class PortalAnnouncements {
  constructor(@Inject(SchoolEvents) private readonly events:SchoolEvents,@Inject(PortalAuth) private readonly auth:PortalAuth,@Inject(DatabaseService) private readonly database: DatabaseService, @Inject(TrainingLibrary) private readonly library:TrainingLibrary) {}
  private get core() { return this.database.connections.core.db; }
  private get school() { return this.database.connections.martialArts.db; }

  async settings(org: string) {
    const { rows: [row] } = await this.school.execute<{ eventNoticesEnabled:boolean;scheduleChangesEnabled:boolean;examInvitesEnabled:boolean;upcomingTuitionEnabled:boolean; overdueTuitionEnabled:boolean; paymentConfirmedEnabled:boolean;
      graduationRecordedEnabled:boolean; contractDecisionEnabled:boolean; storePickupEnabled:boolean; tuitionReminderDays:number; revision:number }>(sql`SELECT COALESCE((to_jsonb(portal_announcement_settings)->>'event_notices_enabled')::boolean,false) AS "eventNoticesEnabled",schedule_changes_enabled AS "scheduleChangesEnabled",exam_invites_enabled AS "examInvitesEnabled",upcoming_tuition_enabled AS "upcomingTuitionEnabled",
      overdue_tuition_enabled AS "overdueTuitionEnabled",payment_confirmed_enabled AS "paymentConfirmedEnabled",
      graduation_recorded_enabled AS "graduationRecordedEnabled",contract_decision_enabled AS "contractDecisionEnabled",
      store_pickup_enabled AS "storePickupEnabled",tuition_reminder_days AS "tuitionReminderDays",revision
      FROM platform.portal_announcement_settings WHERE organization_id=${org}`);
    return row ?? { eventNoticesEnabled:false,scheduleChangesEnabled:false,examInvitesEnabled:false,upcomingTuitionEnabled: true, overdueTuitionEnabled: true, paymentConfirmedEnabled: true,
      graduationRecordedEnabled: true, contractDecisionEnabled: true, storePickupEnabled: true, tuitionReminderDays: 3, revision: 0 };
  }

  async saveSettings(org: string, input: z.infer<typeof announcementSettingsInput>) {
    const {rows:[column]}=await this.school.execute(sql`SELECT 1 FROM information_schema.columns
      WHERE table_schema='platform' AND table_name='portal_announcement_settings' AND column_name='event_notices_enabled'`);
    if (!column && input.eventNoticesEnabled) throw new BadRequestException('Avisos de eventos requerem atualização do sistema.');
    const { rows: [row] } = await this.school.execute(sql`INSERT INTO platform.portal_announcement_settings
      (organization_id,${column?sql`event_notices_enabled,`:sql``}schedule_changes_enabled,exam_invites_enabled,upcoming_tuition_enabled,overdue_tuition_enabled,payment_confirmed_enabled,graduation_recorded_enabled,
       contract_decision_enabled,store_pickup_enabled,tuition_reminder_days,revision)
      VALUES (${org},${column?sql`${input.eventNoticesEnabled},`:sql``}${input.scheduleChangesEnabled},${input.examInvitesEnabled},${input.upcomingTuitionEnabled},${input.overdueTuitionEnabled},${input.paymentConfirmedEnabled},
        ${input.graduationRecordedEnabled},${input.contractDecisionEnabled},${input.storePickupEnabled},${input.tuitionReminderDays},1)
      ON CONFLICT (organization_id) DO UPDATE SET ${column?sql`event_notices_enabled=excluded.event_notices_enabled,`:sql``}schedule_changes_enabled=excluded.schedule_changes_enabled,exam_invites_enabled=excluded.exam_invites_enabled,upcoming_tuition_enabled=excluded.upcoming_tuition_enabled,
        overdue_tuition_enabled=excluded.overdue_tuition_enabled,payment_confirmed_enabled=excluded.payment_confirmed_enabled,
        graduation_recorded_enabled=excluded.graduation_recorded_enabled,contract_decision_enabled=excluded.contract_decision_enabled,
        store_pickup_enabled=excluded.store_pickup_enabled,tuition_reminder_days=excluded.tuition_reminder_days,revision=platform.portal_announcement_settings.revision+1
      WHERE platform.portal_announcement_settings.revision=${input.revision} RETURNING revision`);
    if (!row) throw new BadRequestException("As configurações foram alteradas. Atualize a página.");
    return { revision: row.revision };
  }

  async experience(org:string,student:string,actor:string,input:z.infer<typeof experienceInput>){
    return this.school.transaction(async tx=>{
      if(!await adult(tx,org,student))throw new ForbiddenException();
      if(input.action==="send")await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org+student},213))`);
      const {rows:surveys}=await tx.execute<{id:string;title:string;message:string}>(sql`
        SELECT a.id,a.title,a.message FROM platform.portal_announcements a
        JOIN platform.portal_notifications n ON n.organization_id=a.organization_id AND n.announcement_id=a.id
        WHERE a.organization_id=${org} AND n.student_id=${student} AND n.recipient_user_id=${actor}
          AND a.survey AND a.state='published' AND a.starts_at<=now() AND (a.expires_at IS NULL OR a.expires_at>now())
          AND NOT EXISTS(SELECT 1 FROM platform.experience_feedback f WHERE f.organization_id=a.organization_id AND f.announcement_id=a.id AND f.student_id=${student})
        ORDER BY a.starts_at DESC LIMIT 25`);
      if(input.action==="get")return {surveys};
      if(input.announcementId && !surveys.some(a=>a.id===input.announcementId))throw new ForbiddenException();
      const {rows}=await tx.execute(sql`INSERT INTO platform.experience_feedback(organization_id,student_id,announcement_id,category,score,message)
        SELECT ${org},${student},${input.announcementId},${input.category},${input.score},${input.message}
        WHERE NOT EXISTS(SELECT 1 FROM platform.experience_feedback WHERE organization_id=${org} AND student_id=${student} AND created_at>now()-interval '1 minute')
        ON CONFLICT DO NOTHING RETURNING id`);
      if(!rows.length)throw new BadRequestException("Aguarde um minuto entre mensagens.");
      return {surveys:surveys.filter(s=>s.id!==input.announcementId)};
    });
  }

  async feedback(org:string){
    const {rows:items}=await this.school.execute(sql`SELECT f.id,a.title,f.category,f.score,f.message,f.reviewed_at IS NOT NULL AS reviewed
      FROM platform.experience_feedback f LEFT JOIN platform.portal_announcements a ON a.organization_id=f.organization_id AND a.id=f.announcement_id
      WHERE f.organization_id=${org} ORDER BY reviewed,f.created_at DESC LIMIT 100`);
    const {rows:groups}=await this.school.execute(sql`SELECT a.title,f.category,count(*)::int AS total,round(avg(f.score),1)::text AS average
      FROM platform.experience_feedback f LEFT JOIN platform.portal_announcements a ON a.organization_id=f.organization_id AND a.id=f.announcement_id
      WHERE f.organization_id=${org} GROUP BY a.id,a.title,f.category`);
    return {items,groups};
  }

  async review(org:string,id:string,actor:string){
    const {rows:[row]}=await this.school.execute(sql`UPDATE platform.experience_feedback SET reviewed_at=now(),reviewed_by=${actor}
      WHERE organization_id=${org} AND id=${id} AND reviewed_at IS NULL RETURNING id`);
    if(!row)throw new NotFoundException();
    return row;
  }

  async list(org: string,finance=false) {
    const { rows } = await this.school.execute(sql`SELECT id,survey,title,message,state,
      (SELECT count(*)::int FROM platform.announcement_contact_actions c WHERE c.organization_id=a.organization_id AND c.announcement_id=a.id) AS contacts,

      (SELECT count(*)::int FROM platform.portal_notifications n WHERE n.organization_id=a.organization_id AND n.announcement_id=a.id) AS processed,
      (SELECT count(*)::int FROM platform.portal_notifications n WHERE n.organization_id=a.organization_id AND n.announcement_id=a.id AND n.read_at IS NOT NULL) AS reads,
      starts_at AS "startsAt",expires_at AS "expiresAt",
      audience,revision,created_at AS "createdAt",published_at AS "publishedAt" FROM platform.portal_announcements a
      WHERE organization_id=${org} AND (${finance} OR audience->>'channelScope' IS DISTINCT FROM 'financial') ORDER BY created_at DESC,id DESC LIMIT 200`);
    return { items: rows, settings: await this.settings(org) };
  }

  async audienceOptions(org: string) {
    const [disciplines, classes, graduations, students] = await Promise.all([
      this.school.execute(sql`SELECT id,name FROM platform.disciplines WHERE organization_id=${org} AND active ORDER BY name,id LIMIT 500`),
      this.school.execute(sql`SELECT id,name FROM platform.classes WHERE organization_id=${org} AND active ORDER BY name,id LIMIT 500`),
      this.school.execute(sql`SELECT id,name FROM platform.progression_levels WHERE organization_id=${org} ORDER BY name,id LIMIT 500`),
      this.school.execute(sql`SELECT id,full_name AS name FROM platform.students WHERE organization_id=${org} AND status='active' ORDER BY full_name,id LIMIT 1000`),
    ]);
    const enrollments=await this.school.execute(sql`SELECT e.id,s.full_name||' · '||d.name AS name FROM platform.enrollments e
      JOIN platform.students s ON s.organization_id=e.organization_id AND s.id=e.student_id
      JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id
      WHERE e.organization_id=${org} AND e.status='active' AND s.status='active'
        AND (now() AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN e.start_date AND coalesce(e.end_date,'infinity')
      ORDER BY s.full_name,d.name LIMIT 1000`);
    return { enrollments:enrollments.rows,disciplines: disciplines.rows, classes: classes.rows, graduations: graduations.rows, students: students.rows };
  }

  async save(org: string, actor: string, id: string | null, raw: unknown,finance=false) {
    const input = announcementInput.parse(raw);
    if(input.audience.channelScope==="financial"&&!finance)throw new ForbiddenException();
    if(input.audience.topic==="tuition"&&input.audience.channelScope!=="financial")throw new BadRequestException("Escolha o público financeiro.");
    if(input.survey && input.audience.channelScope!=="academic")throw new BadRequestException("Pesquisas são exclusivas para alunos.");

    if (id) {
      const { rows: [row] } = await this.school.execute(sql`UPDATE platform.portal_announcements SET survey=${input.survey},title=${input.title},message=${input.message},
        starts_at=${input.startsAt},expires_at=${input.expiresAt},audience=${JSON.stringify(input.audience)}::jsonb,revision=revision+1
        WHERE organization_id=${org} AND id=${id} AND state='draft' AND revision=${input.revision}
        AND (${finance} OR audience->>'channelScope' IS DISTINCT FROM 'financial') RETURNING id,revision`);
      if (!row) throw new BadRequestException("Rascunho ausente, publicado ou alterado.");
      return row;
    }
    if (input.revision !== 0) throw new BadRequestException("Revisão inicial inválida.");
    const { rows: [row] } = await this.school.execute(sql`INSERT INTO platform.portal_announcements
      (organization_id,title,message,starts_at,expires_at,audience,created_by,survey) VALUES (${org},${input.title},${input.message},
      ${input.startsAt},${input.expiresAt},${JSON.stringify(input.audience)}::jsonb,${actor},${input.survey}) RETURNING id,revision`);
    return row;
  }

  async manualContact(org:string,id:string,actor:string,revision:number){
    const {rows:[row]}=await this.school.execute(sql`SELECT audience FROM platform.portal_announcements
      WHERE organization_id=${org} AND id=${id} AND revision=${revision} AND state IN ('draft','published') AND NOT survey`);
    if(!row)throw new NotFoundException();
    const audience=announcementAudienceInput.parse(row.audience);
    if(audience.template||audience.channelScope!=="academic"||audience.topic==="tuition"||audience.includeGuardians||audience.studentIds.length!==1)
      throw new ForbiddenException();
    const [student]=await this.resolveStudents(org,audience);
    if(!student)throw new ForbiddenException();
    const {rows:[contact]}=await this.school.execute<{phone:string}>(sql`
      WITH target AS (SELECT id,phone FROM platform.students WHERE organization_id=${org} AND id=${student.id}
        AND status='active' AND phone IS NOT NULL AND date_of_birth<=(now() AT TIME ZONE 'America/Sao_Paulo')::date-interval '18 years'),
      logged AS (INSERT INTO platform.announcement_contact_actions(organization_id,announcement_id,revision,student_id,actor_id)
        SELECT a.organization_id,a.id,a.revision,t.id,${actor} FROM platform.portal_announcements a CROSS JOIN target t
        WHERE a.organization_id=${org} AND a.id=${id} AND a.revision=${revision} AND a.state IN ('draft','published') RETURNING student_id)
      SELECT phone FROM target JOIN logged ON logged.student_id=target.id`);
    if(!contact)throw new ForbiddenException();
    return {phone:contact.phone};
  }

  async preview(org: string, raw: unknown,finance=false) {
    const audience = announcementAudienceInput.parse(raw);
    const students = await this.resolveStudents(org, audience);
    const financial=audience.channelScope==="financial";
      if(financial&&!finance)throw new ForbiddenException();
      const recipients=await this.recipientsFor(org,students.map(s=>s.id),financial?"financial":"academic",
        audience.includeGuardians||audience.channelScope!=="academic",audience.channelScope!=="academic");
    return { students: students.map((student) => ({ id: student.id, name: student.preferredName || student.fullName })),
      studentCount: students.length, accountCount: recipients.length };
  }

  async publish(org: string, announcementId: string, revision: number,finance=false) {
    return this.school.transaction(async (tx) => {
      const { rows: [announcement] } = await tx.execute<{title:string;message:string;state:string;revision:number;startsAt:string;expiresAt:string|null;audience:unknown}>(sql`SELECT title,message,state,revision,starts_at AS "startsAt",expires_at AS "expiresAt",audience
        FROM platform.portal_announcements WHERE organization_id=${org} AND id=${announcementId} FOR UPDATE`);
      if (!announcement || announcement.state !== "draft" || Number(announcement.revision) !== revision) throw new BadRequestException("Rascunho ausente, publicado ou alterado.");
      const audience = announcementAudienceInput.parse(announcement.audience);
      if(audience.template)throw new BadRequestException("Use o modelo em um novo aviso e revise o público.");
      const students = await this.resolveStudents(org, audience);
      const financial=audience.channelScope==="financial";
      if(financial&&!finance)throw new ForbiddenException();
      const recipients=await this.recipientsFor(org,students.map(s=>s.id),financial?"financial":"academic",
        audience.includeGuardians||audience.channelScope!=="academic",audience.channelScope!=="academic");
      for (const recipient of recipients) await tx.execute(sql`INSERT INTO platform.portal_notifications
        (organization_id,recipient_user_id,student_id,announcement_id,category,required_scope,source_key,title,message,href)
        VALUES (${org},${recipient.userId},${recipient.studentId},${announcementId},'announcement',${financial?"financial":"academic"},${`announcement:${announcementId}`},
          ${announcement.title},${announcement.message.replaceAll("{{inicio}}",new Date(announcement.startsAt).toLocaleDateString("pt-BR",{timeZone:"America/Sao_Paulo"})).replaceAll("{{titulo}}",()=>announcement.title)},'/portal/notifications' ) ON CONFLICT DO NOTHING`);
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

  private async academicNotices(org:string,user:string,dependents:Dependent[],settings:Awaited<ReturnType<PortalAnnouncements["settings"]>>){
    const keys:string[]=[];

    const ids=dependents.filter(d=>d.academicAccess).map(d=>d.id);
    if(!ids.length)return keys;
    const recipients=await this.recipientsFor(org,ids,"academic",true);
    for(const student of ids){
      const grant = recipients.find(r => r.userId === user && r.studentId === student);
      if (!grant) continue;
      const rows: {key:string;title:string;message:string;href:string}[] = [];
      if(settings.eventNoticesEnabled){
        const events=await this.events.portalEvents(org,student);
        for(const event of events){
          if(event.state!=="published"||!(Date.parse(String(event.endsAt))>Date.now()))continue;
          rows.push({key:"academic:event:"+event.id,title:"Evento publicado",
           message:String(event.name),href:"/portal/alunos/"+student+"/eventos/"});
        }
      }
      if(settings.scheduleChangesEnabled){
        const {changes}=await this.auth.schedule(user,student);
        for(const item of changes){
          rows.push({key:`academic:schedule:${item.classId}:${item.date}:${item.startsAt}:${item.status}`,
            title:item.status==="cancelled"?"Aula cancelada":"Aula remarcada",
            message:`${item.className} · ${item.date.split("-").reverse().join("/")} às ${item.startsAt}. Confira sua agenda.`,
            href:`/portal/alunos/${student}/horarios/`});
        }
      }
      if(settings.examInvitesEnabled){
        const {rows:exams}=await this.school.execute(sql`SELECT x.id,x.revision,x.exam_date::text AS day,d.name
          FROM platform.exam_participants p JOIN platform.graduation_exams x ON x.organization_id=p.organization_id AND x.id=p.exam_id
          JOIN platform.disciplines d ON d.organization_id=x.organization_id AND d.id=x.discipline_id
          WHERE p.organization_id=${org} AND p.student_id=${student} AND p.result='pending'
          AND x.exam_date>=(now() AT TIME ZONE 'America/Sao_Paulo')::date
          AND EXISTS(SELECT 1 FROM platform.enrollments e WHERE e.organization_id=p.organization_id AND e.student_id=p.student_id
            AND e.discipline_id=x.discipline_id AND e.status='active' AND x.exam_date BETWEEN e.start_date AND coalesce(e.end_date,'infinity'))`);
        for(const exam of exams)rows.push({key:`academic:exam:${exam.id}:${exam.revision}`,title:"Participação em exame",
          message:`${exam.name} · ${String(exam.day).split("-").reverse().join("/")}. Confira os detalhes com o professor.`,
          href:`/portal/alunos/${student}/progresso/`});
      }
      await this.school.transaction(async tx => {
        const periodic = await periodNotices(tx, org, student, user, grant);
        for (const key of periodic.keys) keys.push(student + ":" + key);
        for (const row of rows) keys.push(student + ":" + row.key);
        const pending = rows.concat(periodic.missing);
        if (!pending.length) return;
        await tx.execute(sql`INSERT INTO platform.portal_notifications
          (organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href)
          SELECT ${org},${user},${student},'announcement','academic',n.key,n.title,n.message,n.href
          FROM jsonb_to_recordset(${JSON.stringify(pending)}::jsonb) n(key text,title text,message text,href text)
          ORDER BY n.key ON CONFLICT DO NOTHING`);
      });
    }
    return keys;
  }

  private async visibleNotices(org: string, userId: string, dependents: Dependent[]) {
    const allowed = this.allowedScopes(dependents);
    if (!allowed.size) return null;
    const settings=await this.generate(org,userId,dependents);
    const academicKeys=await this.academicNotices(org,userId,dependents,settings);
    const studentIds = [...allowed.keys()];
    const trainingKeys:string[]=[];
    const {rows:answers}=await this.school.execute<{id:string;material:string;student:string}>(sql`
      SELECT q.id,q.student_id AS student,q.material_id AS material FROM platform.study_questions q
      JOIN platform.students s ON s.organization_id=q.organization_id AND s.id=q.student_id
      WHERE q.organization_id=${org} AND q.answered_at IS NOT NULL AND s.status='active'
        AND s.date_of_birth<=(now() AT TIME ZONE 'America/Sao_Paulo')::date-interval '18 years'
        AND q.student_id IN (${sql.join(studentIds.map(id=>sql`${id}::uuid`),sql`,`)})
        AND (SELECT questions FROM platform.study_preferences WHERE organization_id=q.organization_id AND material_id=q.material_id ORDER BY revision DESC LIMIT 1)
      ORDER BY q.answered_at DESC LIMIT 100`);
    const {rows:pending}=await this.school.execute(sql`SELECT 1 FROM platform.training_materials
      WHERE organization_id=${org} AND notify_students AND state='published' LIMIT 1`);
    if(pending.length||answers.length)for(const student of dependents){
      if(!student.academicAccess)continue;
      const recipients=await this.recipientsFor(org,[student.id],"academic",true);
      if(!recipients.some(r=>r.userId===userId))continue;
      const library=await this.library.listForStudent(org,userId,student.id,true);
      const replies=answers.filter(a=>a.student===student.id&&library.items.some(item=>item.id===a.material));
      if(replies.length&&(await this.recipientsFor(org,[student.id],"academic",false)).some(r=>r.userId===userId)){
        const authorized=replies.map(reply=>({key:"reply:"+reply.id,href:"/portal/alunos/"+student.id+"/biblioteca/?material="+reply.material}));
        for(const reply of authorized)trainingKeys.push(student.id+":"+reply.key);
        await this.school.execute(sql`INSERT INTO platform.portal_notifications
          (organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href)
          SELECT ${org},${userId},${student.id},'training','academic',reply.key,'Resposta do professor','Consulte sua dúvida no material de estudo.',reply.href
          FROM jsonb_to_recordset(${JSON.stringify(authorized)}::jsonb) AS reply(key text,href text)
          ON CONFLICT (organization_id,recipient_user_id,student_id,source_key) DO NOTHING`);
      }
      for(const item of library.items){
        if(!item.notifyStudents)continue;
        const target=item.targets[0];
        const key='training:'+item.id;
        trainingKeys.push(student.id+':'+key);
        const message='Novo conteúdo em '+target.disciplineName+' · '+target.graduationName;
        const href='/portal/alunos/'+student.id+'/biblioteca/?material='+item.id;
        await this.school.execute(sql`INSERT INTO platform.portal_notifications
          (organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href)
          VALUES (${org},${userId},${student.id},'training','academic',${key},${item.title},${message},${href})
          ON CONFLICT (organization_id,recipient_user_id,student_id,source_key) DO UPDATE
          SET title=excluded.title,message=excluded.message
          WHERE (platform.portal_notifications.title,platform.portal_notifications.message) IS DISTINCT FROM (excluded.title,excluded.message)`);
      }
    }
    // Filter permissions before counting, pagination and individual or bulk reads.
    const scopes = [...allowed].flatMap(([id, grants]) => [...grants].map(scope => id + ":" + scope));
    return sql`SELECT n.id,n.student_id AS "studentId",s.full_name AS "studentName",n.category,
      n.required_scope AS "requiredScope",n.title,n.message,n.href,n.created_at AS "createdAt",n.read_at AS "readAt"
      FROM platform.portal_notifications n JOIN platform.students s ON s.organization_id=n.organization_id AND s.id=n.student_id
      LEFT JOIN platform.portal_announcements a ON a.organization_id=n.organization_id AND a.id=n.announcement_id
      WHERE n.organization_id=${org} AND n.recipient_user_id=${userId} AND n.student_id IN (${sql.join(studentIds.map((id) => sql`${id}::uuid`), sql`, `)})
        AND (n.source_key NOT LIKE 'academic:%' OR (n.student_id::text||':'||n.source_key) IN (SELECT jsonb_array_elements_text(${JSON.stringify(academicKeys)}::jsonb)))
        AND (n.category<>'training' OR (n.student_id::text||':'||n.source_key) IN (SELECT jsonb_array_elements_text(${JSON.stringify(trainingKeys)}::jsonb)))
        AND (n.student_id::text||':'||n.required_scope) IN (SELECT jsonb_array_elements_text(${JSON.stringify(scopes)}::jsonb))
        AND (n.announcement_id IS NULL OR
          (a.state='published' AND a.starts_at<=now() AND (a.expires_at IS NULL OR a.expires_at>now())))`;
  }

  async inbox(org: string, userId: string, dependents: Dependent[], unreadOnly = false, before?: string) {
    const visible = await this.visibleNotices(org, userId, dependents);
    if (!visible) return { items: [], unreadCount: 0, nextCursor: null };
    const pageSize = 200;
    // Resolve the cursor within the authorized set, keeping PostgreSQL timestamp precision.
    const cursor = before ? sql`AND ("createdAt",id) < (SELECT "createdAt",id FROM visible WHERE id=${before})` : sql``;
    const {rows} = await this.school.execute(sql`WITH visible AS (${visible})
      SELECT *, (SELECT count(*)::int FROM visible WHERE "readAt" IS NULL) AS unread
      FROM visible WHERE (${!unreadOnly} OR "readAt" IS NULL) ${cursor}
      ORDER BY "createdAt" DESC,id DESC LIMIT ${pageSize + 1}`);
    const items = rows.slice(0, pageSize).map(({unread, ...item}) => item);
    return { items, unreadCount: Number(rows[0]?.unread ?? 0),
      nextCursor: rows.length > pageSize ? String(items.at(-1)?.id) : null };
  }

  async markRead(org: string, userId: string, notificationId: string, dependents: Dependent[]) {
    const visible = await this.visibleNotices(org, userId, dependents);
    if (!visible) throw new NotFoundException("Notificação indisponível.");
    const {rows} = await this.school.execute(sql`WITH visible AS (${visible})
      UPDATE platform.portal_notifications SET read_at=coalesce(read_at,now())
      WHERE organization_id=${org} AND recipient_user_id=${userId} AND id=${notificationId}
        AND id IN (SELECT id FROM visible) RETURNING id`);
    if (!rows.length) throw new NotFoundException("Notificação indisponível.");
    return { status: "read" };
  }

  async markAllRead(org: string, userId: string, dependents: Dependent[]) {
    const visible = await this.visibleNotices(org, userId, dependents);
    if (!visible) return { updated: 0 };
    const {rows} = await this.school.execute(sql`WITH visible AS (${visible})
      UPDATE platform.portal_notifications SET read_at=now()
      WHERE organization_id=${org} AND recipient_user_id=${userId} AND read_at IS NULL
        AND id IN (SELECT id FROM visible) RETURNING id`);
    return { updated: rows.length };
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
    if(audience.enrollmentId||audience.disciplineId||audience.classId||audience.graduationId)filters.push(sql`EXISTS(
      SELECT 1 FROM platform.enrollments e WHERE e.organization_id=s.organization_id AND e.student_id=s.id AND e.status='active'
        AND (now() AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN e.start_date AND coalesce(e.end_date,'infinity')
        AND (${audience.enrollmentId}::uuid IS NULL OR e.id=${audience.enrollmentId})
        AND (${audience.disciplineId}::uuid IS NULL OR e.discipline_id=${audience.disciplineId})
        AND (${audience.classId}::uuid IS NULL OR EXISTS(SELECT 1 FROM platform.enrollment_classes ec WHERE ec.organization_id=e.organization_id
          AND ec.class_id=${audience.classId} AND ec.enrollment_id=e.id AND ec.ended_at IS NULL))
        AND (${audience.graduationId}::uuid IS NULL OR EXISTS(SELECT 1 FROM platform.progression_current pc WHERE pc.organization_id=e.organization_id
          AND pc.student_id=e.student_id AND pc.discipline_id=e.discipline_id AND pc.level_id=${audience.graduationId}))
    )`);
    if (audience.ageGroup !== "all") filters.push(audience.ageGroup === "adult"
      ? sql`s.date_of_birth <= ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date`
      : sql`s.date_of_birth > ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date`);
    const { rows } = await this.school.execute<{id:string;fullName:string;preferredName:string|null;dateOfBirth:string}>(sql`SELECT s.id,s.full_name AS "fullName",s.preferred_name AS "preferredName",s.date_of_birth AS "dateOfBirth"
      FROM platform.students s WHERE ${sql.join(filters, sql` AND `)} ORDER BY s.full_name,s.id LIMIT 5000`);
    return rows.map((student) => ({ ...student, id: String(student.id) }));
  }

  async recipientsFor(org: string, studentIds: string[], scope: "academic" | "financial" | "contract", includeGuardians: boolean,guardiansOnly=false) {
    if (!studentIds.length) return [];
    const field = scope === "academic" ? "academic_access" : scope === "financial" ? "financial_access" : "contract_access";
    const { rows: grants } = await this.core.execute(sql`SELECT pa.user_id AS "userId",pa.student_id AS "studentId",pa.access_kind AS kind,pa.guardian_id AS "guardianId",
        pa.id AS "accessId",pa.created_at::text AS "grantedAt"
      FROM platform.portal_access pa JOIN platform.portal_accounts a ON a.organization_id=pa.organization_id AND a.user_id=pa.user_id AND a.status='active'
      JOIN platform.users u ON u.id=pa.user_id AND u.is_active
      WHERE pa.organization_id=${org} AND pa.student_id IN (${sql.join(studentIds.map((id) => sql`${id}::uuid`), sql`, `)})
        AND pa.revoked_at IS NULL AND pa.${sql.raw(field)} AND (pa.access_kind='student' OR ${includeGuardians}) AND (NOT ${guardiansOnly} OR pa.access_kind<>'student') ORDER BY pa.created_at,pa.id`);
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
      .map((grant) => ({ userId: String(grant.userId), studentId: String(grant.studentId), accessId: String(grant.accessId), grantedAt: String(grant.grantedAt) }));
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
    return settings;
  }
}
