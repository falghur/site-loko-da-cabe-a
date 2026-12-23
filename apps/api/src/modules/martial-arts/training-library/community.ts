import {ConflictException,NotFoundException} from "@nestjs/common";
import {sql} from "@platform/database";
import {z} from "zod";
import type {MartialTransaction} from "../database-types.js";
type Db=Pick<MartialTransaction,"execute">;

export const feedbackInput=z.discriminatedUnion("action",[
 z.strictObject({action:z.literal("placement"),revision:z.number().int().min(0),document:z.boolean(),eventId:z.uuid().nullable().optional()}),
 z.strictObject({action:z.literal("preferences"),revision:z.number().int().min(0),questions:z.boolean(),acknowledge:z.boolean()}),
 z.strictObject({action:z.literal("answer"),id:z.uuid(),answer:z.string().trim().min(1).max(1600)})
]);
export const studentInput=z.discriminatedUnion("action",[
 z.strictObject({action:z.literal("ack"),revision:z.number().int().positive()}),
 z.strictObject({action:z.literal("ask"),question:z.string().trim().min(3).max(600)}),
 z.strictObject({action:z.literal("read")})
]);

export async function adult(db:Db,org:string,student:string){
 const {rows:[row]}=await db.execute(sql`SELECT 1 FROM platform.students s WHERE s.organization_id=${org} AND s.id=${student}
   AND s.status='active' AND s.date_of_birth<=(now() AT TIME ZONE 'America/Sao_Paulo')::date-interval '18 years'
   AND EXISTS(SELECT 1 FROM platform.enrollments e WHERE e.organization_id=s.organization_id AND e.student_id=s.id
     AND e.status='active' AND (now() AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN e.start_date AND coalesce(e.end_date,'infinity'))`);
 return !!row;
}

