import { beltTenure } from './tenure.js';
import {ConflictException,Inject,Injectable} from '@nestjs/common';import {sql} from '@platform/database';import type {z} from 'zod';import {DatabaseService} from '../../../core/database/database.service.js';import type {levelInput,rosterQuery,batchPromotionInput,promotionInput,examInput,participantInput} from './contracts.js';
import type { MartialTransaction } from '../database-types.js';
type Level=z.infer<typeof levelInput>;type Promotion=z.infer<typeof promotionInput>;type Exam=z.infer<typeof examInput>;type Participant=z.infer<typeof participantInput>;
@Injectable() export class Progression {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){} private get db(){return this.database.connections.martialArts.db;}
 async levels(org:string,discipline:string){const {rows}=await this.db.execute(sql`SELECT id,name,official_position AS "position",exists(
   SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=${org} AND f.discipline_id=${discipline} AND f.official_belts
 ) AS "locked",display_order AS "displayOrder",color,minimum_months AS "minimumMonths",minimum_attendance AS "minimumAttendance",criteria,active,revision FROM platform.progression_levels WHERE organization_id=${org} AND discipline_id=${discipline} ORDER BY official_position NULLS LAST,display_order,id LIMIT 200`);return rows;}
 async saveLevel(org:string,id:string|null,actor:string,v:Level){return this.db.transaction(async tx=>{let saved:string;
  const {rows:[policy]}=await tx.execute(sql`SELECT official_belts FROM platform.fixed_modalities
    WHERE organization_id=${org} AND discipline_id=${v.disciplineId} AND official_belts`);
  if(policy){
    if(!id || !v.minimumMonths) throw new ConflictException('A sequência oficial é fixa. Informe o prazo em meses.');
    const {rows:[old]}=await tx.execute(sql`SELECT minimum_months FROM platform.progression_levels
      WHERE organization_id=${org} AND discipline_id=${v.disciplineId} AND id=${id} AND revision=${v.revision}
        AND official_position IS NOT NULL AND minimum_months IS NOT NULL
        AND name=${v.name} AND display_order=${v.displayOrder} AND active=${v.active}
        AND color IS NOT DISTINCT FROM ${v.color} AND criteria IS NOT DISTINCT FROM ${v.criteria}
        AND minimum_attendance IS NOT DISTINCT FROM ${v.minimumAttendance} FOR UPDATE`);
    if(!old) throw new ConflictException('Somente o prazo de uma faixa intermediária pode mudar. Atualize a lista.');
    if(old.minimum_months===v.minimumMonths) return {id,revision:v.revision};
    await tx.execute(sql`UPDATE platform.progression_levels SET minimum_months=${v.minimumMonths}, revision=revision+1
      WHERE organization_id=${org} AND id=${id}`);
    await tx.execute(sql`INSERT INTO platform.student_events
      (organization_id,actor_id,resource_type,resource_id,event_type,revision,previous_months,new_months)
      VALUES (${org},${actor},'level',${id},'minimum_months_changed',${v.revision+1},${Number(old.minimum_months)},${v.minimumMonths})`);
    return {id,revision:v.revision+1};
  }
  if(id){const {rows:[r]}=await tx.execute(sql`UPDATE platform.progression_levels SET name=${v.name},display_order=${v.displayOrder},color=${v.color},minimum_months=${v.minimumMonths},minimum_attendance=${v.minimumAttendance},criteria=${v.criteria},active=${v.active},revision=revision+1 WHERE organization_id=${org} AND id=${id} AND discipline_id=${v.disciplineId} AND revision=${v.revision} RETURNING id`);if(!r)throw new ConflictException('Nível ausente ou alterado.');saved=String(r.id);}else{if(v.revision!==0)throw new ConflictException('Revisão inválida.');const {rows:[r]}=await tx.execute(sql`INSERT INTO platform.progression_levels (organization_id,discipline_id,name,display_order,color,minimum_months,minimum_attendance,criteria,active) VALUES (${org},${v.disciplineId},${v.name},${v.displayOrder},${v.color},${v.minimumMonths},${v.minimumAttendance},${v.criteria},${v.active}) RETURNING id`);saved=String(r.id);}await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'level',${saved},${id?'updated':'created'},${v.revision+1})`);return {id:saved,revision:v.revision+1};});}
 async roster(org:string,query:z.infer<typeof rosterQuery>){
  const {rows:[result]}=await this.db.execute(sql`
   WITH eligible AS (
    SELECT e.id AS enrollment_id, s.id AS student_id, s.full_name AS student_name, s.status AS student_status,
      d.id AS discipline_id, d.name AS discipline_name, level.id AS level_id, level.name AS level_name,
      event.promotion_date AS last_promotion, timeline.tenure
    FROM platform.enrollments e
    JOIN platform.students s ON s.organization_id=e.organization_id AND s.id=e.student_id
    JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id
    LEFT JOIN platform.progression_current current ON current.organization_id=e.organization_id
      AND current.student_id=e.student_id AND current.discipline_id=e.discipline_id
    LEFT JOIN platform.progression_levels level ON level.organization_id=e.organization_id AND level.id=current.level_id
    LEFT JOIN platform.progression_events event ON event.organization_id=e.organization_id AND event.id=current.event_id
    ${beltTenure}
    WHERE e.organization_id=${org} AND e.status='active'
      AND strpos(lower(s.full_name), lower(${query.search}))>0
      AND (${query.discipline??null}::uuid IS NULL OR e.discipline_id=${query.discipline??null}::uuid)
      AND (${query.studentStatus??null}::text IS NULL OR s.status=${query.studentStatus??null})
      AND (${!query.className} OR EXISTS (
        SELECT 1 FROM platform.enrollment_classes ec
        JOIN platform.classes c ON c.organization_id=ec.organization_id AND c.id=ec.class_id
        WHERE ec.organization_id=e.organization_id AND ec.enrollment_id=e.id
          AND strpos(lower(c.name), lower(${query.className ?? ''}))>0 AND ec.ended_at IS NULL))
   ), filtered AS (
    SELECT * FROM eligible WHERE
      (${query.tenure??null}::text IS NULL OR tenure->>'status'=${query.tenure??null}::text) AND
      (${query.level??null}::uuid IS NULL OR level_id=${query.level??null}::uuid)
      AND (${query.graduation??null}::text IS NULL OR (level_id IS NOT NULL)=(${query.graduation??null}::text='registered'))
   ), page AS (
    SELECT * FROM filtered ORDER BY student_name,student_id,discipline_id LIMIT 21 OFFSET ${(query.page-1)*20}
   ), distribution AS (
    SELECT discipline_id,discipline_name,level_id,level_name,count(*)::int AS count
    FROM eligible GROUP BY discipline_id,discipline_name,level_id,level_name
   )
   SELECT
     (SELECT count(DISTINCT student_id)::int FROM eligible) AS total,
     (SELECT count(DISTINCT student_id)::int FROM eligible WHERE level_id IS NOT NULL) AS registered,
     (SELECT count(DISTINCT student_id)::int FROM eligible WHERE level_id IS NULL) AS missing,
     coalesce((SELECT jsonb_agg(jsonb_build_object('discipline',discipline_name,'level',level_name,'count',count)
       ORDER BY discipline_name,discipline_id,level_name,level_id) FROM distribution),'[]'::jsonb) AS distribution,
     coalesce((SELECT jsonb_agg(jsonb_build_object('studentId',p.student_id,'studentName',p.student_name,
       'disciplineId',p.discipline_id,'disciplineName',p.discipline_name,'levelName',p.level_name,
       'tenure',p.tenure,'lastPromotion',p.last_promotion,'classes',coalesce(classes.names,'[]'::jsonb),
       'instructors',coalesce(classes.instructors,'[]'::jsonb)) ORDER BY p.student_name,p.student_id,p.discipline_id)
       FROM page p LEFT JOIN LATERAL (
        SELECT jsonb_agg(DISTINCT c.name) AS names, jsonb_agg(DISTINCT i.name) FILTER (WHERE i.id IS NOT NULL) AS instructors
        FROM platform.enrollment_classes ec
        JOIN platform.classes c ON c.organization_id=ec.organization_id AND c.id=ec.class_id
        LEFT JOIN platform.class_instructors ci ON ci.organization_id=c.organization_id AND ci.class_id=c.id
        LEFT JOIN platform.instructors i ON i.organization_id=ci.organization_id AND i.id=ci.instructor_id
        WHERE ec.organization_id=${org} AND ec.enrollment_id=p.enrollment_id AND ec.ended_at IS NULL
       ) classes ON true),'[]'::jsonb) AS items
  `);
  const items=Array.isArray(result.items) ? result.items : [];
  return {...result,items:items.slice(0,20),hasNext:items.length>20};
 }
 async history(org:string,student:string,discipline:string){const {rows:current}=await this.db.execute(sql`SELECT level_id AS "levelId",revision FROM platform.progression_current WHERE organization_id=${org} AND student_id=${student} AND discipline_id=${discipline}`);const {rows}=await this.db.execute(sql`SELECT id,previous_level_id AS "previousLevelId",new_level_id AS "newLevelId",promotion_date AS "promotionDate",instructor_id AS "instructorId",exam_result AS "examResult",exam_id AS "examId",notes,event_type AS "eventType",created_at AS "createdAt" FROM platform.progression_events WHERE organization_id=${org} AND student_id=${student} AND discipline_id=${discipline} ORDER BY created_at DESC,id DESC LIMIT 200`);return {current:current[0]??null,events:rows};}
 async approvedExams(org:string,student:string,discipline:string){const {rows}=await this.db.execute(sql`SELECT e.id,e.exam_date AS date FROM platform.graduation_exams e JOIN platform.exam_participants p ON p.organization_id=e.organization_id AND p.exam_id=e.id WHERE e.organization_id=${org} AND e.discipline_id=${discipline} AND p.student_id=${student} AND p.result='approved' ORDER BY e.exam_date DESC,e.id LIMIT 100`);return rows;}
 async promote(org:string,actor:string,v:Promotion){return this.db.transaction(tx=>this.promoteInTransaction(tx,org,actor,v));}
 async promoteInTransaction(tx:MartialTransaction,org:string,actor:string,v:Promotion){await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org+v.studentId+v.disciplineId}, 1013))`);const {rows:[current]}=await tx.execute(sql`SELECT level_id AS "levelId",revision FROM platform.progression_current WHERE organization_id=${org} AND student_id=${v.studentId} AND discipline_id=${v.disciplineId} FOR UPDATE`);if(Number(current?.revision??0)!==v.revision)throw new ConflictException('Graduação alterada. Atualize e tente novamente.');if((!current)!==(v.eventType==='initial'))throw new ConflictException('Tipo de registro incompatível com a graduação atual.');const {rows:[level]}=await tx.execute(sql`SELECT id FROM platform.progression_levels WHERE organization_id=${org} AND discipline_id=${v.disciplineId} AND id=${v.newLevelId} AND active FOR SHARE`);if(!level)throw new ConflictException('Nível indisponível.');if(v.instructorId){const {rows:[i]}=await tx.execute(sql`SELECT id FROM platform.instructors WHERE organization_id=${org} AND id=${v.instructorId} FOR SHARE`);if(!i)throw new ConflictException('Professor não encontrado.');}let examId:string|null=null;let examStudentId:string|null=null;if(v.examId){if(v.eventType==='correction')throw new ConflictException('Uma correção não pode ser vinculada a um exame.');const {rows:[participant]}=await tx.execute(sql`SELECT p.student_id FROM platform.exam_participants p JOIN platform.graduation_exams e ON e.organization_id=p.organization_id AND e.id=p.exam_id WHERE p.organization_id=${org} AND p.exam_id=${v.examId} AND p.student_id=${v.studentId} AND e.discipline_id=${v.disciplineId} AND p.result='approved' FOR SHARE OF p,e`);if(!participant)throw new ConflictException('O exame precisa estar aprovado para este aluno e modalidade.');const {rows:[registered]}=await tx.execute(sql`SELECT 1 FROM platform.progression_events WHERE organization_id=${org} AND exam_id=${v.examId} AND exam_student_id=${v.studentId} LIMIT 1`);if(registered)throw new ConflictException('Graduação deste exame já registrada.');const {rows:[enrollment]}=await tx.execute(sql`SELECT id FROM platform.enrollments WHERE organization_id=${org} AND student_id=${v.studentId} AND discipline_id=${v.disciplineId} AND status='active' FOR SHARE`);if(!enrollment)throw new ConflictException('Aluno sem matrícula ativa nesta modalidade.');examId=v.examId;examStudentId=v.studentId;}const {rows:[event]}=await tx.execute(sql`INSERT INTO platform.progression_events (organization_id,student_id,discipline_id,previous_level_id,new_level_id,promotion_date,instructor_id,exam_result,exam_id,exam_student_id,notes,actor_id,event_type) VALUES (${org},${v.studentId},${v.disciplineId},${current?.levelId??null},${v.newLevelId},${v.promotionDate},${v.instructorId},${v.examResult},${examId},${examStudentId},${v.notes},${actor},${v.eventType}) RETURNING id`);await tx.execute(sql`INSERT INTO platform.progression_current (organization_id,student_id,discipline_id,level_id,event_id,revision) VALUES (${org},${v.studentId},${v.disciplineId},${v.newLevelId},${event.id},${v.revision+1}) ON CONFLICT (organization_id,student_id,discipline_id) DO UPDATE SET level_id=excluded.level_id,event_id=excluded.event_id,revision=excluded.revision`);return {id:event.id,revision:v.revision+1};}

 async promoteExamBatch(org:string,examId:string,actor:string,input:z.infer<typeof batchPromotionInput>){
  const {rows:[exam]}=await this.db.execute<{ disciplineId:string; date:string }>(sql`
   SELECT discipline_id AS "disciplineId", exam_date::text AS date
   FROM platform.graduation_exams WHERE organization_id=${org} AND id=${examId}
  `);
  if(!exam) throw new ConflictException('Exame não encontrado.');
  const results=[];
  for(const item of input.items){
   try {
    await this.promote(org,actor,{...item,disciplineId:exam.disciplineId,promotionDate:exam.date,
     eventType:item.revision===0?'initial':'promotion',instructorId:null,examId,examResult:null,notes:null});
    results.push({studentId:item.studentId,success:true});
   } catch(error) {
    if(!(error instanceof ConflictException)) throw error;
    results.push({studentId:item.studentId,success:false,message:error.message});
   }
  }
  return {results};
 }
 async exams(org:string,page:number){const {rows}=await this.db.execute(sql`SELECT id,discipline_id AS "disciplineId",exam_date AS date,location,notes,revision FROM platform.graduation_exams WHERE organization_id=${org} ORDER BY exam_date DESC,id LIMIT 21 OFFSET ${(page-1)*20}`);return {items:rows.slice(0,20),hasNext:rows.length>20,page};}
 async examDetail(org:string,id:string){const {rows:[exam]}=await this.db.execute(sql`SELECT id,discipline_id AS "disciplineId",exam_date AS date,location,notes,revision FROM platform.graduation_exams WHERE organization_id=${org} AND id=${id}`);if(!exam)throw new ConflictException('Exame não encontrado.');const {rows:participants}=await this.db.execute(sql`SELECT p.student_id AS "studentId",s.full_name AS "studentName",p.result,p.observations,p.revision,
  current.level_id AS "currentLevelId",coalesce(current.revision,0) AS "graduationRevision",
  EXISTS(SELECT 1 FROM platform.progression_events ev WHERE ev.organization_id=p.organization_id
    AND ev.exam_id=p.exam_id AND ev.exam_student_id=p.student_id) AS "examPromotionRegistered"
  FROM platform.exam_participants p JOIN platform.students s ON s.organization_id=p.organization_id AND s.id=p.student_id
  JOIN platform.graduation_exams e ON e.organization_id=p.organization_id AND e.id=p.exam_id
  LEFT JOIN platform.progression_current current ON current.organization_id=p.organization_id
    AND current.student_id=p.student_id AND current.discipline_id=e.discipline_id WHERE p.organization_id=${org} AND p.exam_id=${id} ORDER BY s.full_name,s.id LIMIT 200`);return {exam,participants};}
 async saveExam(org:string,id:string|null,actor:string,v:Exam){return this.db.transaction(async tx=>{let saved:string;if(id){const {rows:[r]}=await tx.execute(sql`UPDATE platform.graduation_exams SET exam_date=${v.date},location=${v.location},notes=${v.notes},revision=revision+1 WHERE organization_id=${org} AND id=${id} AND discipline_id=${v.disciplineId} AND revision=${v.revision} RETURNING id`);if(!r)throw new ConflictException('Exame ausente ou alterado.');saved=String(r.id);}else{if(v.revision!==0)throw new ConflictException('Revisão inválida.');const {rows:[r]}=await tx.execute(sql`INSERT INTO platform.graduation_exams (organization_id,discipline_id,exam_date,location,notes) VALUES (${org},${v.disciplineId},${v.date},${v.location},${v.notes}) RETURNING id`);saved=String(r.id);}await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'exam',${saved},${id?'updated':'created'},${v.revision+1})`);return {id:saved,revision:v.revision+1};});}
 async participant(org:string,exam:string,actor:string,v:Participant){return this.db.transaction(async tx=>{const {rows:[event]}=await tx.execute(sql`SELECT discipline_id AS discipline FROM platform.graduation_exams WHERE organization_id=${org} AND id=${exam} FOR UPDATE`);if(!event)throw new ConflictException('Exame não encontrado.');const {rows:[enrollment]}=await tx.execute(sql`SELECT id FROM platform.enrollments WHERE organization_id=${org} AND student_id=${v.studentId} AND discipline_id=${event.discipline} AND status IN ('active','suspended') LIMIT 1`);if(!enrollment)throw new ConflictException('Aluno sem matrícula nesta modalidade.');const {rows:[current]}=await tx.execute(sql`SELECT revision FROM platform.exam_participants WHERE organization_id=${org} AND exam_id=${exam} AND student_id=${v.studentId} FOR UPDATE`);if(Number(current?.revision??0)!==v.revision)throw new ConflictException('Participação alterada.');await tx.execute(sql`INSERT INTO platform.exam_participants (organization_id,exam_id,student_id,result,observations,revision) VALUES (${org},${exam},${v.studentId},${v.result},${v.observations},${v.revision+1}) ON CONFLICT (organization_id,exam_id,student_id) DO UPDATE SET result=excluded.result,observations=excluded.observations,revision=excluded.revision`);await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'exam_participant',${v.studentId},'updated',${v.revision+1})`);return {revision:v.revision+1};});}
}
