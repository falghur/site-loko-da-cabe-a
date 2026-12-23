import { ConflictException, NotFoundException, Inject, Injectable } from '@nestjs/common';
import { sql } from '@platform/database';
import type { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';
import type { agreementInput, enrollmentInput } from './contracts.js';
import type { MartialTransaction } from '../database-types.js';
import { Finance } from '../finance/service.js';
type Input=z.infer<typeof enrollmentInput>;
type Agreement=z.infer<typeof agreementInput>;

function previousDate(date:string){const value=new Date(`${date}T00:00:00.000Z`);value.setUTCDate(value.getUTCDate()-1);return value.toISOString().slice(0,10);}
function minutes(value:string){const [hour,minute]=value.slice(0,5).split(':').map(Number);return hour*60+minute;}

@Injectable()
export class Enrollments {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService,@Inject(Finance) private readonly finance:Finance){}
 private get db(){return this.database.connections.martialArts.db;}
 async agreementOptions(org:string,studentId:string|null){
  const [plansResult,slotsResult,studentResult,agreementsResult]=await Promise.all([
   this.db.execute(sql`SELECT p.id,p.name,p.revision,p.price_cents::text AS "priceCents",p.interval_months AS "intervalMonths",p.target_audience AS audience,
     COALESCE((SELECT json_agg(json_build_object('disciplineId',f.discipline_id,'name',d.name,'weeklyLessons',f.weekly_lessons) ORDER BY d.name)
       FROM platform.financial_plan_disciplines f JOIN platform.disciplines d ON d.organization_id=f.organization_id AND d.id=f.discipline_id
       WHERE f.organization_id=p.organization_id AND f.plan_id=p.id),'[]'::json) AS modalities
     FROM platform.financial_plans p WHERE p.organization_id=${org} AND p.active AND p.available_for_enrollment AND p.archived_at IS NULL
     ORDER BY p.name,p.id LIMIT 200`),
   this.db.execute(sql`SELECT c.id AS "classId",c.name AS "className",c.discipline_id AS "disciplineId",d.name AS discipline,
     c.min_age AS "minAge",c.max_age AS "maxAge",c.revision AS "classRevision",w.id AS "weeklySessionId",w.weekday,
     to_char(w.starts_at,'HH24:MI') AS "startsAt",to_char(w.ends_at,'HH24:MI') AS "endsAt"
     FROM platform.classes c JOIN platform.disciplines d ON d.organization_id=c.organization_id AND d.id=c.discipline_id
     JOIN platform.class_weekly_sessions w ON w.organization_id=c.organization_id AND w.class_id=c.id
     WHERE c.organization_id=${org} AND c.active ORDER BY d.name,c.name,w.weekday,w.starts_at,c.id LIMIT 1000`),
   studentId?this.db.execute(sql`SELECT id,discipline_id AS "disciplineId",status,revision,start_date AS "startDate",end_date AS "endDate"
     FROM platform.enrollments WHERE organization_id=${org} AND student_id=${studentId} ORDER BY start_date DESC,id LIMIT 50`):Promise.resolve({rows:[]}),
   studentId?this.db.execute(sql`SELECT sp.id,p.name AS "planName",sp.starts_on AS "startsOn",sp.ends_on AS "endsOn",sp.revision
     FROM platform.student_plans sp JOIN platform.financial_plans p ON p.organization_id=sp.organization_id AND p.id=sp.plan_id
     WHERE sp.organization_id=${org} AND sp.student_id=${studentId} AND sp.active ORDER BY sp.starts_on DESC,sp.id LIMIT 20`):Promise.resolve({rows:[]}),
  ]);
  const plans=plansResult.rows.filter(plan=>Array.isArray(plan.modalities)&&plan.modalities.length>0&&plan.modalities.every((item:{weeklyLessons:number|null})=>Number.isInteger(Number(item.weeklyLessons))&&Number(item.weeklyLessons)>0));
  return {plans,slots:slotsResult.rows,enrollments:studentResult.rows,agreements:agreementsResult.rows};
 }
 async createAgreement(org:string,actor:string,input:Agreement){return this.db.transaction(tx=>this.createAgreementInTransaction(tx,org,actor,input));}
 async createAgreementInTransaction(tx:MartialTransaction,org:string,actor:string,input:Agreement){
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.studentId}, 1012))`);
  const {rows:[clock]}=await tx.execute<{today:string;timezone:string}>(sql`
    SELECT (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date::text AS today,
      COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo') AS timezone
  `);
  if(input.startsOn<clock.today)throw new ConflictException('A vigência do contrato deve começar hoje ou em uma data futura.');
  const {rows:[student]}=await tx.execute<{id:string;dateOfBirth:string;age:number}>(sql`
    SELECT id,date_of_birth::text AS "dateOfBirth",
      extract(year FROM age(${input.startsOn}::date,date_of_birth))::int AS age
    FROM platform.students WHERE organization_id=${org} AND id=${input.studentId} FOR UPDATE
  `);
  if(!student)throw new NotFoundException('Aluno não encontrado.');
  const {rows:[plan]}=await tx.execute<{id:string;name:string;priceCents:string;intervalMonths:number;audience:string;revision:number}>(sql`
    SELECT id,name,price_cents::text AS "priceCents",interval_months AS "intervalMonths",target_audience AS audience,revision
    FROM platform.financial_plans WHERE organization_id=${org} AND id=${input.planId}
      AND active AND available_for_enrollment AND archived_at IS NULL FOR SHARE
  `);
  if(!plan)throw new ConflictException('O plano está inativo, arquivado ou indisponível para novas matrículas.');
  if(plan.revision!==input.planRevision)throw new ConflictException('O plano foi alterado. Atualize as opções antes de salvar.');
  if(plan.audience==='adult'&&Number(student.age)<18)throw new ConflictException('Este plano é destinado a adultos.');
  if(plan.audience==='children'&&Number(student.age)>=18)throw new ConflictException('Este plano é destinado a crianças e adolescentes.');
  const priceChanged=BigInt(String(input.agreedCents))!==BigInt(plan.priceCents);
  if(priceChanged&&!input.priceOverrideReason)throw new ConflictException('Informe o motivo do valor acordado diferente do preço configurado.');
  if(!priceChanged&&input.priceOverrideReason)throw new ConflictException('O motivo de preço especial só se aplica quando o valor difere do plano.');
  const {rows:planModalities}=await tx.execute<{disciplineId:string;name:string;weeklyLessons:number|null}>(sql`
    SELECT f.discipline_id AS "disciplineId",d.name,f.weekly_lessons AS "weeklyLessons"
    FROM platform.financial_plan_disciplines f JOIN platform.disciplines d
      ON d.organization_id=f.organization_id AND d.id=f.discipline_id
    WHERE f.organization_id=${org} AND f.plan_id=${input.planId} ORDER BY d.name,f.discipline_id FOR SHARE OF f,d
  `);
  if(!planModalities.length||planModalities.some(modality=>!Number.isInteger(Number(modality.weeklyLessons))||Number(modality.weeklyLessons)<1))
    throw new ConflictException('O plano não tem limite semanal configurado para todas as modalidades.');
  const requestedIds=input.modalities.map(modality=>modality.disciplineId).sort();
  const planIds=planModalities.map(modality=>String(modality.disciplineId)).sort();
  if(requestedIds.length!==planIds.length||requestedIds.some((id,index)=>id!==planIds[index]))
    throw new ConflictException('As modalidades enviadas não correspondem ao plano. Atualize as opções.');

  const slotsByDiscipline=new Map<string,{id:string;classId:string;className:string;disciplineId:string;classRevision:number;weekday:number;startsAt:string;endsAt:string;minAge:number|null;maxAge:number|null;capacity:number|null}[]>();
  const allSlotIds:string[]=[];
  for(const modality of input.modalities){
    const configured=planModalities.find(item=>String(item.disciplineId)===modality.disciplineId);
    if(!configured)throw new ConflictException('Modalidade não encontrada no plano.');
    if(modality.slots.length!==Number(configured.weeklyLessons))
      throw new ConflictException(`${configured.name}: selecione exatamente ${configured.weeklyLessons} horário(s) semanal(is).`);
    const ids=modality.slots.map(slot=>slot.weeklySessionId);allSlotIds.push(...ids);
    const {rows}=await tx.execute(sql`
      SELECT w.id,c.id AS "classId",c.name AS "className",c.discipline_id AS "disciplineId",c.revision AS "classRevision",
        w.weekday,to_char(w.starts_at,'HH24:MI') AS "startsAt",to_char(w.ends_at,'HH24:MI') AS "endsAt",
        c.min_age AS "minAge",c.max_age AS "maxAge",c.capacity
      FROM platform.class_weekly_sessions w JOIN platform.classes c
        ON c.organization_id=w.organization_id AND c.id=w.class_id
      WHERE w.organization_id=${org} AND w.id IN (${sql.join(ids.map(id=>sql`${id}`),sql`, `)})
        AND c.discipline_id=${modality.disciplineId} AND c.active
      FOR SHARE OF w,c
    `);
    if(rows.length!==ids.length)throw new ConflictException(`Um horário de ${configured.name} não existe mais ou não pertence a uma turma ativa desta modalidade.`);
    for(const row of rows){
      const sent=modality.slots.find(slot=>slot.weeklySessionId===String(row.id));
      if(!sent||sent.classRevision!==Number(row.classRevision))throw new ConflictException('A turma ou seu horário mudou. Atualize as opções antes de salvar.');
      if(row.minAge!==null&&Number(student.age)<Number(row.minAge))throw new ConflictException(`A turma ${row.className} tem idade mínima de ${row.minAge} anos.`);
      if(row.maxAge!==null&&Number(student.age)>Number(row.maxAge))throw new ConflictException(`A turma ${row.className} tem idade máxima de ${row.maxAge} anos.`);
      const selected=slotsByDiscipline.get(modality.disciplineId)??[];
      selected.push(row as typeof selected[number]);slotsByDiscipline.set(modality.disciplineId,selected);
    }
  }
  if(allSlotIds.length!==new Set(allSlotIds).size)throw new ConflictException('Um mesmo horário não pode ser selecionado mais de uma vez.');
  const selectedSlots=[...slotsByDiscipline.values()].flat();
  for(let left=0;left<selectedSlots.length;left++)for(let right=left+1;right<selectedSlots.length;right++){
    const a=selectedSlots[left],b=selectedSlots[right];
    if(a.weekday===b.weekday&&minutes(a.startsAt)<minutes(b.endsAt)&&minutes(b.startsAt)<minutes(a.endsAt))
      throw new ConflictException('Os horários selecionados têm conflito no mesmo dia.');
  }

  const {rows:overlappingPlans}=await tx.execute<{id:string;startsOn:string;endsOn:string|null;revision:number}>(sql`
    SELECT id,starts_on::text AS "startsOn",ends_on::text AS "endsOn",revision
    FROM platform.student_plans WHERE organization_id=${org} AND student_id=${input.studentId} AND active
      AND (ends_on IS NULL OR ends_on>=${input.startsOn}::date)
    ORDER BY starts_on,id FOR UPDATE
  `);
  let replacedPlan:{id:string;startsOn:string;endsOn:string|null;revision:number}|null=null;
  if(input.replacesStudentPlan){
    replacedPlan=overlappingPlans.find(item=>item.id===input.replacesStudentPlan?.id)??null;
    if(!replacedPlan||replacedPlan.revision!==input.replacesStudentPlan.revision)
      throw new ConflictException('O contrato que será substituído está ausente ou foi alterado. Atualize a tela.');
    if(replacedPlan.startsOn>=input.startsOn)throw new ConflictException('A nova vigência precisa começar depois do contrato vigente.');
    if(overlappingPlans.some(item=>item.id!==replacedPlan?.id))throw new ConflictException('Há mais de um contrato vigente. Revise o histórico financeiro antes de criar outro.');
    const {rows:[latestCharge]}=await tx.execute<{periodStart:string|null}>(sql`
      SELECT max(period_start)::text AS "periodStart" FROM platform.charges
      WHERE organization_id=${org} AND student_plan_id=${replacedPlan.id} AND kind='recurring'
    `);
    if(latestCharge?.periodStart&&latestCharge.periodStart>=input.startsOn)
      throw new ConflictException('A vigência precisa começar depois do último período de cobrança já gerado.');
    if(input.cycleChange){
      if(input.cycleChange.decision==="next"){
        const {rows:[period]}=await tx.execute(sql`SELECT
          (${input.startsOn}::date=(date_trunc('month',${clock.today}::date)+interval '1 month')::date AND interval_months=1) AS valid
          FROM platform.student_plans WHERE organization_id=${org} AND id=${replacedPlan.id}`);
        if(!period?.valid)throw new ConflictException("O próximo ciclo mensal começa no primeiro dia do mês seguinte. Revise a data e a periodicidade.");
      }else if(input.cycleChange.decision==="scheduled"){
        if(input.startsOn<=clock.today)throw new ConflictException("Selecione uma vigência futura.");
      }else if(input.startsOn!==clock.today)throw new ConflictException("Para uma mudança imediata, use a data de hoje.");
    }
    const endDate=previousDate(input.startsOn);
    await tx.execute(sql`UPDATE platform.student_plans SET ends_on=${endDate},revision=revision+1
      WHERE organization_id=${org} AND id=${replacedPlan.id} AND revision=${replacedPlan.revision}`);
    await tx.execute(sql`INSERT INTO platform.finance_events (organization_id,actor_id,resource_type,resource_id,event_type,details)
      VALUES (${org},${actor},'student_plan',${replacedPlan.id},'scheduled_change',${JSON.stringify({effectiveOn:input.startsOn,newPlanId:input.planId,cycle:input.cycleChange})}::jsonb)`);
  }else if(overlappingPlans.length){
    throw new ConflictException('O aluno já tem um contrato ativo. Selecione-o para programar a substituição com uma data efetiva.');
  }

  const oldEnrollments=replacedPlan?await tx.execute(sql`
    SELECT e.id,e.student_id AS "studentId",e.discipline_id AS "disciplineId",e.status,e.revision,e.end_date::text AS "endDate"
    FROM platform.student_plan_enrollments link JOIN platform.enrollments e
      ON e.organization_id=link.organization_id AND e.id=link.enrollment_id
    WHERE link.organization_id=${org} AND link.student_plan_id=${replacedPlan.id}
    ORDER BY e.discipline_id,e.id FOR UPDATE OF e
  `):{rows:[]};

  const {id:studentPlanId}=await this.finance.assignInTransaction(tx,org,actor,{
    studentId:input.studentId,planId:input.planId,agreedCents:input.agreedCents,
    startsOn:input.startsOn,endsOn:null,dueDay:input.dueDay,
  });
  for(const modality of planModalities){
    await tx.execute(sql`INSERT INTO platform.student_plan_modalities
      (organization_id,student_plan_id,discipline_id,discipline_name,weekly_lessons)
      VALUES (${org},${studentPlanId},${modality.disciplineId},${modality.name},${modality.weeklyLessons})`);
  }

  const selectedEnrollmentIds=new Set<string>();
  for(const modality of input.modalities){
    const details=planModalities.find(item=>String(item.disciplineId)===modality.disciplineId)!;
    let enrollmentId=modality.enrollmentId;
    if(enrollmentId){
      const {rows:[enrollment]}=await tx.execute<{id:string;status:string;revision:number;startDate:string;endDate:string|null}>(sql`
        SELECT id,status,revision,start_date::text AS "startDate",end_date::text AS "endDate"
        FROM platform.enrollments WHERE organization_id=${org} AND id=${enrollmentId} AND student_id=${input.studentId}
          AND discipline_id=${modality.disciplineId} FOR UPDATE
      `);
      if(!enrollment||enrollment.revision!==modality.enrollmentRevision||!['active','suspended'].includes(enrollment.status)||
        enrollment.startDate>input.startsOn||(enrollment.endDate!==null&&enrollment.endDate<input.startsOn))
        throw new ConflictException(`A matrícula de ${details.name} não está disponível na data do contrato. Atualize as opções.`);
    }else{
      const {rows:[existing]}=await tx.execute(sql`SELECT id FROM platform.enrollments
        WHERE organization_id=${org} AND student_id=${input.studentId} AND discipline_id=${modality.disciplineId}
          AND status IN ('active','suspended') AND start_date<=${input.startsOn}::date
          AND (end_date IS NULL OR end_date>=${input.startsOn}::date) FOR UPDATE`);
      if(existing)throw new ConflictException(`Já existe matrícula em ${details.name}. Selecione explicitamente a matrícula que este contrato deve vincular.`);
      const {rows:expiredEnrollments}=await tx.execute(sql`SELECT id,end_date::text AS "endDate",revision
        FROM platform.enrollments WHERE organization_id=${org} AND student_id=${input.studentId}
          AND discipline_id=${modality.disciplineId} AND status IN ('active','suspended')
          AND end_date<${input.startsOn}::date FOR UPDATE`);
      for(const expired of expiredEnrollments){
        const {rows:[effective]}=await tx.execute(sql`SELECT (((${expired.endDate}::date+1)::timestamp) AT TIME ZONE ${clock.timezone}) AS at`);
        await tx.execute(sql`UPDATE platform.enrollments SET status='ended',revision=revision+1,updated_at=now()
          WHERE organization_id=${org} AND id=${expired.id}`);
        await tx.execute(sql`INSERT INTO platform.enrollment_status_history (organization_id,enrollment_id,status,effective_at,actor_id)
          VALUES (${org},${expired.id},'ended',${effective.at},${actor})`);
        await tx.execute(sql`UPDATE platform.enrollment_classes SET ended_at=(${effective.at}::timestamptz-interval '1 millisecond')
          WHERE organization_id=${org} AND enrollment_id=${expired.id} AND ended_at IS NULL`);
        await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision)
          VALUES (${org},${actor},'enrollment',${expired.id},'ended',${Number(expired.revision)+1})`);
      }
      const {rows:[created]}=await tx.execute(sql`INSERT INTO platform.enrollments
        (organization_id,student_id,discipline_id,start_date,status)
        VALUES (${org},${input.studentId},${modality.disciplineId},${input.startsOn},'active') RETURNING id,revision`);
      enrollmentId=String(created.id);
      const {rows:[effective]}=await tx.execute(sql`SELECT (${input.startsOn}::date::timestamp AT TIME ZONE ${clock.timezone}) AS at`);
      await tx.execute(sql`INSERT INTO platform.enrollment_status_history (organization_id,enrollment_id,status,effective_at,actor_id)
        VALUES (${org},${enrollmentId},'active',${effective.at},${actor})`);
      await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision)
        VALUES (${org},${actor},'enrollment',${enrollmentId},'created_from_agreement',${created.revision})`);
    }
    selectedEnrollmentIds.add(enrollmentId!);
    await tx.execute(sql`INSERT INTO platform.student_plan_enrollments
      (organization_id,student_plan_id,enrollment_id,student_id,discipline_id)
      VALUES (${org},${studentPlanId},${enrollmentId},${input.studentId},${modality.disciplineId})`);
    const slots=slotsByDiscipline.get(modality.disciplineId)??[];
    const classIds=[...new Set(slots.map(slot=>String(slot.classId)))];
    for(const slot of slots){
      await tx.execute(sql`INSERT INTO platform.student_plan_class_slots
        (organization_id,student_plan_id,discipline_id,weekly_session_id,class_id,class_name_snapshot,weekday,starts_at,ends_at)
        VALUES (${org},${studentPlanId},${modality.disciplineId},${slot.id},${slot.classId},${slot.className},${slot.weekday},${slot.startsAt}::time,${slot.endsAt}::time)`);
    }
    await this.setContractClasses(tx,org,actor,enrollmentId!,modality.disciplineId,classIds,input.startsOn,clock.timezone);
  }

  for(const previous of oldEnrollments.rows){
    if(selectedEnrollmentIds.has(String(previous.id)))continue;
    const endDate=previousDate(input.startsOn);
    const {rows:[effective]}=await tx.execute(sql`SELECT (${input.startsOn}::date::timestamp AT TIME ZONE ${clock.timezone}) AS at`);
    await tx.execute(sql`UPDATE platform.enrollments SET end_date=${endDate},status=CASE WHEN ${input.startsOn}::date<=${clock.today}::date THEN 'ended' ELSE status END,revision=revision+1,updated_at=now()
      WHERE organization_id=${org} AND id=${previous.id}`);
    await tx.execute(sql`INSERT INTO platform.enrollment_status_history (organization_id,enrollment_id,status,effective_at,actor_id)
      VALUES (${org},${previous.id},'ended',${effective.at},${actor})`);
    await tx.execute(sql`UPDATE platform.enrollment_classes SET ended_at=((${input.startsOn}::date::timestamp AT TIME ZONE ${clock.timezone})-interval '1 millisecond')
      WHERE organization_id=${org} AND enrollment_id=${previous.id} AND ended_at IS NULL`);
    await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision)
      VALUES (${org},${actor},'enrollment',${previous.id},'ended_with_agreement_change',${Number(previous.revision)+1})`);
  }

  await tx.execute(sql`INSERT INTO platform.finance_events (organization_id,actor_id,resource_type,resource_id,event_type,details)
    VALUES (${org},${actor},'student_plan',${studentPlanId},'agreement_created',${JSON.stringify({
      planId:input.planId,planName:plan.name,agreedCents:String(input.agreedCents),priceOverrideReason:input.priceOverrideReason,
      startsOn:input.startsOn,cycle:input.cycleChange,replacesStudentPlanId:replacedPlan?.id??null,
    })}::jsonb)`);
  return {studentPlanId,enrollmentIds:[...selectedEnrollmentIds],startsOn:input.startsOn};
 }

 private async setContractClasses(tx:MartialTransaction,org:string,actor:string,enrollmentId:string,disciplineId:string,classIds:string[],startsOn:string,timezone:string){
  const {rows:links}=await tx.execute(sql`SELECT ec.id,ec.class_id AS "classId",
      (ec.started_at AT TIME ZONE ${timezone})::date::text AS "startsOn"
    FROM platform.enrollment_classes ec WHERE ec.organization_id=${org} AND ec.enrollment_id=${enrollmentId} AND ec.ended_at IS NULL FOR UPDATE`);
  const desired=new Set(classIds);
  for(const link of links){
    const classId=String(link.classId);
    if(desired.has(classId))continue;
    if(String(link.startsOn)>startsOn)throw new ConflictException('Há uma troca futura de turma programada. Ajuste-a antes de mudar o contrato.');
    await tx.execute(sql`UPDATE platform.enrollment_classes SET ended_at=((${startsOn}::date::timestamp AT TIME ZONE ${timezone})-interval '1 millisecond')
      WHERE organization_id=${org} AND id=${link.id}`);
  }
  for(const classId of classIds){
    if(links.some(link=>String(link.classId)===classId&&String(link.startsOn)<=startsOn))continue;
    const {rows:[klass]}=await tx.execute<{id:string;capacity:number|null;active:boolean;disciplineId:string}>(sql`SELECT id,capacity,active,discipline_id AS "disciplineId"
      FROM platform.classes WHERE organization_id=${org} AND id=${classId} AND discipline_id=${disciplineId} FOR UPDATE`);
    if(!klass||!klass.active)throw new ConflictException('A turma contratada está inativa ou não pertence à modalidade.');
    const {rows:[count]}=await tx.execute(sql`SELECT count(DISTINCT ec.enrollment_id)::int AS total
      FROM platform.enrollment_classes ec JOIN platform.enrollments e ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id
      WHERE ec.organization_id=${org} AND ec.class_id=${classId}
        AND (ec.started_at AT TIME ZONE ${timezone})::date<=${startsOn}::date
        AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE ${timezone})::date>=${startsOn}::date)
        AND e.start_date<=${startsOn}::date AND (e.end_date IS NULL OR e.end_date>=${startsOn}::date)
        AND COALESCE((SELECT h.status FROM platform.enrollment_status_history h WHERE h.organization_id=e.organization_id
          AND h.enrollment_id=e.id AND h.effective_at<(((${startsOn}::date+1)::timestamp) AT TIME ZONE ${timezone})
          ORDER BY h.effective_at DESC,h.id DESC LIMIT 1),e.status) IN ('active','suspended')`);
    if(klass.capacity !== null && Number(count.total)>=Number(klass.capacity))throw new ConflictException('A turma contratada atingiu sua capacidade na data escolhida.');
    const {rows:[started]}=await tx.execute(sql`SELECT (${startsOn}::date::timestamp AT TIME ZONE ${timezone}) AS at`);
    await tx.execute(sql`INSERT INTO platform.enrollment_classes (organization_id,enrollment_id,class_id,started_at)
      VALUES (${org},${enrollmentId},${classId},${started.at})`);
  }
  await tx.execute(sql`UPDATE platform.enrollments SET revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${enrollmentId}`);
  const {rows:[current]}=await tx.execute(sql`SELECT revision FROM platform.enrollments WHERE organization_id=${org} AND id=${enrollmentId}`);
  await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision)
    VALUES (${org},${actor},'enrollment',${enrollmentId},'contract_schedule_changed',${Number(current.revision)})`);
 }
 async list(org:string,page:number,studentId?:string,classId?:string){const {rows}=await this.db.execute(sql`SELECT e.id,e.student_id AS "studentId",s.full_name AS "studentName",e.discipline_id AS "disciplineId",d.name AS discipline,e.start_date AS "startDate",e.end_date AS "endDate",e.status,e.revision FROM platform.enrollments e JOIN platform.students s ON s.organization_id=e.organization_id AND s.id=e.student_id JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id WHERE e.organization_id=${org}
 AND (${studentId??null}::uuid IS NULL OR e.student_id=${studentId??null})
 AND (${classId??null}::uuid IS NULL OR EXISTS(SELECT 1 FROM platform.enrollment_classes ec
  WHERE ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.class_id=${classId??null} AND ec.ended_at IS NULL))
 ORDER BY e.created_at DESC,e.id LIMIT 21 OFFSET ${(page-1)*20}`);return {items:rows.slice(0,20),hasNext:rows.length>20,page};}
 async detail(org:string,id:string){
  const {rows:[row]}=await this.db.execute(sql`SELECT id,student_id AS "studentId",discipline_id AS "disciplineId",start_date AS "startDate",end_date AS "endDate",status,observations,revision FROM platform.enrollments WHERE organization_id=${org} AND id=${id}`);
  if(!row)throw new ConflictException('Matrícula não encontrada.');
  const [{rows:history},{rows:[agreement]}]=await Promise.all([
   this.db.execute(sql`SELECT ec.class_id AS "classId",c.name AS "className",ec.started_at AS "startedAt",ec.ended_at AS "endedAt" FROM platform.enrollment_classes ec JOIN platform.classes c ON c.organization_id=ec.organization_id AND c.id=ec.class_id WHERE ec.organization_id=${org} AND ec.enrollment_id=${id} ORDER BY ec.started_at,ec.id`),
   this.db.execute(sql`SELECT jsonb_build_object('studentPlanId',sp.id,'planName',p.name,'startsOn',sp.starts_on,'endsOn',sp.ends_on,
     'modalities',(SELECT COALESCE(jsonb_agg(jsonb_build_object('disciplineId',m.discipline_id,'name',m.discipline_name,'weeklyLessons',m.weekly_lessons,
       'slots',(SELECT COALESCE(jsonb_agg(jsonb_build_object('className',slot.class_name_snapshot,'weekday',slot.weekday,
         'startsAt',to_char(slot.starts_at,'HH24:MI'),'endsAt',to_char(slot.ends_at,'HH24:MI')) ORDER BY slot.weekday,slot.starts_at),'[]'::jsonb)
         FROM platform.student_plan_class_slots slot WHERE slot.organization_id=m.organization_id AND slot.student_plan_id=m.student_plan_id AND slot.discipline_id=m.discipline_id)) ORDER BY m.discipline_name),'[]'::jsonb)
       FROM platform.student_plan_modalities m WHERE m.organization_id=sp.organization_id AND m.student_plan_id=sp.id)) AS agreement
    FROM platform.student_plan_enrollments link JOIN platform.student_plans sp ON sp.organization_id=link.organization_id AND sp.id=link.student_plan_id
    JOIN platform.financial_plans p ON p.organization_id=sp.organization_id AND p.id=sp.plan_id
    WHERE link.organization_id=${org} AND link.enrollment_id=${id} AND sp.active
    ORDER BY sp.starts_on DESC,sp.id LIMIT 1`)
  ]);
  return {...row,history,agreement:agreement?.agreement??null};
 }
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
   const { rows: [klass] } = await tx.execute<{ discipline_id: string; capacity: number | null; active: boolean }>(sql`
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
    if (klass.capacity !== null && count.total >= klass.capacity) throw new ConflictException("A turma atingiu a capacidade.");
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
  if(id&&input.lifecycle){
    const change=input.lifecycle;
    const {rows:[before]}=await tx.execute(sql`SELECT status,revision,(now() AT TIME ZONE 'America/Sao_Paulo')::date::text AS today
      FROM platform.enrollments WHERE organization_id=${org} AND id=${id} AND revision=${input.revision} FOR UPDATE`);
    if(!before||before.status===input.status)throw new ConflictException("Confira a situação atual da matrícula.");
    const today=String(before.today);
    if(input.status==="suspended"&&(!change.expectedReturn||change.expectedReturn<=today))
      throw new ConflictException("Informe a previsão de retorno após hoje.");
    if(change.decision==="suspend"&&input.status!=="suspended"||change.decision==="end"&&(input.status!=="ended"||input.endDate!==today))
      throw new ConflictException("Revise a decisão financeira e a data de término.");
    if(!change.plan&&change.decision!=="keep")throw new ConflictException("Selecione o contrato vigente.");
    if(change.plan){
      const {rows:[plan]}=await tx.execute(sql`SELECT sp.id,sp.ends_on AS finish,
        (SELECT count(*) FROM platform.student_plan_enrollments other WHERE other.organization_id=sp.organization_id AND other.student_plan_id=sp.id) AS links
        FROM platform.student_plans sp JOIN platform.student_plan_enrollments link
        ON link.organization_id=sp.organization_id AND link.student_plan_id=sp.id
        WHERE sp.organization_id=${org} AND sp.id=${change.plan} AND link.enrollment_id=${id}
          AND sp.active AND sp.starts_on<=${today} AND (sp.ends_on IS NULL OR sp.ends_on>=${today}) FOR UPDATE OF sp`);
      if(!plan)throw new ConflictException("O contrato selecionado não está vigente hoje.");
      if(change.decision==="end"){
        if(Number(plan.links)!==1)throw new ConflictException("Substitua o acordo combinado preservando as demais modalidades.");
        await tx.execute(sql`UPDATE platform.student_plans SET ends_on=${today},revision=revision+1 WHERE organization_id=${org} AND id=${change.plan}`);
      }
    }
    const details={...change,enrollment:id,previous:before.status,status:input.status,effective:today,revision:input.revision+1};
    await tx.execute(sql`INSERT INTO platform.finance_events(organization_id,actor_id,resource_type,resource_id,event_type,details)
      VALUES(${org},${actor},'enrollment',${id},'lifecycle',${JSON.stringify(details)}::jsonb)`);
  }
  if(id){const {rows:[row]}=await tx.execute(sql`UPDATE platform.enrollments SET start_date=${input.startDate},end_date=${input.endDate},status=${input.status},observations=${input.observations},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND student_id=${input.studentId} AND discipline_id=${input.disciplineId} AND revision=${input.revision} RETURNING id`);if(!row)throw new ConflictException('Matrícula ausente ou alterada. Atualize e tente novamente.');saved=String(row.id);}
  else {if(input.revision!==0)throw new ConflictException('Revisão inválida.');const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.enrollments (organization_id,student_id,discipline_id,start_date,end_date,status,observations) VALUES (${org},${input.studentId},${input.disciplineId},${input.startDate},${input.endDate},${input.status},${input.observations}) RETURNING id`);saved=String(row.id);}
  await tx.execute(sql`INSERT INTO platform.enrollment_status_history (organization_id,enrollment_id,status,actor_id) VALUES (${org},${saved},${input.status},${actor})`);
  const {rows:current}=await tx.execute(sql`SELECT class_id AS id FROM platform.enrollment_classes WHERE organization_id=${org} AND enrollment_id=${saved} AND ended_at IS NULL`);
  const existing=new Set(current.map(row=>String(row.id)));
  for(const classId of input.classIds){
   const {rows:[klass]}=await tx.execute(sql`SELECT id,capacity,active FROM platform.classes WHERE organization_id=${org} AND id=${classId} AND discipline_id=${input.disciplineId} FOR UPDATE`);if(!klass||!klass.active)throw new ConflictException('Turma indisponível para esta modalidade.');
   if(!existing.has(classId)){
    const {rows:[count]}=await tx.execute(sql`SELECT count(*)::int AS total FROM platform.enrollment_classes ec JOIN platform.enrollments e ON e.organization_id=ec.organization_id AND e.id=ec.enrollment_id WHERE ec.organization_id=${org} AND ec.class_id=${classId} AND ec.ended_at IS NULL AND e.status IN ('active','suspended')`);
    if(klass.capacity !== null && Number(count.total)>=Number(klass.capacity))throw new ConflictException('A turma atingiu a capacidade.');
    await tx.execute(sql`INSERT INTO platform.enrollment_classes (organization_id,enrollment_id,class_id) VALUES (${org},${saved},${classId})`);
   }
  }
  for(const classId of existing)if(!input.classIds.includes(classId))await tx.execute(sql`UPDATE platform.enrollment_classes SET ended_at=now() WHERE organization_id=${org} AND enrollment_id=${saved} AND class_id=${classId} AND ended_at IS NULL`);
  await tx.execute(sql`INSERT INTO platform.student_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'enrollment',${saved},${id?'updated':'created'},${input.revision+1})`);
  return {id:saved,revision:input.revision+1};
 }
}
