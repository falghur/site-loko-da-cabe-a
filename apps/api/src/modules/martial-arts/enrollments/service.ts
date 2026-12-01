import { ConflictException, NotFoundException, Inject, Injectable } from '@nestjs/common';
import { sql } from '@platform/database';
import type { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';
import type { enrollmentInput } from './contracts.js';
import type { MartialTransaction } from '../database-types.js';
type Input=z.infer<typeof enrollmentInput>;
@Injectable()
export class Enrollments {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}
 private get db(){return this.database.connections.martialArts.db;}
 async list(org:string,page:number){const {rows}=await this.db.execute(sql`SELECT e.id,e.student_id AS "studentId",s.full_name AS "studentName",e.discipline_id AS "disciplineId",d.name AS discipline,e.start_date AS "startDate",e.end_date AS "endDate",e.status,e.revision FROM platform.enrollments e JOIN platform.students s ON s.organization_id=e.organization_id AND s.id=e.student_id JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id WHERE e.organization_id=${org} ORDER BY e.created_at DESC,e.id LIMIT 21 OFFSET ${(page-1)*20}`);return {items:rows.slice(0,20),hasNext:rows.length>20,page};}
 async detail(org:string,id:string){const {rows:[row]}=await this.db.execute(sql`SELECT id,student_id AS "studentId",discipline_id AS "disciplineId",start_date AS "startDate",end_date AS "endDate",status,observations,revision FROM platform.enrollments WHERE organization_id=${org} AND id=${id}`);if(!row)throw new ConflictException('Matrícula não encontrada.');const {rows:history}=await this.db.execute(sql`SELECT ec.class_id AS "classId",c.name AS "className",ec.started_at AS "startedAt",ec.ended_at AS "endedAt" FROM platform.enrollment_classes ec JOIN platform.classes c ON c.organization_id=ec.organization_id AND c.id=ec.class_id WHERE ec.organization_id=${org} AND ec.enrollment_id=${id} ORDER BY ec.started_at,ec.id`);return {...row,history};}
 async classStudents(org: string, classId: string, page: number, search: string, mode: 'members'|'eligible'|'search') {
  const { rows: [klass] } = await this.db.execute<{ discipline_id: string }>(sql`
    SELECT discipline_id FROM platform.classes WHERE organization_id=${org} AND id=${classId}
  `);
  if (!klass) throw new NotFoundException("Turma não encontrada.");
  const term = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const { rows } = await this.db.execute(sql`
    SELECT s.id,s.full_name AS name,e.status AS "enrollmentStatus",s.status AS "studentStatus",
      ec.enrollment_id IS NOT NULL AS assigned
    FROM platform.students s
    LEFT JOIN platform.enrollments e ON e.organization_id=s.organization_id AND e.student_id=s.id
      AND e.discipline_id=${klass.discipline_id} AND e.status IN ('active','suspended')
    LEFT JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id
      AND ec.class_id=${classId} AND ec.ended_at IS NULL
    WHERE s.organization_id=${org}
      AND (${mode !== 'members'} OR ec.enrollment_id IS NOT NULL)
      AND (${mode !== 'eligible'} OR (e.status='active' AND s.status='active' AND ec.enrollment_id IS NULL))
      AND (${!search} OR s.full_name ILIKE ${term} OR s.preferred_name ILIKE ${term})
    ORDER BY s.full_name,s.id LIMIT 21 OFFSET ${(page-1)*20}
  `);
  return { items: rows.slice(0,20), hasNext: rows.length > 20, page };
 }

 async setClassStudent(org: string, classId: string, studentId: string, actor: string, assigned: boolean) {
  return this.db.transaction(tx => this.setClassStudentInTransaction(tx,org,classId,studentId,actor,assigned));
 }
 async setClassStudentInTransaction(tx:MartialTransaction,org: string, classId: string, studentId: string, actor: string, assigned: boolean) {
   await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org}, 1012))`);
   const { rows: [klass] } = await tx.execute<{ discipline_id: string; capacity: number; active: boolean }>(sql`
     SELECT discipline_id,capacity,active FROM platform.classes WHERE organization_id=${org} AND id=${classId} FOR UPDATE
   `);
   if (!klass) throw new NotFoundException("Turma não encontrada.");
   const { rows: [student] } = await tx.execute<{ status: string }>(sql`
     SELECT status FROM platform.students WHERE organization_id=${org} AND id=${studentId} FOR SHARE
   `);
   if (!student) throw new NotFoundException("Aluno não encontrado.");
   const { rows: [enrollment] } = await tx.execute<{ id: string; status: string; revision: number }>(sql`
     SELECT id,status,revision FROM platform.enrollments
     WHERE organization_id=${org} AND student_id=${studentId} AND discipline_id=${klass.discipline_id}
       AND status IN ('active','suspended') FOR UPDATE
   `);
   if (!enrollment) throw new ConflictException("O aluno precisa de uma matrícula ativa nesta modalidade.");
   const { rows: [membership] } = await tx.execute<{ id: string }>(sql`
     SELECT id FROM platform.enrollment_classes WHERE organization_id=${org} AND enrollment_id=${enrollment.id}
       AND class_id=${classId} AND ended_at IS NULL
   `);
   if (assigned) {
    if (membership) throw new ConflictException("O aluno já está vinculado a esta turma.");
    if (!klass.active) throw new ConflictException("A turma está inativa.");
    if (student.status !== "active" || enrollment.status !== "active") throw new ConflictException("O aluno e sua matrícula precisam estar ativos.");
    const { rows: [count] } = await tx.execute<{ total: number }>(sql`
      SELECT count(*)::int AS total FROM platform.enrollment_classes ec JOIN platform.enrollments e
        ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id
      WHERE ec.organization_id=${org} AND ec.class_id=${classId} AND ec.ended_at IS NULL AND e.status IN ('active','suspended')
    `);
    if (count.total >= klass.capacity) throw new ConflictException("A turma atingiu a capacidade.");
    await tx.execute(sql`INSERT INTO platform.enrollment_classes (organization_id,enrollment_id,class_id)
      VALUES (${org},${enrollment.id},${classId})`);
   } else {
    if (!membership) throw new ConflictException("O aluno não está vinculado a esta turma.");
    await tx.execute(sql`UPDATE platform.enrollment_classes SET ended_at=now() WHERE organization_id=${org} AND id=${membership.id}`);
   }
   await tx.execute(sql`UPDATE platform.enrollments SET revision=revision+1,updated_at=now()
     WHERE organization_id=${org} AND id=${enrollment.id}`);
   await tx.execute(sql`
     INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision)
     VALUES (${org},${actor},'enrollment',${enrollment.id},${assigned ? "class_assigned" : "class_removed"},${enrollment.revision+1})
   `);
   return { assigned };
 }
 async save(org:string,id:string|null,actor:string,input:Input){return this.db.transaction(tx=>this.saveInTransaction(tx,org,id,actor,input));}
 async saveInTransaction(tx:MartialTransaction,org:string,id:string|null,actor:string,input:Input){
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org}, 1012))`);
  const {rows:[student]}=await tx.execute(sql`SELECT id FROM platform.students WHERE organization_id=${org} AND id=${input.studentId} FOR SHARE`);if(!student)throw new ConflictException('Aluno não encontrado.');
  const {rows:[discipline]}=await tx.execute(sql`SELECT id FROM platform.disciplines WHERE organization_id=${org} AND id=${input.disciplineId} FOR SHARE`);if(!discipline)throw new ConflictException('Modalidade não encontrada.');
  const {rows:[duplicate]}=await tx.execute(sql`SELECT id FROM platform.enrollments WHERE organization_id=${org} AND student_id=${input.studentId} AND discipline_id=${input.disciplineId} AND status IN ('active','suspended') AND (${id}::uuid IS NULL OR id<>${id}::uuid) LIMIT 1`);if(duplicate&&input.status!=='ended')throw new ConflictException('Já existe matrícula ativa ou suspensa nesta modalidade.');
  let saved:string;
  if(id){const {rows:[row]}=await tx.execute(sql`UPDATE platform.enrollments SET start_date=${input.startDate},end_date=${input.endDate},status=${input.status},observations=${input.observations},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND student_id=${input.studentId} AND discipline_id=${input.disciplineId} AND revision=${input.revision} RETURNING id`);if(!row)throw new ConflictException('Matrícula ausente ou alterada. Atualize e tente novamente.');saved=String(row.id);}
  else {if(input.revision!==0)throw new ConflictException('Revisão inválida.');const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.enrollments (organization_id,student_id,discipline_id,start_date,end_date,status,observations) VALUES (${org},${input.studentId},${input.disciplineId},${input.startDate},${input.endDate},${input.status},${input.observations}) RETURNING id`);saved=String(row.id);}
  await tx.execute(sql`INSERT INTO platform.enrollment_status_history (organization_id,enrollment_id,status,actor_id) VALUES (${org},${saved},${input.status},${actor})`);
  const {rows:current}=await tx.execute(sql`SELECT class_id AS id FROM platform.enrollment_classes WHERE organization_id=${org} AND enrollment_id=${saved} AND ended_at IS NULL`);
  const existing=new Set(current.map(row=>String(row.id)));
  for(const classId of input.classIds){
   const {rows:[klass]}=await tx.execute(sql`SELECT id,capacity,active FROM platform.classes WHERE organization_id=${org} AND id=${classId} AND discipline_id=${input.disciplineId} FOR UPDATE`);if(!klass||!klass.active)throw new ConflictException('Turma indisponível para esta modalidade.');
   if(!existing.has(classId)){
    const {rows:[count]}=await tx.execute(sql`SELECT count(*)::int AS total FROM platform.enrollment_classes ec JOIN platform.enrollments e ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id WHERE ec.organization_id=${org} AND ec.class_id=${classId} AND ec.ended_at IS NULL AND e.status IN ('active','suspended')`);
    if(Number(count.total)>=Number(klass.capacity))throw new ConflictException('A turma atingiu a capacidade.');
    await tx.execute(sql`INSERT INTO platform.enrollment_classes (organization_id,enrollment_id,class_id) VALUES (${org},${saved},${classId})`);
   }
  }
  for(const classId of existing)if(!input.classIds.includes(classId))await tx.execute(sql`UPDATE platform.enrollment_classes SET ended_at=now() WHERE organization_id=${org} AND enrollment_id=${saved} AND class_id=${classId} AND ended_at IS NULL`);
  await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'enrollment',${saved},${id?'updated':'created'},${input.revision+1})`);
  return {id:saved,revision:input.revision+1};
 }
}
