import type {batchInput,expenseInput,cashPeriod} from './contracts.js';
import {ConflictException,Inject,Injectable} from '@nestjs/common';import {sql} from '@platform/database';import type {z} from 'zod';import {DatabaseService} from '../../../core/database/database.service.js';import type {planInput,planLifecycleInput,assignmentInput,chargeInput,chargeCorrectionInput,generateInput,paymentInput,reversalInput,familyGroupInput,familyMembersInput} from './contracts.js';import {planQuery} from './contracts.js';
import type { MartialTransaction } from '../database-types.js';
type Plan=z.infer<typeof planInput>;type PlanQuery=z.infer<typeof planQuery>;type Assignment=z.infer<typeof assignmentInput>;type Charge=z.infer<typeof chargeInput>;type Generate=z.infer<typeof generateInput>;type Payment=z.infer<typeof paymentInput>;type Reversal=z.infer<typeof reversalInput>;type FamilyGroup=z.infer<typeof familyGroupInput>;type FamilyMembers=z.infer<typeof familyMembersInput>;
@Injectable() export class Finance {
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}private get db(){return this.database.connections.martialArts.db;}
 async savePlan(org:string,id:string|null,actor:string,v:Plan){return this.db.transaction(async tx=>{
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org}, 1014))`);
  const {rows:fixedModalities}=await tx.execute(sql`SELECT discipline_id AS id FROM platform.fixed_modalities WHERE organization_id=${org}`);
  const officialIds=new Set(fixedModalities.map(row=>String(row.id)));
  const {rows:existingLinks}=id?await tx.execute(sql`SELECT discipline_id AS id FROM platform.financial_plan_disciplines WHERE organization_id=${org} AND plan_id=${id}`):{rows:[]};
  const existingIds=new Set(existingLinks.map(row=>String(row.id)));
  const requestedIds=v.modalities.map(item=>item.disciplineId);
  const {rows:disciplines}=await tx.execute(sql`SELECT id FROM platform.disciplines WHERE organization_id=${org} AND id IN (${sql.join(requestedIds.map(x=>sql`${x}`),sql`, `)}) FOR SHARE`);
  if(disciplines.length!==requestedIds.length)throw new ConflictException('Uma ou mais modalidades não foram encontradas.');
  if(fixedModalities.length&&requestedIds.some(value=>!officialIds.has(value)&&!existingIds.has(value)))throw new ConflictException('Planos novos devem usar somente modalidades oficiais; vínculos históricos foram mantidos.');
  const selected=v.modalities.filter(item=>!fixedModalities.length||officialIds.has(item.disciplineId));
  const active=v.status==='active';
  const available=active&&v.availableForEnrollment;
  let saved:string;
  if(id){
   const {rows:[r]}=await tx.execute(sql`UPDATE platform.financial_plans SET name=${v.name},description=${v.description},price_cents=${v.priceCents},interval_months=${v.intervalMonths},active=${active},target_audience=${v.audience},available_for_enrollment=${available},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND archived_at IS NULL AND revision=${v.revision} RETURNING id`);
   if(!r)throw new ConflictException('Plano ausente ou alterado.');saved=String(r.id);
   if(fixedModalities.length)await tx.execute(sql`DELETE FROM platform.financial_plan_disciplines WHERE organization_id=${org} AND plan_id=${saved} AND discipline_id IN (${sql.join([...officialIds].map(value=>sql`${value}`),sql`, `)})`);
   else await tx.execute(sql`DELETE FROM platform.financial_plan_disciplines WHERE organization_id=${org} AND plan_id=${saved}`);
  }else{
   if(v.revision!==0)throw new ConflictException('Revisão inválida.');
   const {rows:[r]}=await tx.execute(sql`INSERT INTO platform.financial_plans (organization_id,name,description,price_cents,interval_months,active,target_audience,available_for_enrollment) VALUES (${org},${v.name},${v.description},${v.priceCents},${v.intervalMonths},${active},${v.audience},${available}) RETURNING id`);saved=String(r.id);
  }
  for(const item of selected)await tx.execute(sql`INSERT INTO platform.financial_plan_disciplines (organization_id,plan_id,discipline_id,weekly_lessons) VALUES (${org},${saved},${item.disciplineId},${item.weeklyLessons})`);
  await tx.execute(sql`INSERT INTO platform.finance_events (organization_id,actor_id,resource_type,resource_id,event_type) VALUES (${org},${actor},'plan',${saved},${id?'updated':'created'})`);return {id:saved,revision:v.revision+1};
 });}
 async assign(org:string,actor:string,v:Assignment){return this.db.transaction(tx=>this.assignInTransaction(tx,org,actor,v));}
 async assignInTransaction(tx:MartialTransaction,org:string,actor:string,v:Assignment){
  const {rows:[plan]}=await tx.execute(sql`SELECT interval_months AS interval,target_audience AS audience FROM platform.financial_plans
   WHERE organization_id=${org} AND id=${v.planId} AND active AND available_for_enrollment AND archived_at IS NULL FOR SHARE`);
  if(!plan)throw new ConflictException('Plano indisponível para novas matrículas.');
  const {rows:[student]}=await tx.execute(sql`SELECT id,CASE WHEN date_of_birth IS NULL THEN NULL
   ELSE extract(year FROM age(${v.startsOn}::date,date_of_birth))::int END AS age
   FROM platform.students WHERE organization_id=${org} AND id=${v.studentId} FOR UPDATE`);
  if(!student)throw new ConflictException('Aluno não encontrado.');
  if(plan.audience==='adult'&&(student.age===null||Number(student.age)<18))throw new ConflictException('Este plano é destinado a adultos.');
  if(plan.audience==='children'&&(student.age===null||Number(student.age)>=18))throw new ConflictException('Este plano é destinado a crianças e adolescentes.');
  const {rows:[overlap]}=await tx.execute(sql`SELECT id FROM platform.student_plans
   WHERE organization_id=${org} AND student_id=${v.studentId} AND active
    AND (ends_on IS NULL OR ends_on>=${v.startsOn}::date)
    AND (${v.endsOn}::date IS NULL OR starts_on<=${v.endsOn}::date)
   LIMIT 1 FOR UPDATE`);
  if(overlap)throw new ConflictException('O aluno já tem um contrato ou plano financeiro vigente neste período.');
  const {rows:[r]}=await tx.execute(sql`INSERT INTO platform.student_plans
   (organization_id,student_id,plan_id,agreed_cents,interval_months,starts_on,ends_on,due_day)
   VALUES (${org},${v.studentId},${v.planId},${v.agreedCents},${plan.interval},${v.startsOn},${v.endsOn},${v.dueDay}) RETURNING id`);
  await tx.execute(sql`INSERT INTO platform.finance_events (organization_id,actor_id,resource_type,resource_id,event_type)
   VALUES (${org},${actor},'student_plan',${r.id},'assigned')`);
  return r;
 }
 async issue(org:string,actor:string,v:Charge){return this.db.transaction(async tx=>{const {rows:[r]}=await tx.execute(sql`INSERT INTO platform.charges (organization_id,student_id,kind,description,original_cents,discount_cents,discount_reason,discount_source,due_date,created_by) VALUES (${org},${v.studentId},${v.kind},${v.description},${v.originalCents},${v.discountCents},${v.discountReason},${v.discountCents>0?'manual':'none'},${v.dueDate},${actor}) RETURNING id,revision`);await tx.execute(sql`INSERT INTO platform.finance_events (organization_id,actor_id,resource_type,resource_id,event_type) VALUES (${org},${actor},'charge',${r.id},'issued')`);return r;});}
 async generate(org:string,actor:string,v:Generate){
  return this.db.transaction(async tx=>{
   const {rows:[p]}=await tx.execute(sql`SELECT id,student_id AS student,agreed_cents AS price,interval_months AS interval,starts_on AS start,ends_on AS finish,due_day AS day FROM platform.student_plans WHERE organization_id=${org} AND id=${v.studentPlanId} AND active FOR UPDATE`);
   if(!p)throw new ConflictException('Plano do aluno indisponível.');
   const {rows:[previous]}=await tx.execute(sql`
    SELECT c.id,c.revision,c.discount_cents AS "discountCents",c.discount_source AS "discountSource",
      c.discount_snapshot AS "discountSnapshot"
    FROM platform.charge_period_history h
    JOIN platform.charges c ON c.organization_id=h.organization_id AND c.id=h.charge_id
    WHERE h.organization_id=${org} AND h.student_plan_id=${v.studentPlanId} AND h.period_start=${v.periodStart}
    UNION ALL
    SELECT id,revision,discount_cents,discount_source,discount_snapshot FROM platform.charges
    WHERE organization_id=${org} AND student_plan_id=${v.studentPlanId} AND period_start=${v.periodStart} AND kind='recurring'
    LIMIT 1
   `);
   if(previous) return {...previous,created:false};
   // A mudança imediata só admite ajuste pelo fluxo manual no ciclo corrente.
   const {rows:[cycle]}=await tx.execute(sql`SELECT 1 FROM platform.finance_events
     WHERE organization_id=${org} AND resource_type='student_plan' AND resource_id=${v.studentPlanId}
       AND event_type='agreement_created' AND details->'cycle'->>'decision' IN ('manual','no_extra')
       AND date_trunc('month',(details->>'startsOn')::date)::date=${v.periodStart}::date LIMIT 1`);
   if(cycle)throw new ConflictException("Mudança imediata de plano. Confira a decisão do ciclo antes de qualquer ajuste manual.");
   // Decisions apply to new periods beginning within the authorized interval.
   const {rows:[hold]}=await tx.execute(sql`SELECT f.id FROM platform.finance_events f
     WHERE f.organization_id=${org} AND f.event_type='lifecycle' AND f.details->>'plan'=${v.studentPlanId}
       AND f.details->>'decision'='suspend'
       AND ${v.periodStart}::date >= (f.details->>'effective')::date
       AND ${v.periodStart}::date < (f.details->>'expectedReturn')::date
       AND NOT EXISTS(SELECT 1 FROM platform.enrollment_status_history h
         WHERE h.organization_id=f.organization_id AND h.enrollment_id=f.resource_id AND h.status<>'suspended'
         AND h.effective_at>f.created_at AND (h.effective_at AT TIME ZONE 'America/Sao_Paulo')::date<=${v.periodStart}::date)
     LIMIT 1`);
   if(hold)throw new ConflictException("Emissão suspensa por decisão financeira registrada para este período.");
   const {rows:[contract]}=await tx.execute(sql`SELECT EXISTS(SELECT 1 FROM platform.student_plan_modalities
     WHERE organization_id=${org} AND student_plan_id=${v.studentPlanId}) AS configured`);
   const {rows:[valid]}=await tx.execute(sql`SELECT
     (CASE WHEN ${Boolean(contract.configured)} THEN ${v.periodStart}::date >= ${p.start}::date
       ELSE ${v.periodStart}::date >= date_trunc('month',${p.start}::date)::date END)
     AND (${p.finish}::date IS NULL OR ${v.periodStart}::date <= ${p.finish}::date)
     AND (((extract(year from age(${v.periodStart}::date,date_trunc('month',${p.start}::date)))::int*12)
       +extract(month from age(${v.periodStart}::date,date_trunc('month',${p.start}::date)))::int) % ${p.interval}::int)=0 AS valid`);
   if(!valid.valid||v.discountCents>Number(p.price))throw new ConflictException('Período ou desconto inválido.');
   if(contract.configured){
    const {rows:[overlap]}=await tx.execute(sql`SELECT other.id FROM platform.student_plans other
      WHERE other.organization_id=${org} AND other.student_id=${p.student} AND other.active AND other.id<>${v.studentPlanId}
        AND ${v.periodStart}::date>=other.starts_on AND (other.ends_on IS NULL OR ${v.periodStart}::date<=other.ends_on)
      LIMIT 1 FOR UPDATE`);
    if(overlap)throw new ConflictException('Já existe outro contrato vigente para este período de mensalidade.');
   }
   let discountCents=v.discountCents,discountReason=v.discountReason,discountSource='none',discountSnapshot=null as Record<string,unknown>|null;
   if(v.discountCents>0)discountSource='manual';
   else{
    const {rows:[group]}=await tx.execute(sql`SELECT g.id,g.name,g.discount_enabled AS enabled,g.discount_percent AS percent,g.discount_scope AS scope,g.primary_student_id AS primary,g.minimum_eligible_students AS minimum,g.revision FROM platform.family_group_members m JOIN platform.family_groups g ON g.organization_id=m.organization_id AND g.id=m.family_group_id WHERE m.organization_id=${org} AND m.student_id=${p.student} FOR UPDATE OF g`);
    if(group){
     await tx.execute(sql`SELECT s.id FROM platform.family_group_members m JOIN platform.students s ON s.organization_id=m.organization_id AND s.id=m.student_id WHERE m.organization_id=${org} AND m.family_group_id=${group.id} ORDER BY s.id FOR UPDATE OF s`);
     const {rows:[eligibility]}=await tx.execute(sql`SELECT count(DISTINCT s.id)::int AS count,bool_or(s.id=${p.student}) AS student_eligible,bool_or(s.id=g.primary_student_id) AS primary_eligible FROM platform.family_groups g JOIN platform.family_group_members m ON m.organization_id=g.organization_id AND m.family_group_id=g.id JOIN platform.students s ON s.organization_id=m.organization_id AND s.id=m.student_id JOIN platform.student_plans sp ON sp.organization_id=s.organization_id AND sp.student_id=s.id AND sp.active
       AND ((EXISTS(SELECT 1 FROM platform.student_plan_modalities cm WHERE cm.organization_id=sp.organization_id AND cm.student_plan_id=sp.id)
          AND ${v.periodStart}::date>=sp.starts_on AND (sp.ends_on IS NULL OR ${v.periodStart}::date<=sp.ends_on))
         OR (NOT EXISTS(SELECT 1 FROM platform.student_plan_modalities cm WHERE cm.organization_id=sp.organization_id AND cm.student_plan_id=sp.id)
          AND ${v.periodStart}::date>=date_trunc('month',sp.starts_on)::date AND (sp.ends_on IS NULL OR ${v.periodStart}::date<=sp.ends_on)))
       AND (((extract(year from age(${v.periodStart}::date,date_trunc('month',sp.starts_on)))::int*12)+extract(month from age(${v.periodStart}::date,date_trunc('month',sp.starts_on)))::int)%sp.interval_months)=0 WHERE g.organization_id=${org} AND g.id=${group.id} AND s.status='active'`);
     const eligible=Number(eligibility.count),primaryEligible=Boolean(eligibility.primary_eligible);
     const applies=Boolean(group.enabled)&&Number(group.percent)>0&&eligible>=Number(group.minimum)&&Boolean(eligibility.student_eligible)&&(group.scope==='all_members'||(String(p.student)!==String(group.primary)&&primaryEligible));
     if(applies){
      const base=BigInt(String(p.price));discountCents=Number((base*BigInt(Number(group.percent))+50n)/100n);discountSource='family';discountReason=null;
      discountSnapshot={familyGroupId:String(group.id),familyGroupName:String(group.name),groupRevision:Number(group.revision),discountPercent:Number(group.percent),discountScope:String(group.scope),minimumEligibleStudents:Number(group.minimum),eligibleStudents:eligible,primaryStudentId:group.primary?String(group.primary):null,periodStart:v.periodStart,baseCents:String(p.price),rounding:'half_up_cent'};
     }
    }
   }
   const {rows:[r]}=await tx.execute(sql`INSERT INTO platform.charges (organization_id,student_id,student_plan_id,kind,description,period_start,original_cents,discount_cents,discount_reason,discount_source,discount_snapshot,due_date,created_by) VALUES (${org},${p.student},${v.studentPlanId},'recurring','Mensalidade',${v.periodStart},${p.price},${discountCents},${discountReason},${discountSource},${discountSnapshot},${v.periodStart}::date+(${p.day}::int-1),${actor}) ON CONFLICT (organization_id,student_plan_id,period_start) WHERE kind='recurring' DO NOTHING RETURNING id,revision,discount_cents AS "discountCents",discount_source AS "discountSource",discount_snapshot AS "discountSnapshot"`);
   if(!r){const {rows:[existing]}=await tx.execute(sql`SELECT id,revision,discount_cents AS "discountCents",discount_source AS "discountSource",discount_snapshot AS "discountSnapshot" FROM platform.charges WHERE organization_id=${org} AND student_plan_id=${v.studentPlanId} AND period_start=${v.periodStart} AND kind='recurring'`);return {...existing,created:false};}
   await tx.execute(sql`INSERT INTO platform.finance_events (organization_id,actor_id,resource_type,resource_id,event_type) VALUES (${org},${actor},'charge',${r.id},'generated')`);return {...r,created:true};
  });
 }
 async pay(org:string,charge:string,actor:string,v:Payment){
   return this.db.transaction(tx=>this.receive(tx,org,charge,actor,v));
 }
 private async receive(tx:MartialTransaction,org:string,charge:string,actor:string,v:Payment,balance?:number){
   const {rows:[c]}=await tx.execute(sql`SELECT original_cents-discount_cents-COALESCE((SELECT sum(amount_cents) FROM platform.payments WHERE organization_id=${org} AND charge_id=${charge} AND reversed_at IS NULL),0) AS balance,revision,cancelled_at AS cancelled FROM platform.charges WHERE organization_id=${org} AND id=${charge} FOR UPDATE`);
   if(!c||c.cancelled||Number(c.revision)!==v.revision)throw new ConflictException('Cobrança ausente, cancelada ou alterada.');
   if(balance!==undefined&&BigInt(balance)!==BigInt(String(c.balance)))throw new ConflictException("Saldo alterado.");

   if(BigInt(v.amountCents)>BigInt(String(c.balance)))throw new ConflictException('Pagamento excede o saldo.');
   const {rows:[p]}=await tx.execute(sql`INSERT INTO platform.payments (organization_id,charge_id,amount_cents,payment_date,method,reference,notes,created_by) VALUES (${org},${charge},${v.amountCents},${v.date},${v.method},${v.reference},${v.notes},${actor}) RETURNING id`);
   await tx.execute(sql`UPDATE platform.charges SET revision=revision+1 WHERE organization_id=${org} AND id=${charge}`);
   await tx.execute(sql`INSERT INTO platform.finance_events (organization_id,actor_id,resource_type,resource_id,event_type) VALUES (${org},${actor},'payment',${p.id},'recorded')`);
   return {id:p.id,revision:v.revision+1};

 }
 async batch(org:string,actor:string,v:z.infer<typeof batchInput>){
   return this.db.transaction(async tx=>{
     const request=JSON.stringify(v);
     await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org+v.id},20))`);
     const {rows:[old]}=await tx.execute(sql`SELECT id,actor_id=${actor} AND request=${request}::jsonb AS matches,
        total_cents::text AS total,receipts FROM platform.payment_batches WHERE organization_id=${org} AND id=${v.id}`);
     if(old){
       if(!old.matches)throw new ConflictException("Lote já utilizado com outra revisão.");
       return {id:old.id,total:old.total,receipts:old.receipts};
     }
     const receipts=[];
     let total=0n;
     for(const entry of [...v.entries].sort((a,b)=>a.charge.localeCompare(b.charge))){
       if(v.payer){
         const {rows:[link]}=await tx.execute(sql`SELECT sg.guardian_id FROM platform.student_guardians sg
           JOIN platform.charges c ON c.organization_id=sg.organization_id AND c.student_id=sg.student_id
           WHERE c.organization_id=${org} AND c.id=${entry.charge} AND sg.guardian_id=${v.payer}
             AND sg.responsible_payer FOR SHARE OF sg`);
         if(!link)throw new ConflictException("Responsável financeiro não vinculado a todas as cobranças.");
       }
       const receipt=await this.receive(tx,org,entry.charge,actor,entry,entry.balance);
       total+=BigInt(entry.amountCents);
       receipts.push({charge:entry.charge,payment:receipt.id,amountCents:entry.amountCents,method:entry.method,date:entry.date});
     }
     await tx.execute(sql`INSERT INTO platform.payment_batches(organization_id,id,actor_id,request,receipts,total_cents)
       VALUES(${org},${v.id},${actor},${request}::jsonb,${JSON.stringify(receipts)}::jsonb,${total.toString()})`);
     return {id:v.id,total:total.toString(),receipts};
   });
 }
 async expense(org:string,actor:string,v:z.infer<typeof expenseInput>){
   const {rows:[result]}=await this.db.execute(sql`INSERT INTO platform.expense_versions
     (organization_id,id,actor_id,revision,description,category,amount_cents,paid_on,method,notes,reason)
     SELECT ${org},${v.id},${actor},${v.revision+1},${v.description},${v.category},${v.amountCents},${v.date},${v.method},${v.notes},${v.reason}
     WHERE ${v.date}::date <= (now() AT TIME ZONE 'America/Sao_Paulo')::date AND
       ${v.revision}=coalesce((SELECT max(revision) FROM platform.expense_versions WHERE organization_id=${org} AND id=${v.id}),0)
     ON CONFLICT DO NOTHING RETURNING id,revision`);
   if(!result)throw new ConflictException("Data futura ou revisão desatualizada.");
   return result;
 }
 async cash(org:string,period:z.infer<typeof cashPeriod>){
   const {from,to}=period;
   const {rows:[summary]}=await this.db.execute(sql`
     WITH clock AS (SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS today), versions AS (
       SELECT id,revision,category,description,amount_cents::text AS "amountCents",paid_on::text AS date,
         method,notes,reason,actor_id AS actor,recorded_at AS recorded,
         row_number() OVER(PARTITION BY id ORDER BY revision DESC) AS rank
       FROM platform.expense_versions WHERE organization_id=${org}
     ), paid AS (SELECT * FROM versions WHERE rank=1 AND date::date BETWEEN ${from} AND ${to}),
     receipts AS (
       SELECT p.payment_date,(p.reversed_at AT TIME ZONE 'America/Sao_Paulo')::date AS reversed_on,p.amount_cents,c.kind,p.payment_date BETWEEN ${from} AND ${to} AS entered,
         (p.reversed_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN ${from} AND ${to} AS reversed
       FROM platform.payments p JOIN platform.charges c ON c.organization_id=p.organization_id AND c.id=p.charge_id
       WHERE p.organization_id=${org}
     ), balances AS (
       SELECT c.*,c.original_cents-c.discount_cents-coalesce((SELECT sum(amount_cents) FROM platform.payments
       WHERE organization_id=${org} AND charge_id=c.id AND reversed_at IS NULL),0) AS remaining
       FROM platform.charges c WHERE c.organization_id=${org} AND c.cancelled_at IS NULL AND c.due_date BETWEEN ${from} AND ${to}
     ), active AS (SELECT * FROM platform.enrollments CROSS JOIN clock WHERE organization_id=${org} AND status='active'
        AND start_date<=clock.today AND (end_date IS NULL OR end_date>=clock.today))
     SELECT (SELECT count(DISTINCT student_id)::int FROM active) AS people,
       (SELECT count(*)::int FROM balances WHERE remaining>0 AND remaining<original_cents-discount_cents) AS partial,
       (SELECT coalesce(jsonb_agg(g ORDER BY g.name),'[]') FROM (
          SELECT d.name,count(DISTINCT a.student_id)::int AS total FROM active a
          JOIN platform.disciplines d ON d.organization_id=a.organization_id AND d.id=a.discipline_id GROUP BY d.id,d.name
        ) g) AS modalities,
       (SELECT coalesce(jsonb_agg(g ORDER BY g.name),'[]') FROM (
          SELECT p.name,count(*)::int AS total FROM platform.student_plans a
          JOIN platform.financial_plans p ON p.organization_id=a.organization_id AND p.id=a.plan_id
          WHERE a.organization_id=${org} AND a.active AND clock.today BETWEEN a.starts_on AND coalesce(a.ends_on,'infinity')
          GROUP BY p.id,p.name
        ) g) AS plans,
       (SELECT jsonb_build_object('requests',count(*),'converted',count(*) FILTER(WHERE status='converted' AND enrollment_id IS NOT NULL))
          FROM platform.experimental_inquiries WHERE organization_id=${org} AND (created_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN ${from} AND ${to}) AS trials,
       (SELECT coalesce(jsonb_agg(g ORDER BY g.month),'[]') FROM (
          SELECT to_char(start_date,'YYYY-MM') AS month,count(*)::int AS total FROM platform.enrollments
          WHERE organization_id=${org} AND start_date BETWEEN ${from} AND ${to} GROUP BY 1
        ) g) AS starts,
       (SELECT count(*)::int FROM active) AS enrollments,
       (SELECT count(*)::int FROM (SELECT student_id FROM platform.enrollments WHERE organization_id=${org}
          GROUP BY student_id HAVING min(start_date) BETWEEN ${from} AND ${to}) firsts) AS newcomers,
       (SELECT count(*)::int FROM platform.enrollments WHERE organization_id=${org} AND status='suspended') AS paused,
       (SELECT count(*)::int FROM platform.enrollments WHERE organization_id=${org} AND status='ended' AND end_date BETWEEN ${from} AND ${to}) AS ended,
       (SELECT coalesce(jsonb_agg(g ORDER BY g.month),'[]') FROM (
         SELECT to_char(day,'YYYY-MM') AS month,sum(issued)::text AS issued,sum(entered)::text AS incoming,
           sum(reversed)::text AS reversals,sum(expense)::text AS expenses FROM (
           SELECT due_date AS day,original_cents-discount_cents AS issued,0 AS entered,0 AS reversed,0 AS expense FROM balances WHERE kind='recurring'
           UNION ALL SELECT payment_date,0,amount_cents,0,0 FROM receipts WHERE entered
           UNION ALL SELECT reversed_on,0,0,amount_cents,0 FROM receipts WHERE reversed
           UNION ALL SELECT date::date,0,0,0,"amountCents"::bigint FROM paid
         ) movements GROUP BY to_char(day,'YYYY-MM')
       ) g) AS monthly,
       (SELECT coalesce(sum(agreed_cents),0)::text FROM platform.student_plans WHERE organization_id=${org}
         AND active AND interval_months=1 AND starts_on<=clock.today AND (ends_on IS NULL OR ends_on>=clock.today)) AS contracted,
       (SELECT coalesce(sum(original_cents-discount_cents),0)::text FROM balances WHERE kind='recurring') AS issued,
       (SELECT coalesce(sum(discount_cents),0)::text FROM balances) AS discounts,
       (SELECT coalesce(sum(remaining),0)::text FROM balances) AS pending,
       (SELECT coalesce(sum(remaining),0)::text FROM balances WHERE due_date<clock.today) AS overdue,
       (SELECT coalesce(sum(amount_cents),0)::text FROM receipts WHERE entered) AS incoming,
       (SELECT coalesce(sum(amount_cents),0)::text FROM receipts WHERE entered AND kind='store') AS store,
       (SELECT coalesce(sum(amount_cents),0)::text FROM receipts WHERE reversed) AS reversals,
       (SELECT coalesce(sum("amountCents"::bigint),0)::text FROM paid) AS expenses,
       (SELECT coalesce(jsonb_agg(v ORDER BY v.date DESC,v.id,v.revision DESC),'[]') FROM versions v JOIN paid p ON p.id=v.id) AS records,
       (SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'total',total_cents::text,'recorded',recorded_at,'count',jsonb_array_length(receipts)) ORDER BY recorded_at DESC),'[]')
        FROM platform.payment_batches WHERE organization_id=${org} AND (recorded_at AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN ${from} AND ${to}) AS batches
     FROM clock`);
   return summary;
 }

 async paymentKind(org:string,payment:string){const {rows:[row]}=await this.db.execute(sql`SELECT c.kind FROM platform.payments p JOIN platform.charges c ON c.organization_id=p.organization_id AND c.id=p.charge_id WHERE p.organization_id=${org} AND p.id=${payment}`);return row?.kind??null;}
 async reverse(org:string,payment:string,actor:string,v:Reversal){return this.db.transaction(async tx=>{const {rows:[p]}=await tx.execute(sql`SELECT charge_id AS charge FROM platform.payments WHERE organization_id=${org} AND id=${payment}`);if(!p)throw new ConflictException('Pagamento não encontrado.');const {rows:[c]}=await tx.execute(sql`SELECT revision FROM platform.charges WHERE organization_id=${org} AND id=${p.charge} FOR UPDATE`);if(Number(c?.revision)!==v.revision)throw new ConflictException('Cobrança alterada.');const {rows:[updated]}=await tx.execute(sql`UPDATE platform.payments SET reversed_at=now(),reversed_by=${actor},reversal_reason=${v.reason} WHERE organization_id=${org} AND id=${payment} AND reversed_at IS NULL RETURNING id`);if(!updated)throw new ConflictException('Pagamento já estornado.');await tx.execute(sql`UPDATE platform.charges SET revision=revision+1 WHERE organization_id=${org} AND id=${p.charge}`);await tx.execute(sql`INSERT INTO platform.finance_events (organization_id,actor_id,resource_type,resource_id,event_type) VALUES (${org},${actor},'payment',${payment},'reversed')`);return {revision:v.revision+1};});}
 async plans(org:string,query:PlanQuery){
  const {rows}=await this.db.execute(sql`
   SELECT p.id,p.name,p.description,p.price_cents AS "priceCents",p.interval_months AS "intervalMonths",
     p.active,p.revision,p.archived_at AS "archivedAt",p.target_audience AS audience,
     p.available_for_enrollment AS "availableForEnrollment",
     COALESCE((SELECT json_agg(json_build_object('disciplineId',d.discipline_id,'name',disc.name,'weeklyLessons',d.weekly_lessons) ORDER BY disc.name)
       FROM platform.financial_plan_disciplines d JOIN platform.disciplines disc ON disc.organization_id=d.organization_id AND disc.id=d.discipline_id
       WHERE d.organization_id=p.organization_id AND d.plan_id=p.id),'[]'::json) AS modalities,
     (SELECT count(DISTINCT sp.student_id)::int FROM platform.student_plans sp
       WHERE sp.organization_id=p.organization_id AND sp.plan_id=p.id) AS "studentCount"
   FROM platform.financial_plans p WHERE p.organization_id=${org}
     AND (${query.kind}='all' OR (${query.kind}='individual' AND (SELECT count(*) FROM platform.financial_plan_disciplines d WHERE d.organization_id=p.organization_id AND d.plan_id=p.id)=1)
       OR (${query.kind}='combined' AND (SELECT count(*) FROM platform.financial_plan_disciplines d WHERE d.organization_id=p.organization_id AND d.plan_id=p.id)>1))
     AND (${query.audience}='all' OR p.target_audience=${query.audience})
     AND (${query.status}='all' OR (${query.status}='archived' AND p.archived_at IS NOT NULL)
       OR (${query.status}='active' AND p.active AND p.archived_at IS NULL)
       OR (${query.status}='draft' AND NOT p.active AND p.archived_at IS NULL))
     AND (${query.availability}='all' OR (${query.availability}='available' AND p.available_for_enrollment)
       OR (${query.availability}='unavailable' AND NOT p.available_for_enrollment))
   ORDER BY p.archived_at NULLS FIRST,p.name,p.id LIMIT 21 OFFSET ${(query.page-1)*20}
  `);
  const items=rows.slice(0,20).map(row=>({...row,status:row.archivedAt?'archived':row.active?'active':'draft'}));
  return {items,hasNext:rows.length>20,page:query.page};
 }
 async changePlanLifecycle(org:string,id:string,actor:string,input:z.infer<typeof planLifecycleInput>){
  return this.db.transaction(async tx=>{
   const {rows:[plan]}=await tx.execute(sql`
    SELECT revision,archived_at AS "archivedAt" FROM platform.financial_plans
    WHERE organization_id=${org} AND id=${id} FOR UPDATE
   `);
   if(!plan || plan.revision!==input.revision) throw new ConflictException('Plano ausente ou alterado.');
   const {action}=input;
   if(action==='delete'){
    const {rows:[reference]}=await tx.execute(sql`
     SELECT 1 FROM platform.student_plans WHERE organization_id=${org} AND plan_id=${id} LIMIT 1
    `);
    if(reference) throw new ConflictException('Este plano já foi atribuído e deve permanecer no histórico.');
    await tx.execute(sql`DELETE FROM platform.financial_plan_disciplines WHERE organization_id=${org} AND plan_id=${id}`);
    await tx.execute(sql`DELETE FROM platform.financial_plans WHERE organization_id=${org} AND id=${id}`);
   } else {
    if(plan.archivedAt) throw new ConflictException('Este plano já foi arquivado.');
    await tx.execute(sql`
     UPDATE platform.financial_plans SET active=${action==='activate'},
       available_for_enrollment=CASE WHEN ${action==='activate'} THEN available_for_enrollment ELSE false END,
       archived_at=CASE WHEN ${action==='archive'} THEN now() ELSE NULL END,
       revision=revision+1,updated_at=now()
     WHERE organization_id=${org} AND id=${id}
    `);
   }
   await tx.execute(sql`
    INSERT INTO platform.finance_events (organization_id,actor_id,resource_type,resource_id,event_type)
    VALUES (${org},${actor},'plan',${id},${action})
   `);
   return {id,revision:input.revision+1};
  });
 }
 async assignments(org:string,page:number,studentId:string|null){const {rows}=await this.db.execute(sql`SELECT sp.id,sp.student_id AS "studentId",s.full_name AS "studentName",sp.plan_id AS "planId",p.name AS "planName",sp.agreed_cents AS "agreedCents",sp.interval_months AS "intervalMonths",sp.starts_on AS "startsOn",sp.ends_on AS "endsOn",sp.due_day AS "dueDay",sp.active,sp.revision,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('disciplineId',m.discipline_id,'name',m.discipline_name,'weeklyLessons',m.weekly_lessons,
    'slots',(SELECT COALESCE(jsonb_agg(jsonb_build_object('className',slot.class_name_snapshot,'weekday',slot.weekday,
      'startsAt',to_char(slot.starts_at,'HH24:MI'),'endsAt',to_char(slot.ends_at,'HH24:MI')) ORDER BY slot.weekday,slot.starts_at),'[]'::jsonb)
      FROM platform.student_plan_class_slots slot WHERE slot.organization_id=m.organization_id AND slot.student_plan_id=m.student_plan_id AND slot.discipline_id=m.discipline_id)) ORDER BY m.discipline_name)
    FROM platform.student_plan_modalities m WHERE m.organization_id=sp.organization_id AND m.student_plan_id=sp.id),'[]'::jsonb) AS modalities
  FROM platform.student_plans sp JOIN platform.students s ON s.organization_id=sp.organization_id AND s.id=sp.student_id JOIN platform.financial_plans p ON p.organization_id=sp.organization_id AND p.id=sp.plan_id
  WHERE sp.organization_id=${org} AND (${studentId}::uuid IS NULL OR sp.student_id=${studentId}::uuid) ORDER BY s.full_name,sp.id LIMIT 21 OFFSET ${(page-1)*20}`);return {items:rows.slice(0,20),hasNext:rows.length>20,page};}
 async charges(
   org: string, page: number, studentId: string | null, search = '',
   status: 'all' | 'open' | 'partial' | 'paid' | 'cancelled' = 'all',
   filters: { plan?:string;modality?:string;payers?:"yes";kind?: string; period?: string; dueDate?: string; overdue?: 'yes' | 'no' } = {},
 ) {
   const term = '%' + search.replace(/[\\%_]/g, '\\$&') + '%';
   const { rows } = await this.db.execute(sql`
     SELECT c.id, c.student_id AS "studentId", s.full_name AS "studentName",
       payers.list AS payers,
       (SELECT guardian.name FROM platform.store_sales sale
        JOIN platform.guardians guardian ON guardian.organization_id=sale.organization_id AND guardian.id=sale.guardian_id
        WHERE sale.organization_id=c.organization_id AND sale.charge_id=c.id
        ORDER BY sale.id LIMIT 1) AS "payerName",
       c.kind, c.description, c.period_start AS "periodStart", c.created_at AS "createdAt",
       c.original_cents AS "originalCents", c.discount_cents AS "discountCents",
       (c.original_cents-c.discount_cents)::text AS "finalCents",
       c.due_date AS "dueDate", c.cancelled_at AS "cancelledAt", c.revision,
       amounts.paid::text AS "paidCents",
       CASE WHEN c.cancelled_at IS NOT NULL THEN '0' ELSE balance.remaining::text END AS "balanceCents",
       flags.overdue
     FROM platform.charges c
     JOIN platform.students s ON s.organization_id=c.organization_id AND s.id=c.student_id
     CROSS JOIN LATERAL (
       SELECT coalesce(sum(p.amount_cents),0) AS paid FROM platform.payments p
       WHERE p.organization_id=c.organization_id AND p.charge_id=c.id AND p.reversed_at IS NULL
     ) amounts
     CROSS JOIN LATERAL (
       SELECT coalesce(jsonb_agg(jsonb_build_object('id',g.id,'name',g.name) ORDER BY g.name),'[]') AS list,
        bool_or(g.name ILIKE ${term}) AS matches
       FROM platform.student_guardians sg JOIN platform.guardians g ON g.organization_id=sg.organization_id AND g.id=sg.guardian_id
       WHERE ${filters.payers==="yes"} AND sg.organization_id=c.organization_id AND sg.student_id=c.student_id AND sg.responsible_payer
     ) payers
     CROSS JOIN LATERAL (SELECT c.original_cents-c.discount_cents-amounts.paid AS remaining) balance
     CROSS JOIN LATERAL (
       SELECT c.cancelled_at IS NULL AND balance.remaining>0
         AND c.due_date < (now() AT TIME ZONE 'America/Sao_Paulo')::date AS overdue
     ) flags
     WHERE c.organization_id=${org}
       AND (${studentId}::uuid IS NULL OR c.student_id=${studentId}::uuid)
       AND (${!filters.plan&&!filters.modality} OR EXISTS (
         SELECT 1 FROM platform.student_plans sp JOIN platform.financial_plans fp
           ON fp.organization_id=sp.organization_id AND fp.id=sp.plan_id
         WHERE sp.organization_id=c.organization_id AND sp.id=c.student_plan_id
           AND strpos(lower(fp.name),lower(${filters.plan??''}))>0
           AND (${!filters.modality} OR EXISTS (SELECT 1 FROM platform.student_plan_modalities sm
             WHERE sm.organization_id=sp.organization_id AND sm.student_plan_id=sp.id
             AND strpos(lower(sm.discipline_name),lower(${filters.modality??''}))>0))
       ))
       AND (${!search} OR s.full_name ILIKE ${term} OR c.description ILIKE ${term} OR payers.matches)
       AND (${filters.kind ?? null}::text IS NULL OR c.kind=${filters.kind ?? null})
       AND (${filters.period ?? null}::date IS NULL OR c.period_start=${filters.period ?? null}::date)
       AND (${filters.dueDate ?? null}::date IS NULL OR c.due_date=${filters.dueDate ?? null}::date)
       AND (${filters.overdue ?? null}::text IS NULL OR flags.overdue=(${filters.overdue ?? null}::text='yes'))
       AND (${status}='all'
         OR (${status}='cancelled' AND c.cancelled_at IS NOT NULL)
         OR (${status}='partial' AND c.cancelled_at IS NULL AND balance.remaining>0 AND amounts.paid>0)
         OR (${status}='paid' AND c.cancelled_at IS NULL AND balance.remaining=0)
         OR (${status}='open' AND c.cancelled_at IS NULL AND balance.remaining>0))
     ORDER BY c.due_date DESC,c.id LIMIT 21 OFFSET ${(page-1)*20}
   `);
   return { items: rows.slice(0,20), hasNext: rows.length>20, page };
 }
 async chargeDetail(org:string,id:string){const {rows:[charge]}=await this.db.execute(sql`SELECT id,student_id AS "studentId",student_plan_id AS "studentPlanId",kind,description,period_start AS "periodStart",original_cents AS "originalCents",discount_cents AS "discountCents",discount_reason AS "discountReason",discount_source AS "discountSource",discount_snapshot AS "discountSnapshot",due_date AS "dueDate",cancelled_at AS "cancelledAt",cancellation_reason AS "cancellationReason",revision FROM platform.charges WHERE organization_id=${org} AND id=${id}`);if(!charge)throw new ConflictException('Cobrança não encontrada.');const {rows:payments}=await this.db.execute(sql`SELECT id,amount_cents AS "amountCents",payment_date AS date,method,reference,notes,reversed_at AS "reversedAt",reversal_reason AS "reversalReason" FROM platform.payments WHERE organization_id=${org} AND charge_id=${id} ORDER BY created_at,id LIMIT 200`);return {charge,payments};}
 async correctCharge(org:string,id:string,actor:string,input:z.infer<typeof chargeCorrectionInput>){
  return this.db.transaction(async tx=>{
   // Generation locks the same assignment before inspecting historical billing periods.
   const {rows:[assignment]}=input.periodStart ? await tx.execute(sql`
    SELECT p.id FROM platform.student_plans p
    JOIN platform.charges c ON c.organization_id=p.organization_id AND c.student_plan_id=p.id
    WHERE c.organization_id=${org} AND c.id=${id} FOR UPDATE OF p
   `) : {rows:[]};
   const {rows:[before]}=await tx.execute(sql`
    SELECT kind, description, original_cents AS "originalCents", discount_cents AS "discountCents",
      discount_reason AS "discountReason", discount_source AS "discountSource", due_date AS "dueDate",
      cancelled_at AS "cancelledAt", period_start::text AS "periodStart", revision
    FROM platform.charges WHERE organization_id=${org} AND id=${id} FOR UPDATE
   `);
   if(!before || before.cancelledAt || before.revision!==input.revision)
    throw new ConflictException('Cobrança ausente, cancelada ou alterada.');
   if(before.kind==='store') throw new ConflictException('Corrija a compra pelo fluxo de vendas da loja.');
   const {rows:[payment]}=await tx.execute(sql`
    SELECT 1 FROM platform.payments WHERE organization_id=${org} AND charge_id=${id} LIMIT 1
   `);
   if(payment) throw new ConflictException('A cobrança tem histórico de pagamentos e não pode ser reescrita.');
   const family=before.discountSource==='family';
   if(!family && input.discountCents>0 && !input.discountReason)
    throw new ConflictException('Informe o motivo do desconto.');
   if(family && (String(input.originalCents)!==String(before.originalCents) ||
     String(input.discountCents)!==String(before.discountCents)))
    throw new ConflictException('Preserve os valores registrados no desconto familiar.');
   const period=input.periodStart ?? before.periodStart;
   if(period!==before.periodStart){
    if(!assignment || before.kind!=='recurring' || family)
     throw new ConflictException('O período desta cobrança não pode ser alterado.');
    const {rows:[valid]}=await tx.execute(sql`
     SELECT 1 FROM platform.student_plans p WHERE p.organization_id=${org} AND p.id=${assignment.id}
       AND ${period}::date>=date_trunc('month',p.starts_on)::date
       AND (p.ends_on IS NULL OR ${period}::date<=p.ends_on)
       AND ((extract(year FROM age(${period}::date,date_trunc('month',p.starts_on)))::int*12
         +extract(month FROM age(${period}::date,date_trunc('month',p.starts_on)))::int)%p.interval_months)=0
    `);
    if(!valid) throw new ConflictException('Período fora da vigência ou do intervalo do plano atribuído.');
    const {rows:[conflict]}=await tx.execute(sql`
     SELECT id FROM platform.charges WHERE organization_id=${org} AND student_plan_id=${assignment.id}
       AND period_start=${period} AND id<>${id}
     UNION ALL
     SELECT charge_id FROM platform.charge_period_history WHERE organization_id=${org} AND student_plan_id=${assignment.id}
       AND period_start=${period} AND charge_id<>${id}
     LIMIT 1
    `);
    if(conflict) throw new ConflictException('Já existe uma cobrança vinculada ao período escolhido.');
    await tx.execute(sql`
     INSERT INTO platform.charge_period_history (organization_id,student_plan_id,period_start,charge_id)
     VALUES (${org},${assignment.id},${before.periodStart},${id}) ON CONFLICT DO NOTHING
    `);
   }
   await tx.execute(sql`
    UPDATE platform.charges SET description=${input.description}, due_date=${input.dueDate}, period_start=${period}::date,
      original_cents=${input.originalCents}, discount_cents=${input.discountCents},
      discount_reason=${family ? before.discountReason : input.discountReason},
      discount_source=${family ? 'family' : input.discountCents ? 'manual' : 'none'},
      revision=revision+1
    WHERE organization_id=${org} AND id=${id}
   `);
   const details=JSON.stringify({ before, correction:input });
   await tx.execute(sql`
    INSERT INTO platform.finance_events (organization_id,actor_id,resource_type,resource_id,event_type,details)
    VALUES (${org},${actor},'charge',${id},'corrected',${details}::jsonb)
   `);
   return {revision:input.revision+1};
  });
 }
 async cancel(org:string,id:string,actor:string,v:Reversal){return this.db.transaction(async tx=>{const {rows:[charge]}=await tx.execute(sql`SELECT revision,cancelled_at,kind FROM platform.charges WHERE organization_id=${org} AND id=${id} FOR UPDATE`);if(!charge||charge.cancelled_at||Number(charge.revision)!==v.revision)throw new ConflictException('Cobrança ausente, cancelada ou alterada.');if(charge.kind==='store')throw new ConflictException('Cancele a compra pelo fluxo de vendas da loja.');const {rows:[paid]}=await tx.execute(sql`SELECT 1 FROM platform.payments WHERE organization_id=${org} AND charge_id=${id} AND reversed_at IS NULL LIMIT 1`);if(paid)throw new ConflictException('Estorne os pagamentos antes de cancelar a cobrança.');await tx.execute(sql`UPDATE platform.charges SET cancelled_at=now(),cancellation_reason=${v.reason},revision=revision+1 WHERE organization_id=${org} AND id=${id}`);await tx.execute(sql`INSERT INTO platform.finance_events (organization_id,actor_id,resource_type,resource_id,event_type) VALUES (${org},${actor},'charge',${id},'cancelled')`);return {revision:v.revision+1};});}
 async report(org:string,from:string,to:string,asOf:string,kind?:string){
  const {rows:[totals]}=await this.db.execute(sql`WITH paid AS (SELECT charge_id,sum(amount_cents) FILTER (WHERE reversed_at IS NULL) AS amount FROM platform.payments WHERE organization_id=${org} GROUP BY charge_id),balances AS (SELECT c.original_cents-c.discount_cents-COALESCE(p.amount,0) AS balance,c.due_date,c.cancelled_at,c.created_at FROM platform.charges c LEFT JOIN paid p ON p.charge_id=c.id WHERE c.organization_id=${org} AND (${kind??null}::text IS NULL OR c.kind=${kind??null})) SELECT COALESCE(sum(balance) FILTER (WHERE cancelled_at IS NULL),0)::text AS outstanding,COALESCE(sum(balance) FILTER (WHERE cancelled_at IS NULL AND due_date<${asOf}::date),0)::text AS overdue,COALESCE(sum(balance) FILTER (WHERE cancelled_at IS NULL AND due_date>=${asOf}::date),0)::text AS "expectedReceivables",count(*) FILTER (WHERE cancelled_at IS NOT NULL)::int AS "cancelledCharges" FROM balances`);
  const {rows:[received]}=await this.db.execute(sql`
    WITH filtered AS (
      SELECT p.payment_date,c.kind,p.amount_cents
      FROM platform.payments p
      JOIN platform.charges c ON c.organization_id=p.organization_id AND c.id=p.charge_id
      WHERE p.organization_id=${org} AND p.reversed_at IS NULL AND p.payment_date BETWEEN ${from}::date AND ${to}::date
        AND (${kind??null}::text IS NULL OR c.kind=${kind??null})
    ), monthly AS (
      SELECT to_char(payment_date,'YYYY-MM') AS month,sum(amount_cents)::text AS "receivedCents"
      FROM filtered GROUP BY 1
    ), daily AS (
      SELECT payment_date AS date,sum(amount_cents)::text AS "receivedCents",count(*) AS payments
      FROM filtered GROUP BY payment_date
    ), categories AS (
      SELECT kind,sum(amount_cents)::text AS "receivedCents" FROM filtered GROUP BY kind
    )
    SELECT coalesce(sum(amount_cents),0)::text AS "receivedCents",
      coalesce(sum(amount_cents) FILTER (WHERE kind='recurring'),0)::text AS "receivedTuitionCents",
      coalesce(sum(amount_cents) FILTER (WHERE kind='store'),0)::text AS "receivedStoreCents",
      coalesce((SELECT jsonb_agg(monthly ORDER BY month) FROM monthly),'[]') AS trend,
      coalesce((SELECT jsonb_agg(daily ORDER BY date) FROM daily),'[]') AS daily,
      coalesce((SELECT jsonb_agg(categories ORDER BY kind) FROM categories),'[]') AS categories
    FROM filtered
  `);
  return {...received,...totals};
 }

}
