import {ImageProcessing} from "../../../core/media/image-processing.js";
import type {portraitInput} from "./contracts.js";
import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from '@platform/database';
import type { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';
import type { MartialTransaction } from '../database-types.js';
import type { createStudentInput, studentInput, guardianInput, guardianLink, listing } from './contracts.js';
import { decryptStudentPrivateText, encryptStudentPrivateText } from './private-data.js';
type Student=z.infer<typeof studentInput>; type Guardian=z.infer<typeof guardianInput>; type Link=z.infer<typeof guardianLink>; type Listing=z.infer<typeof listing>;
@Injectable()
export class Students {
  constructor(@Inject(DatabaseService) private readonly database:DatabaseService) {}
  private get db(){return this.database.connections.martialArts.db;}
  private readonly processor=new ImageProcessing();
  async portrait(org:string,student:string){
    const {rows:[row]}=await this.db.execute(sql`SELECT coalesce(p.revision,0) AS revision,p.ciphertext IS NOT NULL AS present,
      s.date_of_birth>(now() AT TIME ZONE 'America/Sao_Paulo')::date-interval '18 years' AS minor
      FROM platform.students s LEFT JOIN platform.card_portraits p ON p.organization_id=s.organization_id AND p.student_id=s.id
      WHERE s.organization_id=${org} AND s.id=${student}`);
    if(!row)throw new NotFoundException();
    return row;
  }
  async changePortrait(org:string,student:string,actor:string,x:z.infer<typeof portraitInput>){
    const guardian=x.action==="authorize"?x.guardianId:null;
    let encrypted:string|null=null;
    if(x.action==="authorize"){
      const variants=await this.processor.process(Buffer.from(x.image,"base64"));
      const thumb=variants.find(v=>v.name==="thumb");
      if(!thumb)throw new ConflictException("Foto indisponível.");
      encrypted=encryptStudentPrivateText(thumb.data.toString("base64"),org,student,"portrait");
    }
    return this.db.transaction(async tx=>{
      const {rows:[record]}=await tx.execute(sql`SELECT date_of_birth>(now() AT TIME ZONE 'America/Sao_Paulo')::date-interval '18 years' AS minor
        FROM platform.students WHERE organization_id=${org} AND id=${student} FOR UPDATE`);
      if(!record)throw new NotFoundException();
      if(x.action==="authorize"){
        if(record.minor===null||Boolean(record.minor)!==Boolean(guardian))throw new ConflictException("Confira a autorização do titular ou responsável.");
        if(guardian){
          const {rows:[verified]}=await tx.execute(sql`SELECT 1 FROM platform.student_guardians WHERE organization_id=${org}
           AND student_id=${student} AND guardian_id=${guardian} AND authorized_contact FOR SHARE`);
          if(!verified)throw new ConflictException("Responsável sem vínculo de contato autorizado.");
        }
      }
      const {rows:[last]}=await tx.execute(sql`SELECT revision FROM platform.card_portraits WHERE organization_id=${org} AND student_id=${student}`);
      if((last?.revision??0)!==x.revision)throw new ConflictException("Atualize a ficha antes de alterar a foto.");
      const revision=x.revision+1;
      await tx.execute(sql`INSERT INTO platform.card_portraits(organization_id,student_id,revision,guardian_id,ciphertext)
        VALUES(${org},${student},${revision},${guardian},${encrypted})
        ON CONFLICT(organization_id,student_id) DO UPDATE SET ciphertext=excluded.ciphertext,revision=excluded.revision,guardian_id=excluded.guardian_id`);
      await tx.execute(sql`INSERT INTO platform.card_portrait_events(organization_id,student_id,revision,actor_id,action,guardian_id)
        VALUES(${org},${student},${revision},${actor},${x.action},${guardian})`);
      return {revision};
    });
  }

  async birthdays(org:string){
    const {rows}=await this.db.execute(sql`
      WITH calendar AS (SELECT (now() AT TIME ZONE coalesce((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date AS today)
      SELECT s.id,coalesce(nullif(s.preferred_name,''),s.full_name) AS name,to_char(today+i,'DD/MM') AS day,array_agg(DISTINCT c.name) AS classes
      FROM calendar CROSS JOIN generate_series(0,29) i
      JOIN platform.students s ON s.organization_id=${org} AND s.status='active'
      JOIN platform.enrollments e ON e.organization_id=s.organization_id AND e.student_id=s.id AND e.status='active'
      JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id
      JOIN platform.classes c ON c.organization_id=ec.organization_id AND c.id=ec.class_id
      WHERE ec.ended_at IS NULL AND today BETWEEN e.start_date AND coalesce(e.end_date,'infinity') AND s.date_of_birth<=today-interval '18 years'
        AND to_char(s.date_of_birth,'MMDD')=to_char(today+i,'MMDD')
      GROUP BY today,i,s.id,s.preferred_name,s.full_name ORDER BY i,name`);
    return rows;
  }

  async list(org:string,query:z.infer<typeof import("./contracts.js").studentFilters>){
    const pattern=`%${(query.search??'').replace(/[\\%_]/g,'\\$&')}%`;
    const {rows}=await this.db.execute(sql`SELECT id,full_name AS "fullName",preferred_name AS "preferredName",status,revision,created_at AS "createdAt" FROM platform.students s WHERE organization_id=${org}
      AND (${!query.disciplineId&&!query.classId} OR EXISTS(
        SELECT 1 FROM platform.enrollments e WHERE e.organization_id=s.organization_id AND e.student_id=s.id
        AND e.status IN ('active','suspended') AND (${query.disciplineId??null}::uuid IS NULL OR e.discipline_id=${query.disciplineId??null})
        AND (${query.classId??null}::uuid IS NULL OR EXISTS(SELECT 1 FROM platform.enrollment_classes ec
          WHERE ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.class_id=${query.classId??null} AND ec.ended_at IS NULL))))
      AND (${!query.search} OR full_name ILIKE ${pattern} ESCAPE '\\') AND (${query.status??null}::text IS NULL OR status=${query.status??null}) ORDER BY full_name,id LIMIT 21 OFFSET ${(query.page-1)*20}`);
    return {items:rows.slice(0,20),hasNext:rows.length>20,page:query.page};
  }
  async detail(org:string,id:string){
    const {rows:[student]}=await this.db.execute(sql`SELECT id,full_name AS "fullName",preferred_name AS "preferredName",date_of_birth AS "dateOfBirth",phone,email,address,"external_student_identifier" AS "externalStudentIdentifier",enrollment_date AS "enrollmentDate",status,revision FROM platform.students WHERE organization_id=${org} AND id=${id}`);
    if(!student)throw new NotFoundException('Aluno não encontrado.');
    const {rows:guardians}=await this.db.execute(sql`SELECT g.id,g.name,g.phone,g.email,g.revision,sg.relationship,sg.authorized_contact AS "authorizedContact",sg.responsible_payer AS "responsiblePayer" FROM platform.student_guardians sg JOIN platform.guardians g ON g.organization_id=sg.organization_id AND g.id=sg.guardian_id WHERE sg.organization_id=${org} AND sg.student_id=${id} ORDER BY g.name,g.id`);
    return {student,guardians};
  }
  async privateField(org:string,id:string,actor:string,field:'emergency_contact'|'observations'){
    const column=field==='emergency_contact'?'emergency_contact_ciphertext':'observations_ciphertext';
    const revisionColumn=field==='emergency_contact'?'emergency_revision':'observations_revision';
    return this.db.transaction(async tx=>{
      const {rows:[row]}=await tx.execute(sql`SELECT pdata.${sql.raw(column)} AS ciphertext,pdata.${sql.raw(revisionColumn)} AS revision FROM platform.students s LEFT JOIN platform.student_private_data pdata ON pdata.organization_id=s.organization_id AND pdata.student_id=s.id WHERE s.organization_id=${org} AND s.id=${id} FOR SHARE OF s`);
      if(!row)throw new NotFoundException('Aluno não encontrado.');
      const value=decryptStudentPrivateText(row.ciphertext===null?null:String(row.ciphertext),org,id,field);
      await tx.execute(sql`INSERT INTO platform.student_private_data_events (organization_id,student_id,actor_id,action) VALUES (${org},${id},${actor},${field==='emergency_contact'?'emergency_read':'observations_read'})`);
      return {value,revision:Number(row.revision??0)};
    });
  }
  async savePrivateField(org:string,id:string,actor:string,field:'emergency_contact'|'observations',value:string|null,revision:number){
    return this.db.transaction(tx => this.savePrivateInTransaction(tx, org, id, actor, field, value, revision));
  }

  private async savePrivateInTransaction(tx: MartialTransaction, org: string, id: string, actor: string,
    field: 'emergency_contact' | 'observations', value: string | null, revision: number) {
    const column=field==='emergency_contact'?'emergency_contact_ciphertext':'observations_ciphertext';
    const revisionColumn=field==='emergency_contact'?'emergency_revision':'observations_revision';
    const otherRevision=field==='emergency_contact'?'observations_revision':'emergency_revision';
    const otherCipher=field==='emergency_contact'?'observations_ciphertext':'emergency_contact_ciphertext';
    const ciphertext=encryptStudentPrivateText(value,org,id,field);
    const {rows:[student]}=await tx.execute(sql`SELECT id FROM platform.students WHERE organization_id=${org} AND id=${id} FOR UPDATE`);
    if(!student)throw new NotFoundException('Aluno não encontrado.');
    const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.student_private_data (organization_id,student_id,${sql.raw(column)},${sql.raw(revisionColumn)},${sql.raw(otherRevision)},${sql.raw(otherCipher)}) SELECT ${org},${id},${ciphertext},1,0,NULL
      WHERE ${revision}=0 OR EXISTS (SELECT 1 FROM platform.student_private_data current_data WHERE current_data.organization_id=${org}
        AND current_data.student_id=${id} AND current_data.${sql.raw(revisionColumn)}=${revision})
      ON CONFLICT (organization_id,student_id) DO UPDATE SET ${sql.raw(column)}=excluded.${sql.raw(column)},${sql.raw(revisionColumn)}=platform.student_private_data.${sql.raw(revisionColumn)}+1,updated_at=now()
      WHERE platform.student_private_data.${sql.raw(revisionColumn)}=${revision} RETURNING ${sql.raw(revisionColumn)} AS revision`);
    if(!row)throw new ConflictException('Dado privado alterado. Recarregue e tente novamente.');
    await tx.execute(sql`INSERT INTO platform.student_private_data_events (organization_id,student_id,actor_id,action) VALUES (${org},${id},${actor},${field==='emergency_contact'?'emergency_updated':'observations_updated'})`);
    return {revision:Number(row.revision)};
  }

  async create(org: string, actor: string, input: z.infer<typeof createStudentInput>) {
    const { guardian, emergencyContact, observations, ...student } = input;
    return this.db.transaction(async tx => {
      const saved = await this.saveInTransaction(tx, org, null, actor, student);
      if (emergencyContact) await this.savePrivateInTransaction(tx, org, saved.id, actor, 'emergency_contact', emergencyContact, 0);
      if (observations) await this.savePrivateInTransaction(tx, org, saved.id, actor, 'observations', observations, 0);
      if (!guardian) return saved;

      const { person, ...link } = guardian;
      const guardianId = 'guardianId' in person ? person.guardianId
        : (await this.saveGuardianInTransaction(tx, org, null, actor, { ...person, revision: 0 })).id;
      const { revision } = await this.linkInTransaction(tx, org, saved.id, actor, { ...link, guardianId });
      return { id: saved.id, revision };
    });
  }

  async save(org:string,id:string|null,actor:string,input:Student){
    return this.db.transaction(tx=>this.saveInTransaction(tx,org,id,actor,input));
  }
  async saveInTransaction(tx:MartialTransaction,org:string,id:string|null,actor:string,input:Student){
      let saved:string;
      if(id){const {rows:[row]}=await tx.execute(sql`UPDATE platform.students SET full_name=${input.fullName},preferred_name=${input.preferredName??null},date_of_birth=${input.dateOfBirth},phone=${input.phone},email=${input.email},address=${input.address??null},external_student_identifier=${input.externalStudentIdentifier??null},enrollment_date=${input.enrollmentDate},status=${input.status},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND revision=${input.revision} RETURNING id`);if(!row)throw new ConflictException('Aluno ausente ou alterado. Atualize e tente novamente.');saved=String(row.id);}
      else {if(input.revision!==0)throw new ConflictException('Revisão inválida.');const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.students (organization_id,full_name,preferred_name,date_of_birth,phone,email,address,external_student_identifier,enrollment_date,status) VALUES (${org},${input.fullName},${input.preferredName??null},${input.dateOfBirth},${input.phone},${input.email},${input.address??null},${input.externalStudentIdentifier??null},${input.enrollmentDate},${input.status}) RETURNING id`);saved=String(row.id);}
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
    if(!input.authorizedContact){
      await tx.execute(sql`WITH revoked AS (
        UPDATE platform.card_portraits SET ciphertext=NULL,guardian_id=NULL,revision=revision+1
          WHERE organization_id=${org} AND student_id=${studentId} AND guardian_id=${input.guardianId} AND ciphertext IS NOT NULL
          RETURNING revision
      ) INSERT INTO platform.card_portrait_events(organization_id,student_id,revision,actor_id,action,guardian_id)
        SELECT ${org},${studentId},revision,${actor},'revoke',${input.guardianId} FROM revoked`);
    }
    const revision=Number(student.revision)+1;
    await tx.execute(sql`UPDATE platform.students SET revision=${revision},updated_at=now() WHERE organization_id=${org} AND id=${studentId}`);
    await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'student',${studentId},'guardian_linked',${revision})`);
    return {revision};
  }
}
