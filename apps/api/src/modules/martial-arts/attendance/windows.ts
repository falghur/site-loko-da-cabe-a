import {ConflictException,Inject,Injectable,Logger} from '@nestjs/common';
import {sql} from '@platform/database';
import {z} from 'zod';
import {DatabaseService} from '../../../core/database/database.service.js';
import type {MartialTransaction} from '../database-types.js';
import {attendanceExpectation} from './service.js';

export const policyInput=z.strictObject({
 enabled:z.boolean(),before:z.number().int().min(0).max(1440),after:z.number().int().min(0).max(1440),
 revision:z.number().int().min(0)
});
const zone=sql`coalesce((SELECT timezone FROM platform.school_settings WHERE organization_id=p.organization_id),'America/Sao_Paulo')`;

// Shared by the authenticated selection, confirmation and closing queries.
function candidates(org:string,student:string|null,session:string|null,closing:boolean){
 return sql`SELECT DISTINCT cs.id,cs.session_date AS date,c.name,to_char(cs.starts_at,'HH24:MI') AS time,e.student_id
 FROM platform.attendance_windows win
 JOIN platform.class_sessions cs ON (cs.organization_id,cs.id,cs.revision)=(win.organization_id,win.session_id,win.session_revision)
 JOIN platform.classes c ON (c.organization_id,c.id)=(cs.organization_id,cs.class_id)
 JOIN platform.attendance_policies p ON p.organization_id=cs.organization_id AND p.enabled AND p.revision=win.policy_revision
 JOIN platform.enrollment_classes ec ON ec.organization_id=c.organization_id AND ec.class_id=c.id
 JOIN platform.enrollments e ON (e.organization_id,e.id)=(ec.organization_id,ec.enrollment_id)
 JOIN platform.students s ON (s.organization_id,s.id)=(e.organization_id,e.student_id)
 WHERE c.organization_id=${org} AND c.active AND cs.status<>'cancelled' AND win.closed_at IS NULL
 AND (${student}::uuid IS NULL OR e.student_id=${student}) AND (${session}::uuid IS NULL OR cs.id=${session})
 AND ${closing?sql`win.closes_at<=clock_timestamp()`:sql`win.opened_at<=clock_timestamp() AND win.closes_at>clock_timestamp()`}
 AND s.status='active' AND e.status='active' AND ec.ended_at IS NULL
 AND coalesce(cs.occurrence_date,cs.session_date) BETWEEN e.start_date AND coalesce(e.end_date,'infinity'::date)
 AND (ec.started_at AT TIME ZONE ${zone})::date<=coalesce(cs.occurrence_date,cs.session_date)
 AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h
   WHERE (h.organization_id,h.enrollment_id)=(e.organization_id,e.id)
   AND h.effective_at<((coalesce(cs.occurrence_date,cs.session_date)+1)::timestamp AT TIME ZONE ${zone})
   ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),'unknown')='active'
 AND ${attendanceExpectation}
 AND NOT EXISTS(SELECT 1 FROM platform.attendance a WHERE a.organization_id=c.organization_id
   AND a.session_id=cs.id AND a.student_id=e.student_id)`;
}

