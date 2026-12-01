import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from '@platform/database';
import type { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';
import type { MartialTransaction } from '../database-types.js';
import type { studentInput, guardianInput, guardianLink, listing } from './contracts.js';
type Student=z.infer<typeof studentInput>; type Guardian=z.infer<typeof guardianInput>; type Link=z.infer<typeof guardianLink>; type Listing=z.infer<typeof listing>;
@Injectable()
export class Students {
  constructor(@Inject(DatabaseService) private readonly database:DatabaseService) {}
  private get db(){return this.database.connections.martialArts.db;}
  async list(org:string,query:Listing){
    const pattern=`%${(query.search??'').replace(/[\\%_]/g,'\\$&')}%`;
    const {rows}=await this.db.execute(sql`SELECT id,full_name AS "fullName",preferred_name AS "preferredName",status,revision,created_at AS "createdAt" FROM platform.students WHERE organization_id=${org} AND (${!query.search} OR full_name ILIKE ${pattern} ESCAPE '\\') AND (${query.status??null}::text IS NULL OR status=${query.status??null}) ORDER BY full_name,id LIMIT 21 OFFSET ${(query.page-1)*20}`);
    return {items:rows.slice(0,20),hasNext:rows.length>20,page:query.page};
  }
  async detail(org:string,id:string){
    const {rows:[student]}=await this.db.execute(sql`SELECT id,full_name AS "fullName",preferred_name AS "preferredName",date_of_birth AS "dateOfBirth",phone,email,address,"external_student_identifier" AS "externalStudentIdentifier",enrollment_date AS "enrollmentDate",emergency_contact AS "emergencyContact",observations,status,revision FROM platform.students WHERE organization_id=${org} AND id=${id}`);
    if(!student)throw new NotFoundException('Aluno não encontrado.');
    const {rows:guardians}=await this.db.execute(sql`SELECT g.id,g.name,g.phone,g.email,g.revision,sg.relationship,sg.authorized_contact AS "authorizedContact",sg.responsible_payer AS "responsiblePayer" FROM platform.student_guardians sg JOIN platform.guardians g ON g.organization_id=sg.organization_id AND g.id=sg.guardian_id WHERE sg.organization_id=${org} AND sg.student_id=${id} ORDER BY g.name,g.id`);
    return {student,guardians};
  }
  async save(org:string,id:string|null,actor:string,input:Student){
    return this.db.transaction(tx=>this.saveInTransaction(tx,org,id,actor,input));
  }
  async saveInTransaction(tx:MartialTransaction,org:string,id:string|null,actor:string,input:Student){
      let saved:string;
      if(id){const {rows:[row]}=await tx.execute(sql`UPDATE platform.students SET full_name=${input.fullName},preferred_name=${input.preferredName??null},date_of_birth=${input.dateOfBirth},phone=${input.phone},email=${input.email},address=${input.address??null},external_student_identifier=${input.externalStudentIdentifier??null},enrollment_date=${input.enrollmentDate},emergency_contact=${input.emergencyContact},observations=${input.observations},status=${input.status},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND revision=${input.revision} RETURNING id`);if(!row)throw new ConflictException('Aluno ausente ou alterado. Atualize e tente novamente.');saved=String(row.id);}
      else {if(input.revision!==0)throw new ConflictException('Revisão inválida.');const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.students (organization_id,full_name,preferred_name,date_of_birth,phone,email,address,external_student_identifier,enrollment_date,emergency_contact,observations,status) VALUES (${org},${input.fullName},${input.preferredName??null},${input.dateOfBirth},${input.phone},${input.email},${input.address??null},${input.externalStudentIdentifier??null},${input.enrollmentDate},${input.emergencyContact},${input.observations},${input.status}) RETURNING id`);saved=String(row.id);}
      await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'student',${saved},${id?'updated':'created'},${input.revision+1})`);
      return {id:saved,revision:input.revision+1};
  }
  async guardians(org:string,page:number){const {rows}=await this.db.execute(sql`SELECT id,name,phone,email,revision FROM platform.guardians WHERE organization_id=${org} ORDER BY name,id LIMIT 21 OFFSET ${(page-1)*20}`);return {items:rows.slice(0,20),hasNext:rows.length>20,page};}
  async saveGuardian(org:string,id:string|null,actor:string,input:Guardian){return this.db.transaction(tx=>this.saveGuardianInTransaction(tx,org,id,actor,input));}
  async saveGuardianInTransaction(tx:MartialTransaction,org:string,id:string|null,actor:string,input:Guardian){
    let saved:string;
    if(id){const {rows:[row]}=await tx.execute(sql`UPDATE platform.guardians SET name=${input.name},phone=${input.phone},email=${input.email},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND revision=${input.revision} RETURNING id`);if(!row)throw new ConflictException('Responsável ausente ou alterado. Atualize e tente novamente.');saved=String(row.id);}
    else {if(input.revision!==0)throw new ConflictException('Revisão inválida.');const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.guardians (organization_id,name,phone,email) VALUES (${org},${input.name},${input.phone},${input.email}) RETURNING id`);saved=String(row.id);}
    await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'guardian',${saved},${id?'updated':'created'},${input.revision+1})`);
    return {id:saved,revision:input.revision+1};
  }
  async link(org:string,studentId:string,actor:string,input:Link){return this.db.transaction(tx=>this.linkInTransaction(tx,org,studentId,actor,input));}
  async linkInTransaction(tx:MartialTransaction,org:string,studentId:string,actor:string,input:Link){
    const {rows:[student]}=await tx.execute(sql`SELECT revision FROM platform.students WHERE organization_id=${org} AND id=${studentId} FOR UPDATE`);if(!student)throw new NotFoundException('Aluno não encontrado.');
    const {rows:[guardian]}=await tx.execute(sql`SELECT id FROM platform.guardians WHERE organization_id=${org} AND id=${input.guardianId} FOR SHARE`);if(!guardian)throw new NotFoundException('Responsável não encontrado.');
    await tx.execute(sql`INSERT INTO platform.student_guardians (organization_id,student_id,guardian_id,relationship,authorized_contact,responsible_payer) VALUES (${org},${studentId},${input.guardianId},${input.relationship},${input.authorizedContact},${input.responsiblePayer??false}) ON CONFLICT (organization_id,student_id,guardian_id) DO UPDATE SET relationship=excluded.relationship,authorized_contact=excluded.authorized_contact,responsible_payer=excluded.responsible_payer`);
    const revision=Number(student.revision)+1;
    await tx.execute(sql`UPDATE platform.students SET revision=${revision},updated_at=now() WHERE organization_id=${org} AND id=${studentId}`);
    await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'student',${studentId},'guardian_linked',${revision})`);
    return {revision};
  }
}
