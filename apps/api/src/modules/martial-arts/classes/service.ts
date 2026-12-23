import { ConflictException, NotFoundException, Inject, Injectable } from '@nestjs/common';
import { sql } from '@platform/database';
import type { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';
import type { classInput } from './contracts.js';
type Input=z.infer<typeof classInput>;
@Injectable()
export class Classes {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}
 private get db(){return this.database.connections.martialArts.db;}
 async list(org:string,page:number,search=''){const {rows}=await this.db.execute(sql`SELECT c.id,c.name,c.discipline_id AS "disciplineId",d.name AS discipline,c.capacity,c.location,c.active,c.public_schedule AS "publicSchedule",c.revision,
    (SELECT count(*)::int FROM platform.enrollment_classes ec JOIN platform.enrollments e
      ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id
      WHERE ec.organization_id=c.organization_id AND ec.class_id=c.id AND ec.ended_at IS NULL
      AND e.status IN ('active','suspended')) AS "studentCount",
    (SELECT coalesce(json_agg(i.name ORDER BY i.name),'[]') FROM platform.class_instructors ci
      JOIN platform.instructors i ON i.organization_id=ci.organization_id AND i.id=ci.instructor_id
      WHERE ci.organization_id=c.organization_id AND ci.class_id=c.id) AS teachers,
    (SELECT coalesce(json_agg(json_build_object('weekday',w.weekday,'time',to_char(w.starts_at,'HH24:MI'),'end',to_char(w.ends_at,'HH24:MI'))
      ORDER BY w.weekday,w.starts_at),'[]') FROM platform.class_weekly_sessions w
      WHERE w.organization_id=c.organization_id AND w.class_id=c.id) AS times
    FROM platform.classes c JOIN platform.disciplines d ON d.organization_id=c.organization_id AND d.id=c.discipline_id WHERE c.organization_id=${org} AND strpos(lower(c.name),lower(${search}))>0 ORDER BY c.name,c.id LIMIT 21 OFFSET ${(page-1)*20}`);return {items:rows.slice(0,20),hasNext:rows.length>20,page};}
 async detail(org: string, id: string) {
  const { rows: [item] } = await this.db.execute<{ capacity: number | null; studentCount: number }>(sql`
    SELECT c.id,c.name,c.discipline_id AS "disciplineId",d.name AS discipline,
      c.min_age AS "minAge",c.max_age AS "maxAge",c.experience_level AS "experienceLevel",
      c.capacity,c.location,c.active,c.public_schedule AS "publicSchedule",c.revision,
      (SELECT count(*)::int FROM platform.enrollment_classes ec JOIN platform.enrollments e
        ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id
        WHERE ec.organization_id=c.organization_id AND ec.class_id=c.id AND ec.ended_at IS NULL
          AND e.status IN ('active','suspended')) AS "studentCount"
    FROM platform.classes c JOIN platform.disciplines d ON d.organization_id=c.organization_id AND d.id=c.discipline_id
    WHERE c.organization_id=${org} AND c.id=${id}
  `);
  if (!item) throw new NotFoundException("Turma não encontrada.");
  const [{ rows: sessions }, { rows: instructors }] = await Promise.all([
    this.db.execute(sql`SELECT id,weekday,to_char(starts_at,'HH24:MI') AS "startsAt",to_char(ends_at,'HH24:MI') AS "endsAt"
      FROM platform.class_weekly_sessions WHERE organization_id=${org} AND class_id=${id} ORDER BY weekday,starts_at`),
    this.db.execute<{id: string; name: string}>(sql`SELECT i.id,i.name FROM platform.class_instructors ci
      JOIN platform.instructors i ON i.organization_id=ci.organization_id AND i.id=ci.instructor_id
      WHERE ci.organization_id=${org} AND ci.class_id=${id} ORDER BY i.name,i.id`),
  ]);
  return { ...item, sessions, instructors, instructorIds: instructors.map(({ id }) => id),
    availablePlaces: item.capacity === null ? null : Math.max(0, item.capacity - item.studentCount) };
 }
 async scheduleOptions(org:string,id:string){const {rows:[klass]}=await this.db.execute(sql`SELECT id FROM platform.classes WHERE organization_id=${org} AND id=${id}`);if(!klass)throw new ConflictException('Turma não encontrada.');const {rows:sessions}=await this.db.execute(sql`SELECT id,weekday,to_char(starts_at,'HH24:MI') AS "startsAt",to_char(ends_at,'HH24:MI') AS "endsAt" FROM platform.class_weekly_sessions WHERE organization_id=${org} AND class_id=${id} ORDER BY weekday,starts_at`);const {rows:instructors}=await this.db.execute(sql`SELECT id,name FROM platform.instructors WHERE organization_id=${org} AND active ORDER BY name,id LIMIT 100`);return {sessions,instructors};}
 async save(org:string,id:string|null,actor:string,input:Input){return this.db.transaction(async tx=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org}, 1012))`);
  const {rows:[discipline]}=await tx.execute(sql`SELECT id FROM platform.disciplines WHERE organization_id=${org} AND id=${input.disciplineId} FOR SHARE`);if(!discipline)throw new ConflictException('Modalidade não encontrada.');
  if(id){const {rows:[fixed]}=await tx.execute(sql`SELECT 1 FROM platform.fixed_modalities WHERE organization_id=${org} LIMIT 1`);if(fixed){const {rows:[current]}=await tx.execute(sql`SELECT discipline_id FROM platform.classes WHERE organization_id=${org} AND id=${id} FOR UPDATE`);if(current&&current.discipline_id!==input.disciplineId)throw new ConflictException('A modalidade de uma turma existente não pode ser trocada; seus registros históricos foram preservados.');}}
  if(input.instructorIds.length){const {rows}=await tx.execute(sql`SELECT id FROM platform.instructors WHERE organization_id=${org} AND id IN (${sql.join(input.instructorIds.map(value=>sql`${value}`),sql`, `)}) FOR SHARE`);if(rows.length!==input.instructorIds.length)throw new ConflictException('Professor não encontrado.');}
  if (id) {
   const { rows: [different] } = await tx.execute(sql`SELECT 1 FROM platform.classes c
     JOIN platform.enrollment_classes ec ON ec.organization_id=c.organization_id AND ec.class_id=c.id
     WHERE c.organization_id=${org} AND c.id=${id} AND c.discipline_id<>${input.disciplineId} AND ec.ended_at IS NULL LIMIT 1`);
   if (different) throw new ConflictException("Remova os vínculos ativos antes de alterar a modalidade da turma.");
  }
  if(id && input.capacity !== null){const {rows:[count]}=await tx.execute(sql`SELECT count(*)::int AS total FROM platform.enrollment_classes ec JOIN platform.enrollments e ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id WHERE ec.organization_id=${org} AND ec.class_id=${id} AND ec.ended_at IS NULL AND e.status IN ('active','suspended')`);if(Number(count.total)>input.capacity)throw new ConflictException('A capacidade não pode ser menor que o número de matrículas.');}
  let saved:string;
  if(id){const {rows:[row]}=await tx.execute(sql`UPDATE platform.classes SET discipline_id=${input.disciplineId},name=${input.name},min_age=${input.minAge},max_age=${input.maxAge},experience_level=${input.experienceLevel},capacity=${input.capacity},location=${input.location},active=${input.active},public_schedule=${input.publicSchedule},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND revision=${input.revision} RETURNING id`);if(!row)throw new ConflictException('Turma ausente ou alterada. Atualize e tente novamente.');saved=String(row.id);await tx.execute(sql`DELETE FROM platform.class_instructors WHERE organization_id=${org} AND class_id=${saved}`);}
  else {if(input.revision!==0)throw new ConflictException('Revisão inválida.');const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.classes (organization_id,discipline_id,name,min_age,max_age,experience_level,capacity,location,active,public_schedule) VALUES (${org},${input.disciplineId},${input.name},${input.minAge},${input.maxAge},${input.experienceLevel},${input.capacity},${input.location},${input.active},${input.publicSchedule}) RETURNING id`);saved=String(row.id);}
  const conflicts: {classId:unknown;name:unknown;weekday:number}[]=[];
  const retainedWeeklyIds:string[]=[];
  for(const session of input.sessions){
   const {rows}=await tx.execute(sql`SELECT DISTINCT c.id,c.name FROM platform.classes c JOIN platform.class_weekly_sessions s ON s.organization_id=c.organization_id AND s.class_id=c.id LEFT JOIN platform.class_instructors ci ON ci.organization_id=c.organization_id AND ci.class_id=c.id WHERE c.organization_id=${org} AND c.id<>${saved} AND c.active AND s.weekday=${session.weekday} AND s.starts_at<${session.endsAt}::time AND s.ends_at>${session.startsAt}::time AND ((${input.location}::text IS NOT NULL AND lower(c.location)=lower(${input.location})) OR ci.instructor_id IN (${input.instructorIds.length?sql.join(input.instructorIds.map(value=>sql`${value}`),sql`, `):sql`NULL`}))`);
   conflicts.push(...rows.map(row=>({classId:row.id,name:row.name,weekday:session.weekday})));
   if(session.id){
    const {rows:[weekly]}=await tx.execute(sql`SELECT id,weekday,to_char(starts_at,'HH24:MI') AS "startsAt",to_char(ends_at,'HH24:MI') AS "endsAt",
      EXISTS(SELECT 1 FROM platform.student_plan_class_slots slot JOIN platform.student_plans sp
        ON sp.organization_id=slot.organization_id AND sp.id=slot.student_plan_id
        WHERE slot.organization_id=platform.class_weekly_sessions.organization_id
          AND slot.weekly_session_id=platform.class_weekly_sessions.id AND sp.active
          AND (sp.ends_on IS NULL OR sp.ends_on>=CURRENT_DATE)) AS contracted
      FROM platform.class_weekly_sessions WHERE organization_id=${org} AND class_id=${saved} AND id=${session.id} FOR UPDATE`);
    if(!weekly)throw new ConflictException('Um horário semanal foi alterado. Atualize e tente novamente.');
    const changed=Number(weekly.weekday)!==session.weekday||weekly.startsAt!==session.startsAt||weekly.endsAt!==session.endsAt;
    if(weekly.contracted&&changed)throw new ConflictException('Este horário faz parte de um contrato vigente ou futuro e não pode ser alterado. Crie um novo horário para preservar o combinado.');
    if(changed)await tx.execute(sql`UPDATE platform.class_weekly_sessions SET weekday=${session.weekday},starts_at=${session.startsAt},ends_at=${session.endsAt} WHERE organization_id=${org} AND class_id=${saved} AND id=${session.id}`);
    retainedWeeklyIds.push(String(weekly.id));
   }
   else if(id){const {rows:[weekly]}=await tx.execute(sql`SELECT id FROM platform.class_weekly_sessions WHERE organization_id=${org} AND class_id=${saved} AND weekday=${session.weekday} AND starts_at=${session.startsAt} AND ends_at=${session.endsAt} FOR UPDATE`);if(weekly)retainedWeeklyIds.push(String(weekly.id));else{const {rows:[created]}=await tx.execute(sql`INSERT INTO platform.class_weekly_sessions (organization_id,class_id,weekday,starts_at,ends_at) VALUES (${org},${saved},${session.weekday},${session.startsAt},${session.endsAt}) RETURNING id`);retainedWeeklyIds.push(String(created.id));}}
   else {const {rows:[weekly]}=await tx.execute(sql`INSERT INTO platform.class_weekly_sessions (organization_id,class_id,weekday,starts_at,ends_at) VALUES (${org},${saved},${session.weekday},${session.startsAt},${session.endsAt}) RETURNING id`);retainedWeeklyIds.push(String(weekly.id));}
  }
  const {rows:protectedRemoval}=await tx.execute(sql`SELECT slot.weekly_session_id AS id FROM platform.student_plan_class_slots slot
    JOIN platform.student_plans sp ON sp.organization_id=slot.organization_id AND sp.id=slot.student_plan_id
    WHERE slot.organization_id=${org} AND slot.class_id=${saved} AND sp.active
      AND (sp.ends_on IS NULL OR sp.ends_on>=CURRENT_DATE)
      AND (${retainedWeeklyIds.length?sql`slot.weekly_session_id NOT IN (${sql.join(retainedWeeklyIds.map(value=>sql`${value}`),sql`, `)})`:sql`true`})
    LIMIT 1`);
  if(protectedRemoval.length)throw new ConflictException('Este horário faz parte de um contrato vigente ou futuro e não pode ser removido. Crie um novo horário para preservar o combinado.');
  if(retainedWeeklyIds.length)await tx.execute(sql`DELETE FROM platform.class_weekly_sessions WHERE organization_id=${org} AND class_id=${saved} AND id NOT IN (${sql.join(retainedWeeklyIds.map(value=>sql`${value}`),sql`, `)})`);
  else await tx.execute(sql`DELETE FROM platform.class_weekly_sessions WHERE organization_id=${org} AND class_id=${saved}`);
  for(const instructorId of input.instructorIds)await tx.execute(sql`INSERT INTO platform.class_instructors (organization_id,class_id,instructor_id) VALUES (${org},${saved},${instructorId})`);
  await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'class',${saved},${id?'updated':'created'},${input.revision+1})`);
  return {id:saved,revision:input.revision+1,conflicts};
 });}
}