@Injectable()
export class AttendanceWindows{
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}
 private get db(){return this.database.connections.martialArts.db}
 private timer?:ReturnType<typeof setInterval>;
 private busy=false;
 private async installed(){
   const {rows:[row]}=await this.db.execute(sql`SELECT to_regclass('platform.attendance_policies') IS NOT NULL AS ready`);
   return !!row?.ready;
 }
 onModuleInit(){
   this.timer=setInterval(()=>void this.tick(),30000);
   this.timer.unref();
   void this.tick();
 }
 onModuleDestroy(){clearInterval(this.timer)}
 async tick(){
   if(this.busy)return;
   this.busy=true;
   try{
     if(!await this.installed())return;
     const orgs=await this.db.execute<{id:string}>(sql`SELECT organization_id AS id FROM platform.attendance_policies WHERE enabled`);
     for(const {id} of orgs.rows){
       try{await this.refresh(id)}catch{Logger.error('Falha na atualização das chamadas. Nova tentativa no próximo ciclo.','AttendanceWindows')}
     }
   }catch{Logger.error('Configuração das chamadas indisponível.','AttendanceWindows')}
   finally{this.busy=false}
 }
 async policy(org:string){
   if(!await this.installed())return {installed:false};
   const {rows:[p]}=await this.db.execute(sql`SELECT enabled,minutes_before AS "before",minutes_after AS "after",revision
     FROM platform.attendance_policies WHERE organization_id=${org}`);
   return {installed:true,...(p??{enabled:false,revision:0})};
 }
 async configure(org:string,actor:string,v:z.infer<typeof policyInput>){
   return this.db.transaction(async tx=>{
     const {rows:[p]}=await tx.execute(sql`INSERT INTO platform.attendance_policies AS old
      (organization_id,enabled,minutes_before,minutes_after,actor_id)
      SELECT ${org}::uuid,${v.enabled},${v.before},${v.after},${actor}::uuid
      WHERE ${v.revision}=0 OR EXISTS(SELECT 1 FROM platform.attendance_policies WHERE organization_id=${org})
      ON CONFLICT(organization_id) DO UPDATE SET enabled=excluded.enabled,minutes_before=excluded.minutes_before,
        minutes_after=excluded.minutes_after,actor_id=excluded.actor_id,effective_at=now(),revision=old.revision+1
      WHERE old.revision=${v.revision} RETURNING revision`);
     if(!p)throw new ConflictException('A configuração foi alterada. Atualize a página.');
     await tx.execute(sql`INSERT INTO platform.attendance_policy_history
       SELECT organization_id,revision,actor_id,enabled,minutes_before,minutes_after,effective_at
       FROM platform.attendance_policies WHERE organization_id=${org}`);
     return p;
   });
 }
 async refresh(org:string){
  await this.db.transaction(async tx=>{
   const {rows:[p]}=await tx.execute<{actor:string}>(sql`SELECT actor_id AS actor FROM platform.attendance_policies
     WHERE organization_id=${org} AND enabled FOR UPDATE`);
   if(!p)return;
   // Materialize only real occurrences whose window is still open. Respect exceptions, including moved occurrences.
   await tx.execute(sql`WITH slots AS (
    SELECT w.*, ((now() AT TIME ZONE ${zone})::date+day_offset) AS day, ${zone} AS tz,
     p.minutes_before,p.minutes_after,p.effective_at
    FROM platform.attendance_policies p JOIN platform.classes c ON c.organization_id=p.organization_id AND c.active
    JOIN platform.class_weekly_sessions w ON (w.organization_id,w.class_id)=(c.organization_id,c.id)
    CROSS JOIN generate_series(-1,1) day_offset WHERE p.organization_id=${org}
   ), made AS (
    INSERT INTO platform.class_sessions(organization_id,class_id,session_date,starts_at,ends_at,source_weekly_session_id,
     occurrence_date,occurrence_weekday,occurrence_starts_at,occurrence_ends_at)
    SELECT organization_id,class_id,day,starts_at,ends_at,id,day,weekday,starts_at,ends_at FROM slots s
    WHERE extract(dow FROM day)=weekday AND ((day+starts_at) AT TIME ZONE tz)>=effective_at
    AND now()>=((day+starts_at) AT TIME ZONE tz)-minutes_before*interval '1 minute'
    AND now()<((day+ends_at) AT TIME ZONE tz)+minutes_after*interval '1 minute'
    AND NOT EXISTS(SELECT 1 FROM platform.class_sessions x WHERE x.organization_id=s.organization_id AND x.class_id=s.class_id
     AND x.occurrence_date=s.day AND (x.source_weekly_session_id=s.id OR x.occurrence_starts_at=s.starts_at))
    ON CONFLICT DO NOTHING RETURNING organization_id,id
   ) INSERT INTO platform.student_events(organization_id,actor_id,resource_type,resource_id,event_type,revision)
    SELECT organization_id,${p.actor},'session',id,'created',1 FROM made`);
   await tx.execute(sql`INSERT INTO platform.attendance_windows(organization_id,session_id,session_revision,closes_at,policy_revision)
    SELECT p.organization_id,cs.id,cs.revision,((cs.session_date+cs.ends_at) AT TIME ZONE ${zone})+p.minutes_after*interval '1 minute',p.revision
    FROM platform.attendance_policies p JOIN platform.class_sessions cs ON cs.organization_id=p.organization_id
    JOIN platform.classes c ON (c.organization_id,c.id)=(cs.organization_id,cs.class_id) AND c.active
    WHERE p.organization_id=${org} AND cs.status<>'cancelled' AND cs.occurrence_date IS NOT NULL
    AND ((cs.session_date+cs.starts_at) AT TIME ZONE ${zone})>=p.effective_at
    AND now()>=((cs.session_date+cs.starts_at) AT TIME ZONE ${zone})-p.minutes_before*interval '1 minute'
    AND now()<((cs.session_date+cs.ends_at) AT TIME ZONE ${zone})+p.minutes_after*interval '1 minute'
    ON CONFLICT(organization_id,session_id,session_revision) DO UPDATE
    SET policy_revision=excluded.policy_revision,opened_at=now(),closes_at=excluded.closes_at
    WHERE attendance_windows.closed_at IS NULL AND attendance_windows.policy_revision<>excluded.policy_revision`);
   const expired=await tx.execute<{id:string;revision:number;current:boolean}>(sql`SELECT cs.id,w.session_revision AS revision,
     cs.revision=w.session_revision AND w.policy_revision=p.revision AS current
     FROM platform.attendance_windows w JOIN platform.class_sessions cs ON (cs.organization_id,cs.id)=(w.organization_id,w.session_id)
     JOIN platform.attendance_policies p ON p.organization_id=w.organization_id
     WHERE w.organization_id=${org} AND w.closed_at IS NULL AND w.closes_at<=now() ORDER BY cs.id FOR UPDATE OF cs`);
   for(const x of expired.rows){
    if(x.current)await this.record(tx,org,p.actor,null,x.id);
    await tx.execute(sql`UPDATE platform.attendance_windows SET closed_at=now()
      WHERE organization_id=${org} AND session_id=${x.id} AND session_revision=${x.revision}`);
   }
  })
 }
 private async record(tx:MartialTransaction,org:string,actor:string,student:string|null,id:string){
   const {rows}=await tx.execute(sql`WITH marked AS (
    INSERT INTO platform.attendance(organization_id,session_id,student_id,status,credit_kind,revision,updated_by)
    SELECT ${org}::uuid,id,student_id,${student?'present':'absent'},'regular',1,${actor}::uuid
    FROM (${candidates(org,student,id,!student)}) eligible ON CONFLICT DO NOTHING RETURNING *
   ) INSERT INTO platform.attendance_events(organization_id,session_id,student_id,actor_id,new_status,revision,source)
    SELECT organization_id,session_id,student_id,updated_by,status,revision,${student?'portal':'automatic'} FROM marked RETURNING revision`);
   if(student&&!rows.length)throw new ConflictException('Chamada indisponível ou presença já registrada.');
 }
 async options(org:string,student:string){
   if(!await this.installed())return [];
   await this.refresh(org);
   return (await this.db.execute(sql`SELECT id,date,name,time FROM (${candidates(org,student,null,false)}) choices ORDER BY date,time,name`)).rows;
 }
 async checkIn(org:string,student:string,actor:string,id:string){
   return this.db.transaction(async tx=>{
     await tx.execute(sql`SELECT 1 FROM platform.attendance_policies WHERE organization_id=${org} FOR SHARE`);
     await tx.execute(sql`SELECT 1 FROM platform.class_sessions WHERE organization_id=${org} AND id=${id} FOR UPDATE`);
     await this.record(tx,org,actor,student,id);
     return {confirmed:true};
   });
 }
}
