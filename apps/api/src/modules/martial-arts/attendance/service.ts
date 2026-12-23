import type {MartialTransaction} from "../database-types.js";
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from '@platform/database';
import type { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';
import type { closureInput,sessionInput,markInput } from './contracts.js';
import { attendanceSummaryQuery } from './credit-query.js';
type Session=z.infer<typeof sessionInput>;type Mark=z.infer<typeof markInput>;
// The enclosing query scopes e, ec and cs to the same enrollment and class.
export const attendanceExpectation = sql`(
  NOT EXISTS (SELECT 1 FROM platform.student_plan_enrollments existing
    WHERE (existing.organization_id,existing.enrollment_id)=(e.organization_id,e.id))
  OR EXISTS (
    SELECT 1 FROM platform.student_plan_enrollments link
    JOIN platform.student_plans plan ON (plan.organization_id,plan.id)=(link.organization_id,link.student_plan_id)
    JOIN platform.student_plan_class_slots slot
      ON (slot.organization_id,slot.student_plan_id,slot.discipline_id)=(plan.organization_id,plan.id,e.discipline_id)
    WHERE (link.organization_id,link.enrollment_id)=(e.organization_id,e.id)
      AND plan.active AND slot.class_id=cs.class_id
      AND COALESCE(cs.occurrence_date,cs.session_date) BETWEEN plan.starts_on AND COALESCE(plan.ends_on,'infinity'::date)
      AND (slot.weekly_session_id=cs.source_weekly_session_id OR
        (cs.source_weekly_session_id IS NULL AND cs.occurrence_date IS NOT NULL
         AND slot.weekday=cs.occurrence_weekday AND slot.starts_at=cs.occurrence_starts_at
         AND slot.ends_at=cs.occurrence_ends_at))
  )
)`;

@Injectable()
export class Attendance {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}
 private get db(){return this.database.connections.martialArts.db;}
 async sessions(org:string,from:string,to:string,assignedUserId?:string){
   const {rows:[migration]}=await this.db.execute(sql`SELECT to_regclass('platform.attendance_windows') IS NOT NULL AS ready`);
   const phase=migration?.ready?sql`(SELECT CASE
     WHEN w.closed_at IS NOT NULL THEN 'closed'
     WHEN p.revision<>w.policy_revision OR NOT p.enabled THEN 'review'
     WHEN w.closes_at<=now() THEN 'closing' ELSE 'open' END
     FROM platform.attendance_windows w JOIN platform.attendance_policies p USING (organization_id)
     WHERE (w.organization_id,w.session_id,w.session_revision)=(cs.organization_id,cs.id,cs.revision))`:sql`NULL`;
   const {rows}=await this.db.execute(sql`SELECT ${phase} AS "windowState",d.name AS "disciplineName",cs.id,cs.class_id AS "classId",c.name AS "className",cs.session_date AS date,to_char(cs.starts_at,'HH24:MI') AS "startsAt",to_char(cs.ends_at,'HH24:MI') AS "endsAt",cs.status,cs.revision,(SELECT count(*)::int FROM platform.attendance a WHERE a.organization_id=cs.organization_id AND a.session_id=cs.id) AS "markedCount" FROM platform.class_sessions cs JOIN platform.classes c ON c.organization_id=cs.organization_id AND c.id=cs.class_id JOIN platform.disciplines d ON d.organization_id=c.organization_id AND d.id=c.discipline_id WHERE cs.organization_id=${org} AND cs.session_date BETWEEN ${from} AND ${to} AND (${assignedUserId??null}::uuid IS NULL OR EXISTS (SELECT 1 FROM platform.class_instructors ci JOIN platform.instructors i ON i.organization_id=ci.organization_id AND i.id=ci.instructor_id WHERE ci.organization_id=cs.organization_id AND ci.class_id=cs.class_id AND i.platform_user_id=${assignedUserId??null} AND i.active)) ORDER BY cs.session_date DESC,cs.starts_at,cs.id LIMIT 200`);const {rows:planned}=await this.db.execute(sql`
    SELECT c.id AS "classId",c.name AS "className",day::date AS date,
      to_char(w.starts_at,'HH24:MI') AS "startsAt",to_char(w.ends_at,'HH24:MI') AS "endsAt"
    FROM platform.classes c JOIN platform.class_weekly_sessions w ON w.organization_id=c.organization_id AND w.class_id=c.id
    CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE coalesce((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date AS day) t
    WHERE c.organization_id=${org} AND c.active AND day BETWEEN ${from}::date AND ${to}::date AND w.weekday=extract(dow FROM day)
     AND (${assignedUserId??null}::uuid IS NULL OR EXISTS(SELECT 1 FROM platform.class_instructors ci
      JOIN platform.instructors i ON i.organization_id=ci.organization_id AND i.id=ci.instructor_id
      WHERE ci.organization_id=c.organization_id AND ci.class_id=c.id AND i.platform_user_id=${assignedUserId??null} AND i.active))
     AND NOT EXISTS(SELECT 1 FROM platform.class_sessions x WHERE x.organization_id=c.organization_id AND x.class_id=c.id
       AND ((x.session_date=day AND x.starts_at=w.starts_at) OR
         (x.occurrence_date=day AND (x.source_weekly_session_id=w.id OR x.occurrence_starts_at=w.starts_at))))
    ORDER BY w.starts_at,c.name LIMIT 200`);
    return {items:rows,limited:rows.length===200,planned};}
 async closePeriod(org:string,actor:string,input:z.infer<typeof closureInput>){
   return this.db.transaction(async tx=>{
     const {rows:[group]}=await tx.execute(sql`SELECT id FROM platform.classes WHERE organization_id=${org} AND id=${input.classId} AND active FOR UPDATE`);
     if(!group)throw new ConflictException("Turma indisponível.");
     for(const item of input.occurrences){
       const {rows:[conflict]}=await tx.execute(sql`SELECT 1 WHERE
         (${item.date}::date+${item.startsAt}::time)<=(now() AT TIME ZONE coalesce((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))
         OR EXISTS(SELECT 1 FROM platform.class_sessions WHERE organization_id=${org} AND class_id=${input.classId}
           AND ((source_weekly_session_id=${item.source} AND occurrence_date=${item.date}) OR (session_date=${item.date} AND starts_at=${item.startsAt})))`);
       if(conflict)throw new ConflictException("Há aula já registrada ou iniciada em "+item.date+". Nenhuma alteração realizada.");
       await this.writeSession(tx,org,null,actor,{classId:input.classId,date:item.date,startsAt:item.startsAt,endsAt:item.endsAt,status:"cancelled",sourceWeeklySessionId:item.source,
         occurrenceDate:item.date,substituteInstructorId:null,note:input.kind,revision:0});
     }
     return {count:input.occurrences.length};
   });
 }
 async saveSession(org:string,id:string|null,actor:string,input:Session){
   return this.db.transaction(tx=>this.writeSession(tx,org,id,actor,input));
 }
 private async writeSession(tx:MartialTransaction,org:string,id:string|null,actor:string,input:Session){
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
 }
 async roster(org:string,sessionId:string){
  const {rows:[session]}=await this.db.execute(sql`SELECT cs.id,cs.class_id AS "classId",c.discipline_id AS "disciplineId",cs.session_date AS date,to_char(cs.starts_at,'HH24:MI') AS "startsAt",to_char(cs.ends_at,'HH24:MI') AS "endsAt",cs.status,cs.revision,cs.substitute_instructor_id AS "substituteInstructorId",cs.note,cs.source_weekly_session_id AS "sourceWeeklySessionId",cs.occurrence_date AS "occurrenceDate",cs.occurrence_weekday AS "occurrenceWeekday",to_char(cs.occurrence_starts_at,'HH24:MI') AS "occurrenceStartsAt",to_char(cs.occurrence_ends_at,'HH24:MI') AS "occurrenceEndsAt" FROM platform.class_sessions cs JOIN platform.classes c ON c.organization_id=cs.organization_id AND c.id=cs.class_id WHERE cs.organization_id=${org} AND cs.id=${sessionId}`);if(!session)throw new NotFoundException('Sessão não encontrada.');
  const {rows}=await this.db.execute(sql`SELECT s.id,s.full_name AS "fullName",s.preferred_name AS "preferredName",a.status,a.revision,
    ${attendanceExpectation} AS expected,
    COALESCE(a.credit_kind,CASE WHEN ${attendanceExpectation} THEN 'regular' ELSE 'extra' END) AS "creditKind",a.replaces_session_id AS "replacesSessionId"
    FROM platform.students s JOIN platform.enrollments e ON e.organization_id=s.organization_id AND e.student_id=s.id
    JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id
    JOIN platform.class_sessions cs ON cs.organization_id=ec.organization_id AND cs.class_id=ec.class_id
    LEFT JOIN platform.attendance a ON a.organization_id=s.organization_id AND a.student_id=s.id AND a.session_id=cs.id
    WHERE cs.organization_id=${org} AND cs.id=${sessionId} AND e.start_date<=cs.session_date AND (e.end_date IS NULL OR e.end_date>=cs.session_date)
      AND (ec.started_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo'))::date<=cs.session_date
      AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo'))::date>=cs.session_date)
      AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id AND h.enrollment_id=e.id
        AND h.effective_at < ((cs.session_date+1)::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo'))
        ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),e.status)='active'
    ORDER BY s.full_name,s.id`);
  if(!rows.length)return {session,students:[]};
  const studentIds=rows.map(row=>String(row.id));
  const {rows:replacementRows}=await this.db.execute(sql`SELECT missed.student_id AS "studentId",original.id AS "sessionId",
    original.session_date AS date,to_char(original.starts_at,'HH24:MI') AS "startsAt",klass.name AS "className"
    FROM platform.attendance missed JOIN platform.class_sessions original ON original.organization_id=missed.organization_id AND original.id=missed.session_id
    JOIN platform.classes klass ON klass.organization_id=original.organization_id AND klass.id=original.class_id
    JOIN platform.enrollments e ON e.organization_id=missed.organization_id AND e.student_id=missed.student_id AND e.discipline_id=klass.discipline_id
    JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.class_id=original.class_id
    JOIN platform.student_plan_enrollments link ON link.organization_id=e.organization_id AND link.enrollment_id=e.id
    JOIN platform.student_plans sp ON sp.organization_id=link.organization_id AND sp.id=link.student_plan_id
    JOIN platform.student_plan_class_slots slot ON slot.organization_id=sp.organization_id AND slot.student_plan_id=sp.id
      AND slot.discipline_id=e.discipline_id AND slot.class_id=original.class_id
    WHERE missed.organization_id=${org} AND missed.student_id IN (${sql.join(studentIds.map(id=>sql`${id}`),sql`, `)})
      AND missed.credit_kind='regular' AND missed.status IN ('absent','excused') AND original.status<>'cancelled'
      AND klass.discipline_id=${session.disciplineId} AND original.session_date<${session.date}
      AND COALESCE(original.occurrence_date,original.session_date) BETWEEN sp.starts_on AND COALESCE(sp.ends_on,'infinity'::date)
      AND e.start_date<=COALESCE(original.occurrence_date,original.session_date) AND (e.end_date IS NULL OR e.end_date>=COALESCE(original.occurrence_date,original.session_date))
      AND (ec.started_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date<=COALESCE(original.occurrence_date,original.session_date)
      AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date>=COALESCE(original.occurrence_date,original.session_date))
      AND ((original.source_weekly_session_id IS NOT NULL AND slot.weekly_session_id=original.source_weekly_session_id)
        OR (original.source_weekly_session_id IS NULL AND original.occurrence_date IS NOT NULL AND slot.weekday=original.occurrence_weekday
          AND slot.starts_at=original.occurrence_starts_at AND slot.ends_at=original.occurrence_ends_at))
      AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id AND h.enrollment_id=e.id
        AND h.effective_at<((COALESCE(original.occurrence_date,original.session_date)+1)::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))
        ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),e.status)='active'
      AND NOT EXISTS(SELECT 1 FROM platform.attendance replacement WHERE replacement.organization_id=missed.organization_id
        AND replacement.student_id=missed.student_id AND replacement.replaces_session_id=original.id)
    ORDER BY original.session_date DESC,original.starts_at DESC,original.id LIMIT 500`);
  const byStudent=new Map<string,typeof replacementRows>();
  for(const replacement of replacementRows){const key=String(replacement.studentId),items=byStudent.get(key)??[];items.push(replacement);byStudent.set(key,items);}
  return {session,students:rows.map(row=>({...row,replacementOptions:byStudent.get(String(row.id))??[]}))};
 }
 async mark(org:string,sessionId:string,actor:string,input:Mark){return this.db.transaction(async tx=>{
  const {rows:[session]}=await tx.execute(sql`SELECT cs.id,cs.status,cs.session_date AS date,cs.starts_at AS "startsAt",c.discipline_id AS "disciplineId"
    FROM platform.class_sessions cs JOIN platform.classes c ON c.organization_id=cs.organization_id AND c.id=cs.class_id
    WHERE cs.organization_id=${org} AND cs.id=${sessionId} FOR UPDATE OF cs`);if(!session)throw new NotFoundException('Sessão não encontrada.');if(session.status==='cancelled')throw new ConflictException('Não é possível registrar presença em sessão cancelada.');
  const {rows:[eligible]}=await tx.execute(sql`SELECT ${attendanceExpectation} AS expected FROM platform.enrollments e JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id JOIN platform.class_sessions cs ON cs.organization_id=ec.organization_id AND cs.class_id=ec.class_id WHERE cs.organization_id=${org} AND cs.id=${sessionId} AND e.student_id=${input.studentId} AND e.start_date<=cs.session_date AND (e.end_date IS NULL OR e.end_date>=cs.session_date) AND (ec.started_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo'))::date<=cs.session_date AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo'))::date>=cs.session_date) AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id AND h.enrollment_id=e.id AND h.effective_at < ((cs.session_date+1)::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=cs.organization_id),'America/Sao_Paulo')) ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),'unknown')='active' LIMIT 1`);if(!eligible)throw new ConflictException('Aluno não estava matriculado nesta turma na data da sessão.');
  if(input.creditKind==='regular'&&!eligible.expected)throw new ConflictException('Este horário não faz parte do acordo do aluno.');
  if(input.creditKind==='replacement'){
   const {rows:[target]}=await tx.execute(sql`SELECT original.id FROM platform.class_sessions original
     JOIN platform.classes originalClass ON originalClass.organization_id=original.organization_id AND originalClass.id=original.class_id
     JOIN platform.attendance missed ON missed.organization_id=original.organization_id AND missed.session_id=original.id AND missed.student_id=${input.studentId}
     JOIN platform.enrollments e ON e.organization_id=missed.organization_id AND e.student_id=missed.student_id AND e.discipline_id=originalClass.discipline_id
     JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.class_id=original.class_id
     JOIN platform.student_plan_enrollments link ON link.organization_id=e.organization_id AND link.enrollment_id=e.id
     JOIN platform.student_plans sp ON sp.organization_id=link.organization_id AND sp.id=link.student_plan_id
     JOIN platform.student_plan_class_slots slot ON slot.organization_id=sp.organization_id AND slot.student_plan_id=sp.id
       AND slot.discipline_id=e.discipline_id AND slot.class_id=original.class_id
     WHERE original.organization_id=${org} AND original.id=${input.replacesSessionId} AND original.status<>'cancelled'
       AND originalClass.discipline_id=${session.disciplineId} AND original.session_date<${session.date}
       AND missed.credit_kind='regular' AND missed.status IN ('absent','excused')
       AND COALESCE(original.occurrence_date,original.session_date) BETWEEN sp.starts_on AND COALESCE(sp.ends_on,'infinity'::date)
       AND e.start_date<=COALESCE(original.occurrence_date,original.session_date) AND (e.end_date IS NULL OR e.end_date>=COALESCE(original.occurrence_date,original.session_date))
       AND (ec.started_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date<=COALESCE(original.occurrence_date,original.session_date)
       AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date>=COALESCE(original.occurrence_date,original.session_date))
       AND ((original.source_weekly_session_id IS NOT NULL AND slot.weekly_session_id=original.source_weekly_session_id)
         OR (original.source_weekly_session_id IS NULL AND original.occurrence_date IS NOT NULL AND slot.weekday=original.occurrence_weekday
           AND slot.starts_at=original.occurrence_starts_at AND slot.ends_at=original.occurrence_ends_at))
       AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id AND h.enrollment_id=e.id
         AND h.effective_at<((COALESCE(original.occurrence_date,original.session_date)+1)::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))
         ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),e.status)='active'
       AND NOT EXISTS(SELECT 1 FROM platform.attendance replacement WHERE replacement.organization_id=original.organization_id
         AND replacement.student_id=missed.student_id AND replacement.replaces_session_id=original.id) LIMIT 1`);
   if(!target)throw new ConflictException('A reposição deve apontar para uma aula contratada, anterior, marcada como falta/justificada e ainda não substituída.');
  }
  const {rows:[current]}=await tx.execute(sql`SELECT status,revision,credit_kind AS "creditKind",replaces_session_id AS "replacesSessionId"
    FROM platform.attendance WHERE organization_id=${org} AND session_id=${sessionId} AND student_id=${input.studentId} FOR UPDATE`);
  if(Number(current?.revision??0)!==input.revision)throw new ConflictException('Presença alterada. Atualize e tente novamente.');
  await tx.execute(sql`INSERT INTO platform.attendance (organization_id,session_id,student_id,status,credit_kind,replaces_session_id,revision,updated_by)
    VALUES (${org},${sessionId},${input.studentId},${input.status},${input.creditKind},${input.replacesSessionId},${input.revision+1},${actor})
    ON CONFLICT (organization_id,session_id,student_id) DO UPDATE SET status=excluded.status,credit_kind=excluded.credit_kind,
      replaces_session_id=excluded.replaces_session_id,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now()`);
  await tx.execute(sql`INSERT INTO platform.attendance_events
    (organization_id,session_id,student_id,actor_id,previous_status,new_status,previous_credit_kind,new_credit_kind,previous_replaces_session_id,new_replaces_session_id,revision)
    VALUES (${org},${sessionId},${input.studentId},${actor},${current?.status??null},${input.status},${current?.creditKind??'regular'},${input.creditKind},
      ${current?.replacesSessionId??null},${input.replacesSessionId},${input.revision+1})`);
  return {revision:input.revision+1};
 });}
 async history(org:string,studentId:string,from:string,to:string){
  const [{rows},summaryResult]=await Promise.all([
   this.db.execute(sql`SELECT cs.session_date AS date,cs.status AS "sessionStatus",c.name AS class,a.status,a.credit_kind AS "creditKind",
      target.session_date AS "replacesDate",targetClass.name AS "replacesClass"
     FROM platform.attendance a JOIN platform.class_sessions cs ON cs.organization_id=a.organization_id AND cs.id=a.session_id
     JOIN platform.classes c ON c.organization_id=cs.organization_id AND c.id=cs.class_id
     LEFT JOIN platform.class_sessions target ON target.organization_id=a.organization_id AND target.id=a.replaces_session_id
     LEFT JOIN platform.classes targetClass ON targetClass.organization_id=target.organization_id AND targetClass.id=target.class_id
     WHERE a.organization_id=${org} AND a.student_id=${studentId} AND cs.session_date BETWEEN ${from} AND ${to}
     ORDER BY cs.session_date DESC,cs.id LIMIT 200`),
   this.db.execute<{recorded:number;attended:number}>(attendanceSummaryQuery(org,studentId)),
  ]);
  const counted=summaryResult.rows.reduce((total,row)=>total+Number(row.recorded),0);
  const present=summaryResult.rows.reduce((total,row)=>total+Number(row.attended),0);
  return {items:rows,summary:{counted,present,percentage:counted?Math.round(present*10000/counted)/100:null},limited:rows.length===200};
 }

 async classHistory(org:string,classId:string,from:string,to:string){
  const {rows:candidates}=await this.db.execute(sql`
   WITH scoped AS (
    SELECT cs.id,cs.class_id AS "classId",c.name AS "className",cs.session_date AS date,
      cs.occurrence_date AS "occurrenceDate",cs.source_weekly_session_id AS "weeklySessionId",
      cs.occurrence_weekday AS "occurrenceWeekday",cs.occurrence_starts_at AS "occurrenceStartsAt",cs.occurrence_ends_at AS "occurrenceEndsAt",
      to_char(cs.starts_at,'HH24:MI') AS "startsAt",to_char(cs.ends_at,'HH24:MI') AS "endsAt",cs.status
    FROM platform.class_sessions cs JOIN platform.classes c ON c.organization_id=cs.organization_id AND c.id=cs.class_id
    WHERE cs.organization_id=${org} AND cs.class_id=${classId} AND cs.session_date BETWEEN ${from} AND ${to}
    ORDER BY cs.session_date DESC,cs.starts_at,cs.id LIMIT 201
   ), eligible_rows AS (
    SELECT DISTINCT ss.id AS session_id,e.student_id
    FROM scoped ss
    JOIN platform.enrollment_classes ec ON ec.organization_id=${org} AND ec.class_id=ss."classId"
    JOIN platform.enrollments e ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id
    WHERE e.start_date<=COALESCE(ss."occurrenceDate",ss.date) AND (e.end_date IS NULL OR e.end_date>=COALESCE(ss."occurrenceDate",ss.date))
      AND (ec.started_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date<=COALESCE(ss."occurrenceDate",ss.date)
      AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date>=COALESCE(ss."occurrenceDate",ss.date))
      AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id AND h.enrollment_id=e.id
        AND h.effective_at < ((COALESCE(ss."occurrenceDate",ss.date)+1)::timestamp AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))
        ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),'unknown')='active'
      AND (NOT EXISTS(SELECT 1 FROM platform.student_plan_enrollments link WHERE link.organization_id=e.organization_id AND link.enrollment_id=e.id)
        OR EXISTS (SELECT 1 FROM platform.student_plan_enrollments link
          JOIN platform.student_plans sp ON sp.organization_id=link.organization_id AND sp.id=link.student_plan_id
          JOIN platform.student_plan_class_slots slot ON slot.organization_id=sp.organization_id AND slot.student_plan_id=sp.id
            AND slot.discipline_id=e.discipline_id AND slot.class_id=ss."classId"
          WHERE link.organization_id=e.organization_id AND link.enrollment_id=e.id AND sp.active
            AND COALESCE(ss."occurrenceDate",ss.date) BETWEEN sp.starts_on AND COALESCE(sp.ends_on,'infinity'::date)
            AND ((ss."weeklySessionId" IS NOT NULL AND slot.weekly_session_id=ss."weeklySessionId")
              OR (ss."weeklySessionId" IS NULL AND ss."occurrenceDate" IS NOT NULL
                AND slot.weekday=ss."occurrenceWeekday" AND slot.starts_at=ss."occurrenceStartsAt" AND slot.ends_at=ss."occurrenceEndsAt"))))
   ), eligible AS (
    SELECT session_id,count(DISTINCT student_id)::int AS eligible_count FROM eligible_rows GROUP BY session_id
   ), credits AS (
    SELECT obligation.session_id,
      jsonb_agg(jsonb_build_object('id',student.id,'name',coalesce(nullif(student.preferred_name,''),student.full_name)))
        FILTER (WHERE regular.status='absent' AND replacement.session_id IS NULL) AS missed,
      count(*) FILTER (WHERE regular.status IN ('present','late','absent','excused') OR replacement.status IN ('present','late'))::int AS marked,
      count(*) FILTER (WHERE replacement.status IN ('present','late') OR (regular.status='present' AND replacement.session_id IS NULL))::int AS present,
      count(*) FILTER (WHERE regular.status='late' AND replacement.session_id IS NULL)::int AS late,
      count(*) FILTER (WHERE regular.status='absent' AND replacement.session_id IS NULL)::int AS absent,
      count(*) FILTER (WHERE regular.status='excused' AND replacement.session_id IS NULL)::int AS excused
    FROM eligible_rows obligation
    JOIN platform.students student ON student.organization_id=${org} AND student.id=obligation.student_id
    LEFT JOIN platform.attendance regular ON regular.organization_id=${org} AND regular.session_id=obligation.session_id
      AND regular.student_id=obligation.student_id AND regular.credit_kind='regular'
    LEFT JOIN LATERAL (SELECT replacement.session_id,replacement.status FROM platform.attendance replacement
      WHERE replacement.organization_id=${org} AND replacement.student_id=obligation.student_id
        AND replacement.replaces_session_id=obligation.session_id AND replacement.credit_kind='replacement'
        AND replacement.status IN ('present','late') ORDER BY replacement.session_id LIMIT 1) replacement
      ON regular.status IN ('absent','excused')
    GROUP BY obligation.session_id
   )
   SELECT ss.*,
    CASE WHEN ss.status<>'cancelled' AND (ss.date+ss."startsAt"::time) <= (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))
      THEN coalesce(c.missed,'[]'::jsonb) ELSE '[]'::jsonb END AS missed,
    additions.extra,additions.replacements,
    coalesce(e.eligible_count,0)::int AS eligible,
    CASE WHEN ss.status<>'cancelled' AND (ss.date+ss."startsAt"::time)<=(now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo')) THEN greatest(coalesce(e.eligible_count,0)-coalesce(c.marked,0),0) ELSE 0 END::int AS unmarked,
    CASE WHEN ss.status<>'cancelled' AND (ss.date+ss."startsAt"::time)<=(now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo')) THEN coalesce(c.present,0) ELSE 0 END::int AS present,
    CASE WHEN ss.status<>'cancelled' AND (ss.date+ss."startsAt"::time)<=(now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo')) THEN coalesce(c.late,0) ELSE 0 END::int AS late,
    CASE WHEN ss.status<>'cancelled' AND (ss.date+ss."startsAt"::time)<=(now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo')) THEN coalesce(c.absent,0) ELSE 0 END::int AS absent,
    CASE WHEN ss.status<>'cancelled' AND (ss.date+ss."startsAt"::time)<=(now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo')) THEN coalesce(c.excused,0) ELSE 0 END::int AS excused
   FROM scoped ss LEFT JOIN eligible e ON e.session_id=ss.id LEFT JOIN credits c ON c.session_id=ss.id
   CROSS JOIN LATERAL (
     SELECT count(*) FILTER(WHERE credit_kind='extra')::int AS extra,
            count(*) FILTER(WHERE credit_kind='replacement')::int AS replacements
     FROM platform.attendance WHERE organization_id=${org} AND session_id=ss.id AND ss.status<>'cancelled' AND status IN ('present','late')
   ) additions
   ORDER BY ss.date DESC,ss."startsAt",ss.id LIMIT 200`);
  const totals={present:0,late:0,absent:0,excused:0,unmarked:0};
  for(const row of candidates)for(const key of Object.keys(totals) as (keyof typeof totals)[])totals[key]+=Number(row[key]??0);
  const counted=totals.present+totals.late+totals.absent;
  return {items:candidates,limited:candidates.length===200,summary:{...totals,counted,percentage:counted?Math.round((totals.present+totals.late)*10000/counted)/100:null}};
 }
}
