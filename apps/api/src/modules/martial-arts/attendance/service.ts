import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from '@platform/database';
import type { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';
import type { sessionInput,markInput } from './contracts.js';
type Session=z.infer<typeof sessionInput>;type Mark=z.infer<typeof markInput>;
@Injectable()
export class Attendance {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}
 private get db(){return this.database.connections.martialArts.db;}
 async sessions(org:string,from:string,to:string,assignedUserId?:string){const {rows}=await this.db.execute(sql`SELECT cs.id,cs.class_id AS "classId",c.name AS "className",cs.session_date AS date,to_char(cs.starts_at,'HH24:MI') AS "startsAt",to_char(cs.ends_at,'HH24:MI') AS "endsAt",cs.status,cs.revision,(SELECT count(*)::int FROM platform.attendance a WHERE a.organization_id=cs.organization_id AND a.session_id=cs.id) AS "markedCount" FROM platform.class_sessions cs JOIN platform.classes c ON c.organization_id=cs.organization_id AND c.id=cs.class_id WHERE cs.organization_id=${org} AND cs.session_date BETWEEN ${from} AND ${to} AND (${assignedUserId??null}::uuid IS NULL OR EXISTS (SELECT 1 FROM platform.class_instructors ci JOIN platform.instructors i ON i.organization_id=ci.organization_id AND i.id=ci.instructor_id WHERE ci.organization_id=cs.organization_id AND ci.class_id=cs.class_id AND i.platform_user_id=${assignedUserId??null} AND i.active)) ORDER BY cs.session_date DESC,cs.starts_at,cs.id LIMIT 200`);return {items:rows,limited:rows.length===200};}
 async saveSession(org:string,id:string|null,actor:string,input:Session){return this.db.transaction(async tx=>{
  const sourceWeeklySessionId=input.sourceWeeklySessionId??null,occurrenceDate=input.occurrenceDate??null;
  const {rows:[klass]}=await tx.execute(sql`SELECT id FROM platform.classes WHERE organization_id=${org} AND id=${input.classId} FOR SHARE`);if(!klass)throw new NotFoundException('Turma não encontrada.');
  if(input.substituteInstructorId){const {rows:[instructor]}=await tx.execute(sql`SELECT id FROM platform.instructors WHERE organization_id=${org} AND id=${input.substituteInstructorId} AND active FOR SHARE`);if(!instructor)throw new ConflictException('Professor substituto indisponível.');}
  let source:{id:string;weekday:number;startsAt:string;endsAt:string}|null=null;
  if(sourceWeeklySessionId&&occurrenceDate){const {rows:[row]}=await tx.execute(sql`SELECT id,weekday,to_char(starts_at,'HH24:MI') AS "startsAt",to_char(ends_at,'HH24:MI') AS "endsAt" FROM platform.class_weekly_sessions WHERE organization_id=${org} AND class_id=${input.classId} AND id=${sourceWeeklySessionId} FOR SHARE`);if(!row)throw new ConflictException('Horário semanal não pertence a esta turma.');const date=new Date(`${occurrenceDate}T00:00:00Z`).getUTCDay();if(date!==Number(row.weekday))throw new ConflictException('A data de ocorrência não corresponde ao dia do horário semanal.');source={id:String(row.id),weekday:Number(row.weekday),startsAt:String(row.startsAt),endsAt:String(row.endsAt)};if(input.status==='cancelled'&&(input.date!==occurrenceDate||input.startsAt!==source.startsAt||input.endsAt!==source.endsAt))throw new ConflictException('Uma ocorrência cancelada deve manter a data e o horário originais.');if(input.status==='rescheduled'&&input.date===occurrenceDate&&input.startsAt===source.startsAt&&input.endsAt===source.endsAt)throw new ConflictException('Informe a nova data ou horário da remarcação.');}
  else if(sourceWeeklySessionId||occurrenceDate||input.status==='cancelled'||input.status==='rescheduled'||input.substituteInstructorId)throw new ConflictException('Cancelamentos, remarcações e substituições precisam referenciar um horário semanal.');
  let saved:string;
  if(id){const {rows:[row]}=await tx.execute(sql`UPDATE platform.class_sessions SET session_date=${input.date},starts_at=${input.startsAt},ends_at=${input.endsAt},status=${input.status},substitute_instructor_id=${input.substituteInstructorId},note=${input.note},source_weekly_session_id=${source?.id??null},occurrence_date=${occurrenceDate},occurrence_weekday=${source?.weekday??null},occurrence_starts_at=${source?.startsAt??null},occurrence_ends_at=${source?.endsAt??null},revision=revision+1 WHERE organization_id=${org} AND id=${id} AND class_id=${input.classId} AND revision=${input.revision} RETURNING id`);if(!row)throw new ConflictException('Sessão ausente ou alterada. Atualize e tente novamente.');saved=String(row.id);}
  else {if(input.revision!==0)throw new ConflictException('Revisão inválida.');const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.class_sessions (organization_id,class_id,session_date,starts_at,ends_at,status,substitute_instructor_id,note,source_weekly_session_id,occurrence_date,occurrence_weekday,occurrence_starts_at,occurrence_ends_at) VALUES (${org},${input.classId},${input.date},${input.startsAt},${input.endsAt},${input.status},${input.substituteInstructorId},${input.note},${source?.id??null},${occurrenceDate},${source?.weekday??null},${source?.startsAt??null},${source?.endsAt??null}) RETURNING id`);saved=String(row.id);}
  await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'session',${saved},${id?'updated':'created'},${input.revision+1})`);
  return {id:saved,revision:input.revision+1};
 });}
 async roster(org:string,sessionId:string){
  const {rows:[session]}=await this.db.execute(sql`SELECT id,class_id AS "classId",session_date AS date,to_char(starts_at,'HH24:MI') AS "startsAt",to_char(ends_at,'HH24:MI') AS "endsAt",status,revision,substitute_instructor_id AS "substituteInstructorId",note,source_weekly_session_id AS "sourceWeeklySessionId",occurrence_date AS "occurrenceDate",occurrence_weekday AS "occurrenceWeekday",to_char(occurrence_starts_at,'HH24:MI') AS "occurrenceStartsAt",to_char(occurrence_ends_at,'HH24:MI') AS "occurrenceEndsAt" FROM platform.class_sessions WHERE organization_id=${org} AND id=${sessionId}`);if(!session)throw new NotFoundException('Sessão não encontrada.');
  const {rows}=await this.db.execute(sql`SELECT s.id,s.full_name AS "fullName",s.preferred_name AS "preferredName",a.status,a.revision FROM platform.students s JOIN platform.enrollments e ON e.organization_id=s.organization_id AND e.student_id=s.id JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id JOIN platform.class_sessions cs ON cs.organization_id=ec.organization_id AND cs.class_id=ec.class_id LEFT JOIN platform.attendance a ON a.organization_id=s.organization_id AND a.student_id=s.id AND a.session_id=cs.id WHERE cs.organization_id=${org} AND cs.id=${sessionId} AND e.start_date<=cs.session_date AND (e.end_date IS NULL OR e.end_date>=cs.session_date) AND (ec.started_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo'))::date<=cs.session_date AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo'))::date>=cs.session_date) AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id AND h.enrollment_id=e.id AND h.effective_at < ((cs.session_date+1)::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo')) ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),'unknown')='active' ORDER BY s.full_name,s.id`);
  return {session,students:rows};
 }
 async mark(org:string,sessionId:string,actor:string,input:Mark){return this.db.transaction(async tx=>{
  const {rows:[session]}=await tx.execute(sql`SELECT id,status FROM platform.class_sessions WHERE organization_id=${org} AND id=${sessionId} FOR UPDATE`);if(!session)throw new NotFoundException('Sessão não encontrada.');if(session.status==='cancelled')throw new ConflictException('Não é possível registrar presença em sessão cancelada.');
  const {rows:[eligible]}=await tx.execute(sql`SELECT 1 FROM platform.enrollments e JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id JOIN platform.class_sessions cs ON cs.organization_id=ec.organization_id AND cs.class_id=ec.class_id WHERE cs.organization_id=${org} AND cs.id=${sessionId} AND e.student_id=${input.studentId} AND e.start_date<=cs.session_date AND (e.end_date IS NULL OR e.end_date>=cs.session_date) AND (ec.started_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo'))::date<=cs.session_date AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo'))::date>=cs.session_date) AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id AND h.enrollment_id=e.id AND h.effective_at < ((cs.session_date+1)::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo')) ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),'unknown')='active' LIMIT 1`);if(!eligible)throw new ConflictException('Aluno não estava matriculado nesta turma na data da sessão.');
  const {rows:[current]}=await tx.execute(sql`SELECT status,revision FROM platform.attendance WHERE organization_id=${org} AND session_id=${sessionId} AND student_id=${input.studentId} FOR UPDATE`);
  if(Number(current?.revision??0)!==input.revision)throw new ConflictException('Presença alterada. Atualize e tente novamente.');
  await tx.execute(sql`INSERT INTO platform.attendance (organization_id,session_id,student_id,status,revision,updated_by) VALUES (${org},${sessionId},${input.studentId},${input.status},${input.revision+1},${actor}) ON CONFLICT (organization_id,session_id,student_id) DO UPDATE SET status=excluded.status,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now()`);
  await tx.execute(sql`INSERT INTO platform.attendance_events (organization_id,session_id,student_id,actor_id,previous_status,new_status,revision) VALUES (${org},${sessionId},${input.studentId},${actor},${current?.status??null},${input.status},${input.revision+1})`);
  return {revision:input.revision+1};
 });}
 async history(org:string,studentId:string,from:string,to:string){const {rows}=await this.db.execute(sql`SELECT cs.session_date AS date,cs.status AS "sessionStatus",c.name AS class,a.status FROM platform.attendance a JOIN platform.class_sessions cs ON cs.organization_id=a.organization_id AND cs.id=a.session_id JOIN platform.classes c ON c.organization_id=cs.organization_id AND c.id=cs.class_id WHERE a.organization_id=${org} AND a.student_id=${studentId} AND cs.session_date BETWEEN ${from} AND ${to} ORDER BY cs.session_date DESC,cs.id LIMIT 200`);const counted=rows.filter(row=>row.sessionStatus!=='cancelled'&&row.status!=='excused');const present=counted.filter(row=>row.status==='present'||row.status==='late').length;return {items:rows,summary:{counted:counted.length,present,percentage:counted.length?Math.round(present*10000/counted.length)/100:null},limited:rows.length===200};}

 async classHistory(org:string,classId:string,from:string,to:string){
  const {rows:candidates}=await this.db.execute(sql`
   WITH scoped AS (
    SELECT cs.id,cs.class_id AS "classId",c.name AS "className",cs.session_date AS date,
      to_char(cs.starts_at,'HH24:MI') AS "startsAt",to_char(cs.ends_at,'HH24:MI') AS "endsAt",cs.status
    FROM platform.class_sessions cs JOIN platform.classes c ON c.organization_id=cs.organization_id AND c.id=cs.class_id
    WHERE cs.organization_id=${org} AND cs.class_id=${classId} AND cs.session_date BETWEEN ${from} AND ${to}
    ORDER BY cs.session_date DESC,cs.starts_at,cs.id LIMIT 201
   ), eligible AS (
    SELECT ss.id AS session_id,count(DISTINCT e.student_id)::int AS eligible_count
    FROM scoped ss
    JOIN platform.enrollment_classes ec ON ec.organization_id=${org} AND ec.class_id=ss."classId"
    JOIN platform.enrollments e ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id
    WHERE e.start_date<=ss.date AND (e.end_date IS NULL OR e.end_date>=ss.date)
      AND (ec.started_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date<=ss.date
      AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date>=ss.date)
      AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id AND h.enrollment_id=e.id
        AND h.effective_at < ((ss.date+1)::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))
        ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),'unknown')='active'
    GROUP BY ss.id
   ), counts AS (
    SELECT a.session_id,count(*)::int AS marked,
      count(*) FILTER (WHERE a.status='present')::int AS present,
      count(*) FILTER (WHERE a.status='late')::int AS late,
      count(*) FILTER (WHERE a.status='absent')::int AS absent,
      count(*) FILTER (WHERE a.status='excused')::int AS excused
    FROM platform.attendance a JOIN scoped ss ON ss.id=a.session_id WHERE a.organization_id=${org} GROUP BY a.session_id
   )
   SELECT ss.*,coalesce(e.eligible_count,0)::int AS eligible,
    CASE WHEN ss.status<>'cancelled' THEN greatest(coalesce(e.eligible_count,0)-coalesce(c.marked,0),0) ELSE 0 END::int AS unmarked,
    CASE WHEN ss.status<>'cancelled' THEN coalesce(c.present,0) ELSE 0 END::int AS present,
    CASE WHEN ss.status<>'cancelled' THEN coalesce(c.late,0) ELSE 0 END::int AS late,
    CASE WHEN ss.status<>'cancelled' THEN coalesce(c.absent,0) ELSE 0 END::int AS absent,
    CASE WHEN ss.status<>'cancelled' THEN coalesce(c.excused,0) ELSE 0 END::int AS excused
   FROM scoped ss LEFT JOIN eligible e ON e.session_id=ss.id LEFT JOIN counts c ON c.session_id=ss.id
   ORDER BY ss.date DESC,ss."startsAt",ss.id LIMIT 200`);
  const totals={present:0,late:0,absent:0,excused:0,unmarked:0};
  for(const row of candidates)for(const key of Object.keys(totals) as (keyof typeof totals)[])totals[key]+=Number(row[key]??0);
  const counted=totals.present+totals.late+totals.absent;
  return {items:candidates,limited:candidates.length===200,summary:{...totals,counted,percentage:counted?Math.round((totals.present+totals.late)*10000/counted)/100:null}};
 }
}