export async function referral(tx:MartialTransaction,org:string,student:string,action:"get"|"create"|"revoke"){
 await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org+student},211))`);
 if(action==="revoke"){
   await tx.execute(sql`UPDATE platform.school_referrals SET revoked_at=now() WHERE organization_id=${org} AND student_id=${student} AND revoked_at IS NULL`);
 }
 if(!await adult(tx,org,student))return {enabled:false};
 if(action==="create"){
   await tx.execute(sql`INSERT INTO platform.school_referrals(organization_id,student_id)
     SELECT ${org},${student} WHERE (SELECT count(*) FROM platform.school_referrals WHERE organization_id=${org}
      AND student_id=${student} AND created_at>now()-interval '1 day')<5 ON CONFLICT DO NOTHING`);
 }
 const {rows:[entry]}=await tx.execute(sql`SELECT id FROM platform.school_referrals WHERE organization_id=${org} AND student_id=${student} AND revoked_at IS NULL`);
 if(action==="create"&&!entry)throw new ConflictException("Limite de novos links atingido.");
 return {enabled:true,code:entry?.id??null};
}

export async function feedback(db:Db,org:string,material:string,student?:string){
 const {rows:[prefs]}=await db.execute(sql`SELECT questions,acknowledge,revision FROM platform.study_preferences
    WHERE organization_id=${org} AND material_id=${material} ORDER BY revision DESC LIMIT 1`);
 const questions=!!prefs?.questions&&(!student||await adult(db,org,student));
 const {rows:messages}=questions?await db.execute(sql`SELECT q.id,q.question,q.answer,q.created_at AS sent,q.answered_at AS answered
   FROM platform.study_questions q WHERE q.organization_id=${org} AND q.material_id=${material} AND (${student??null}::uuid IS NULL OR q.student_id=${student??null})
   ORDER BY q.answered_at IS NULL DESC,q.created_at DESC LIMIT 100`):{rows:[]};
 const {rows:[count]}=await db.execute(sql`SELECT count(*)::int AS total FROM platform.study_acknowledgments a
    JOIN platform.training_materials m ON m.organization_id=a.organization_id AND m.id=a.material_id AND m.revision=a.revision
    WHERE a.organization_id=${org} AND a.material_id=${material} AND (${student??null}::uuid IS NULL OR a.student_id=${student??null})`);
 const history=student?undefined:(await db.execute(sql`SELECT revision,document,material_revision AS "version",title,recorded_at AS date, instructions
   FROM platform.material_placements WHERE organization_id=${org} AND material_id=${material} ORDER BY revision DESC LIMIT 50`)).rows;
 return {history,questions,messages,acknowledge:!!prefs?.acknowledge,revision:prefs?.revision??0,total:count.total};
}

export async function manageFeedback(tx:MartialTransaction,org:string,material:string,actor:string,input:z.infer<typeof feedbackInput>){
 const {rows:[item]}=await tx.execute(sql`SELECT id,revision,state,title,content_markdown FROM platform.training_materials WHERE organization_id=${org} AND id=${material} FOR UPDATE`);
 if(!item)throw new NotFoundException();
 const current=await feedback(tx,org,material);
 if(input.action==="placement"){
   if((input.document||input.eventId)&&item.state!=="published")throw new ConflictException("Publique o material antes de vinculá-lo.");
   const {rows:[last]}=await tx.execute(sql`SELECT revision,event_id FROM platform.material_placements
    WHERE organization_id=${org} AND material_id=${material} ORDER BY revision DESC LIMIT 1`);
   if(input.revision!==(last?.revision??0))throw new ConflictException("Atualize a versão.");
   if(input.eventId===undefined&&last?.event_id)throw new ConflictException("Revise o vínculo com o evento.");
   if(input.eventId){
     const {rows:[event]}=await tx.execute(sql`SELECT id FROM platform.school_events WHERE organization_id=${org} AND id=${input.eventId}`);
     if(!event)throw new NotFoundException();
   }
   await tx.execute(sql`INSERT INTO platform.material_placements(organization_id,material_id,revision,actor_id,document,event_id,instructions,material_revision,title)
     VALUES(${org},${material},${input.revision+1},${actor},${input.document},${input.eventId??null},${item.content_markdown??""},${item.revision},${item.title})`);
 }else if(input.action==="preferences"){
   if(current.revision!==input.revision)throw new ConflictException("Configuração alterada.");
   await tx.execute(sql`INSERT INTO platform.study_preferences(organization_id,material_id,actor_id,revision,questions,acknowledge)
     VALUES(${org},${material},${actor},${input.revision+1},${input.questions},${input.acknowledge})`);
 }else{
   if(!current.questions)throw new ConflictException();
   const {rows:[answered]}=await tx.execute(sql`UPDATE platform.study_questions SET answer=${input.answer},teacher=${actor},answered_at=now()
     WHERE organization_id=${org} AND id=${input.id} AND material_id=${material} AND answered_at IS NULL RETURNING id`);
   if(!answered)throw new ConflictException("Pergunta ausente ou já respondida.");
 }
 return feedback(tx,org,material);
}

export async function interact(tx:MartialTransaction,org:string,material:string,student:string,input:z.infer<typeof studentInput>){
 if(input.action==="read")return feedback(tx,org,material,student);
 const {rows:[item]}=await tx.execute(sql`SELECT id,revision,title,content_markdown FROM platform.training_materials
   WHERE organization_id=${org} AND id=${material} AND state='published' FOR UPDATE`);
 if(!item)throw new NotFoundException();
 const current=await feedback(tx,org,material,student);
 if(input.action==="ask"&&current.questions){
   const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.study_questions(organization_id,material_id,student_id,question)
    SELECT ${org},${material},${student},${input.question} WHERE NOT EXISTS(
      SELECT 1 FROM platform.study_questions WHERE organization_id=${org} AND material_id=${material}
      AND student_id=${student} AND created_at>now()-interval '1 minute') RETURNING id`);
   if(!row)throw new ConflictException("Aguarde um minuto antes de enviar outra pergunta.");
 }else if(input.action==="ack"&&current.acknowledge&&input.revision===item.revision){
   await tx.execute(sql`INSERT INTO platform.study_acknowledgments(organization_id,material_id,student_id,revision,snapshot)
    VALUES(${org},${material},${student},${input.revision},${JSON.stringify(item)}::jsonb) ON CONFLICT DO NOTHING`);
 }else throw new ConflictException("Consulte a versão mais recente do material.");
 return feedback(tx,org,material,student);
}
