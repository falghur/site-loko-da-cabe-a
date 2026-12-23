import {ConflictException,HttpException,HttpStatus,Inject,Injectable,NotFoundException} from '@nestjs/common';import {createHmac} from 'node:crypto';import {sql} from '@platform/database';import type {z} from 'zod';import {authSecret} from '../../../core/auth/auth.service.js';import {DatabaseService} from '../../../core/database/database.service.js';import type {submission,updateInquiry,conversion} from './contracts.js';
type Submission=z.infer<typeof submission>;type Update=z.infer<typeof updateInquiry>;type Conversion=z.infer<typeof conversion>;
@Injectable() export class Inquiries {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}private get db(){return this.database.connections.martialArts.db;}
 async submit(v:Submission){if(v.honeypot)return {accepted:true};return this.db.transaction(async tx=>{
  const {rows:[settings]}=await tx.execute(sql`SELECT experimental_enabled AS enabled FROM platform.school_settings WHERE organization_id=${v.organizationId} AND published FOR SHARE`);if(!settings?.enabled)throw new ConflictException('A solicitação de aula experimental está indisponível.');
  if(v.disciplineId){const {rows:[d]}=await tx.execute(sql`SELECT id FROM platform.disciplines WHERE organization_id=${v.organizationId} AND id=${v.disciplineId} AND active AND published FOR SHARE`);if(!d)throw new ConflictException('Modalidade indisponível.');}
  if(v.classId){const {rows:[c]}=await tx.execute(sql`SELECT id FROM platform.classes WHERE organization_id=${v.organizationId} AND id=${v.classId} AND active AND public_schedule AND (${v.disciplineId}::uuid IS NULL OR discipline_id=${v.disciplineId}::uuid) AND EXISTS (SELECT 1 FROM platform.disciplines d WHERE d.organization_id=platform.classes.organization_id AND d.id=platform.classes.discipline_id AND d.active AND d.published) FOR SHARE`);if(!c)throw new ConflictException('Turma indisponível.');}
  const {rows:[existing]}=await tx.execute(sql`SELECT id FROM platform.experimental_inquiries WHERE organization_id=${v.organizationId} AND submission_key=${v.submissionKey}`);if(existing)throw new ConflictException('Esta solicitação já foi recebida.');
  const hash=createHmac('sha256',authSecret()).update(v.organizationId+':'+v.phone).digest('hex');await tx.execute(sql`DELETE FROM platform.experimental_inquiry_limits WHERE organization_id=${v.organizationId} AND window_started<now()-interval '1 day'`);
  const {rows:[limit]}=await tx.execute(sql`INSERT INTO platform.experimental_inquiry_limits (organization_id,contact_hash,window_started,attempts) VALUES (${v.organizationId},${hash},now(),1) ON CONFLICT (organization_id,contact_hash) DO UPDATE SET attempts=CASE WHEN platform.experimental_inquiry_limits.window_started<now()-interval '1 hour' THEN 1 ELSE platform.experimental_inquiry_limits.attempts+1 END,window_started=CASE WHEN platform.experimental_inquiry_limits.window_started<now()-interval '1 hour' THEN now() ELSE platform.experimental_inquiry_limits.window_started END RETURNING attempts`);if(Number(limit.attempts)>5)throw new HttpException('Muitas solicitações. Tente novamente mais tarde.',HttpStatus.TOO_MANY_REQUESTS);
  const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.experimental_inquiries (organization_id,name,phone,email,discipline_id,class_id,preferred_date,preferred_schedule,message,guardian_name,guardian_phone,submission_key,referral_id,campaign_id) VALUES (${v.organizationId},${v.name},${v.phone},${v.email},${v.disciplineId},${v.classId},${v.preferredDate},${v.preferredSchedule},${v.message},${v.guardianName},${v.guardianPhone},${v.submissionKey},
    (SELECT r.id FROM platform.school_referrals r JOIN platform.students s ON s.organization_id=r.organization_id AND s.id=r.student_id
      WHERE r.organization_id=${v.organizationId} AND r.id=${v.referral??null} AND r.revoked_at IS NULL AND s.status='active'
      AND s.date_of_birth<=(now() AT TIME ZONE 'America/Sao_Paulo')::date-interval '18 years'
      AND EXISTS(SELECT 1 FROM platform.enrollments e WHERE e.organization_id=s.organization_id AND e.student_id=s.id
        AND e.status='active' AND (now() AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN e.start_date AND coalesce(e.end_date,'infinity'))),
    (SELECT id FROM (SELECT id,state,content FROM platform.school_editorial_versions WHERE organization_id=${v.organizationId} AND id=${v.campaign??null}
      AND state<>'draft' ORDER BY revision DESC LIMIT 1) c WHERE state='published' AND content->>'kind'='campaign'
      AND (now() AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN coalesce((content->>'starts')::date,'-infinity') AND coalesce((content->>'ends')::date,'infinity'))) RETURNING id`);await tx.execute(sql`INSERT INTO platform.experimental_inquiry_events (organization_id,inquiry_id,event_type,revision) VALUES (${v.organizationId},${row.id},'submitted',1)`);return {accepted:true};
 });}
 async list(org:string,page:number,referral?:string,search?:string){const {rows}=await this.db.execute(sql`SELECT id,name,${search?sql`NULL`:sql`phone`} AS phone,status,campaign_id AS campaign,referral_id AS referral,referral_id IS NOT NULL AS referred,scheduled_at AS "scheduledAt",created_at AS "createdAt",revision FROM platform.experimental_inquiries WHERE organization_id=${org} AND (${search??null}::text IS NULL OR strpos(lower(name),lower(${search??null}))>0) AND (${referral??null}::uuid IS NULL OR referral_id=${referral??null}) ORDER BY created_at DESC,id LIMIT 21 OFFSET ${(page-1)*20}`);return {items:rows.slice(0,20).map(row=>search?{id:row.id,name:row.name}:row),hasNext:rows.length>20,page};}
 async detail(org:string,id:string){const {rows:[r]}=await this.db.execute(sql`SELECT id,name,phone,email,discipline_id AS "disciplineId",class_id AS "classId",preferred_date AS "preferredDate",preferred_schedule AS "preferredSchedule",message,guardian_name AS "guardianName",guardian_phone AS "guardianPhone",status,scheduled_at AS "scheduledAt",observations,student_id AS "studentId",enrollment_id AS "enrollmentId",revision,created_at AS "createdAt" FROM platform.experimental_inquiries WHERE organization_id=${org} AND id=${id}`);if(!r)throw new NotFoundException('Solicitação não encontrada.');
  const {rows:events}=await this.db.execute<{actor:string|null;kind:string;at:string}>(sql`
    SELECT actor_id AS actor,event_type AS kind,created_at AS at FROM platform.experimental_inquiry_events
    WHERE organization_id=${org} AND inquiry_id=${id} ORDER BY created_at DESC,id LIMIT 100`);
  const actors=[...new Set(events.flatMap(event=>event.actor?[event.actor]:[]))];
  const operators=new Map<string,string>();
  if(actors.length){
    const {rows}=await this.database.connections.core.db.execute<{id:string;name:string}>(sql`
      SELECT u.id,u.name FROM platform.users u JOIN platform.memberships m ON m.user_id=u.id AND m.organization_id=${org}
      WHERE m.is_active AND u.is_active AND u.id IN (${sql.join(actors.map(a=>sql`${a}::uuid`),sql`,`)})`);
    for(const row of rows)operators.set(row.id,row.name);
  }
  const {rows:[assessment]}=await this.db.execute(sql`SELECT submitted_at IS NOT NULL AS complete
    FROM platform.assessments WHERE organization_id=${org} AND inquiry_id=${id} AND erased_at IS NULL
    ORDER BY expires_at DESC,id DESC LIMIT 1`);
  return {...r,questionnaire:assessment?.complete?"Concluído":assessment?"Pendente":"Não solicitado",
    history:events.map(e=>({kind:e.kind,at:e.at,operator:e.actor?operators.get(e.actor)??"Equipe da escola":null}))};
 }
 async manualContact(org:string,id:string,actor:string,action="whatsapp_open"){
  const {rows:[row]}=await this.db.execute(sql`INSERT INTO platform.experimental_inquiry_events
    (organization_id,inquiry_id,actor_id,event_type,revision)
    SELECT organization_id,id,${actor},${action},revision FROM platform.experimental_inquiries
    WHERE organization_id=${org} AND id=${id} RETURNING id`);
  if(!row)throw new NotFoundException();
  return row;}
 async update(org:string,id:string,actor:string,v:Update){return this.db.transaction(async tx=>{
  if(v.status==='scheduled'){
    if(!v.classId||!v.scheduledAt)throw new ConflictException("Selecione turma e horário.");
    const {rows:[slot]}=await tx.execute(sql`WITH local_time AS (
      SELECT ${v.scheduledAt}::timestamptz AT TIME ZONE coalesce((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo') AS instant
    ) SELECT 1 FROM platform.classes c CROSS JOIN local_time t WHERE c.organization_id=${org} AND c.id=${v.classId} AND c.active AND (
       EXISTS(SELECT 1 FROM platform.class_sessions cs WHERE cs.organization_id=c.organization_id AND cs.class_id=c.id
         AND cs.status<>'cancelled' AND cs.session_date+cs.starts_at=t.instant)
       OR EXISTS(SELECT 1 FROM platform.class_weekly_sessions w WHERE w.organization_id=c.organization_id AND w.class_id=c.id
         AND w.weekday=extract(dow FROM t.instant) AND w.starts_at=t.instant::time AND NOT EXISTS(
          SELECT 1 FROM platform.class_sessions cs WHERE cs.organization_id=c.organization_id AND cs.class_id=c.id
           AND cs.occurrence_date=t.instant::date AND (cs.source_weekly_session_id=w.id OR cs.occurrence_starts_at=w.starts_at)))
    ) FOR SHARE OF c`);
    if(!slot)throw new ConflictException("Use o início de uma aula programada e não cancelada.");
  }
  if(v.classId){const {rows:[c]}=await tx.execute(sql`SELECT id FROM platform.classes WHERE organization_id=${org} AND id=${v.classId} AND (${v.disciplineId}::uuid IS NULL OR discipline_id=${v.disciplineId}::uuid) FOR SHARE`);if(!c)throw new ConflictException('Turma incompatível.');}const {rows:[r]}=await tx.execute(sql`UPDATE platform.experimental_inquiries SET status=${v.status},discipline_id=${v.disciplineId},class_id=${v.classId},scheduled_at=${v.scheduledAt},observations=${v.observations},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND revision=${v.revision} AND student_id IS NULL RETURNING revision`);if(!r)throw new ConflictException('Solicitação ausente, convertida ou alterada.');await tx.execute(sql`INSERT INTO platform.experimental_inquiry_events (organization_id,inquiry_id,actor_id,event_type,revision) VALUES (${org},${id},${actor},'updated',${v.revision+1})`);return r;});}
 async convert(org:string,id:string,actor:string,v:Conversion){return this.db.transaction(async tx=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org}, 1012))`);
  const {rows:[inquiry]}=await tx.execute(sql`SELECT name,phone,email,guardian_name AS "guardianName",guardian_phone AS "guardianPhone",student_id AS "studentId",enrollment_id AS "enrollmentId",revision FROM platform.experimental_inquiries WHERE organization_id=${org} AND id=${id} FOR UPDATE`);if(!inquiry)throw new NotFoundException('Solicitação não encontrada.');
  if(inquiry.studentId)return {studentId:inquiry.studentId,enrollmentId:inquiry.enrollmentId,created:false};
  if(Number(inquiry.revision)!==v.revision)throw new ConflictException('Solicitação alterada. Atualize e tente novamente.');
  const {rows:[minor]}=await tx.execute(sql`SELECT ${v.dateOfBirth}::date > (CURRENT_DATE - interval '18 years')::date AS minor`);if(minor.minor&&!inquiry.guardianName)throw new ConflictException('Informe responsável antes de converter um menor.');
  const {rows:[duplicate]}=await tx.execute(sql`SELECT id FROM platform.students WHERE organization_id=${org} AND lower(btrim(full_name))=lower(btrim(${inquiry.name}::text)) AND phone=${inquiry.phone} LIMIT 1`);if(duplicate)throw new ConflictException('Possível aluno existente. Revise o cadastro antes de converter.');
  const {rows:[discipline]}=await tx.execute(sql`SELECT id FROM platform.disciplines WHERE organization_id=${org} AND id=${v.disciplineId} AND active FOR SHARE`);if(!discipline)throw new ConflictException('Modalidade indisponível.');
  for(const classId of v.classIds){const {rows:[klass]}=await tx.execute(sql`SELECT capacity FROM platform.classes WHERE organization_id=${org} AND id=${classId} AND discipline_id=${v.disciplineId} AND active FOR UPDATE`);if(!klass)throw new ConflictException('Turma indisponível.');const {rows:[count]}=await tx.execute(sql`SELECT count(*)::int AS total FROM platform.enrollment_classes ec JOIN platform.enrollments e ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id WHERE ec.organization_id=${org} AND ec.class_id=${classId} AND ec.ended_at IS NULL AND e.status IN ('active','suspended')`);if(klass.capacity !== null && Number(count.total)>=Number(klass.capacity))throw new ConflictException('A turma atingiu a capacidade.');}
  const {rows:[student]}=await tx.execute(sql`INSERT INTO platform.students (organization_id,full_name,date_of_birth,phone,email,enrollment_date,status) VALUES (${org},${inquiry.name},${v.dateOfBirth},${inquiry.phone},${inquiry.email},${v.startDate},'active') RETURNING id`);
  if(inquiry.guardianName){const {rows:[guardian]}=await tx.execute(sql`INSERT INTO platform.guardians (organization_id,name,phone) VALUES (${org},${inquiry.guardianName},${inquiry.guardianPhone}) RETURNING id`);await tx.execute(sql`INSERT INTO platform.student_guardians (organization_id,student_id,guardian_id,relationship,authorized_contact) VALUES (${org},${student.id},${guardian.id},'Responsável informado',false)`);}
  const {rows:[enrollment]}=await tx.execute(sql`INSERT INTO platform.enrollments (organization_id,student_id,discipline_id,start_date,status) VALUES (${org},${student.id},${v.disciplineId},${v.startDate},'active') RETURNING id`);
  await tx.execute(sql`INSERT INTO platform.enrollment_status_history (organization_id,enrollment_id,status,actor_id) VALUES (${org},${enrollment.id},'active',${actor})`);
  for(const classId of v.classIds)await tx.execute(sql`INSERT INTO platform.enrollment_classes (organization_id,enrollment_id,class_id) VALUES (${org},${enrollment.id},${classId})`);
  await tx.execute(sql`UPDATE platform.experimental_inquiries SET student_id=${student.id},enrollment_id=${enrollment.id},status='converted',revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id}`);
  await tx.execute(sql`INSERT INTO platform.experimental_inquiry_events (organization_id,inquiry_id,actor_id,event_type,revision) VALUES (${org},${id},${actor},'converted',${v.revision+1})`);
  await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'student',${student.id},'created_from_inquiry',1),(${org},${actor},'enrollment',${enrollment.id},'created_from_inquiry',1)`);
  return {studentId:student.id,enrollmentId:enrollment.id,created:true};
 });}
}
