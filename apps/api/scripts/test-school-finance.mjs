import assert from 'node:assert/strict';import {randomUUID} from 'node:crypto';import {DatabaseService} from '../src/core/database/database.service.ts';import {Students} from '../src/modules/martial-arts/students/service.ts';import {Finance} from '../src/modules/martial-arts/finance/service.ts';
import {sql} from '@platform/database';
import {planQuery} from '../src/modules/martial-arts/finance/contracts.ts';
if(process.env.NODE_ENV!=='test'||process.env.PLATFORM_DB_CLUSTER!=='test')throw Error('Somente bancos _test.');const db=new DatabaseService(),students=new Students(db),finance=new Finance(db),org=randomUUID(),other=randomUUID(),actor=randomUUID();
try{const id=randomUUID();
await db.connections.martialArts.db.execute(sql`INSERT INTO platform.disciplines(organization_id,id,slug,name) VALUES (${org},${id},'teste','Teste')`);
const s=await students.save(org,null,actor,{revision:0,fullName:'Aluno teste',preferredName:null,dateOfBirth:'2000-01-01',phone:null,email:null,enrollmentDate:null,emergencyContact:null,observations:null,status:'active'});const p=await finance.savePlan(org,null,actor,{revision:0,name:'Plano teste',description:'',priceCents:12000,intervalMonths:1,status:'active',availableForEnrollment:true,audience:'both',modalities:[{disciplineId:id,weeklyLessons:1}]});const a=await finance.assign(org,actor,{studentId:s.id,planId:p.id,agreedCents:10000,startsOn:'2026-01-01',endsOn:null,dueDay:10});assert.equal((await finance.assignments(org,1,s.id)).items.length,1);assert.equal((await finance.assignments(other,1,s.id)).items.length,0);const input={studentPlanId:a.id,periodStart:'2026-02-01',discountCents:1000,discountReason:'Teste'};const c=await finance.generate(org,actor,input),again=await finance.generate(org,actor,input);assert.equal(c.id,again.id);assert.equal(again.created,false);await assert.rejects(()=>finance.generate(other,actor,input));const pay={revision:1,amountCents:4000,date:'2026-02-10',method:'pix',reference:null,notes:null};const payment=await finance.pay(org,c.id,actor,pay);await assert.rejects(()=>finance.pay(org,c.id,actor,pay),/alterada/);await assert.rejects(()=>finance.pay(org,c.id,actor,{...pay,revision:2,amountCents:6000}),/saldo/);await finance.pay(org,c.id,actor,{...pay,revision:2,amountCents:5000});await finance.reverse(org,payment.id,actor,{revision:3,reason:'Correção de teste'});await assert.rejects(()=>finance.reverse(org,payment.id,actor,{revision:4,reason:'Teste'}),/estornado/);const report=await finance.report(org,'2026-02-01','2026-02-28','2026-03-01');assert.equal(report.receivedCents,'5000');assert.equal(report.outstanding,'4000');assert.equal(report.overdue,'4000');await assert.rejects(()=>finance.cancel(org,c.id,actor,{revision:4,reason:'Teste'}),/Estorne/);const charge=await finance.issue(org,actor,{studentId:s.id,kind:'other',description:'Teste',originalCents:1000,discountCents:0,discountReason:null,dueDate:'2026-02-10'});await finance.cancel(org,String(charge.id),actor,{revision:1,reason:'Teste'});assert.equal((await finance.chargeDetail(org,String(charge.id))).charge.cancellationReason,'Teste');const filters = { kind: 'recurring', period: '2026-02-01', dueDate: '2026-02-10', overdue: 'yes' };
const listed = await finance.charges(org, 1, s.id, 'Aluno', 'open', filters);
assert.equal(listed.items.length, 1);
assert.equal(listed.items[0].id, c.id);
assert.equal(listed.items[0].finalCents, '9000');
assert.equal(listed.items[0].paidCents, '5000');
assert.equal(listed.items[0].balanceCents, '4000');
assert.equal(listed.items[0].overdue, true);
assert.equal((await finance.charges(other, 1, s.id, '', 'all', filters)).items.length, 0);
assert.equal((await finance.charges(org, 1, s.id, '', 'cancelled')).items[0].balanceCents, '0');
const correction = { revision: 1, description: 'Descrição corrigida', originalCents: 8500, discountCents: 0,
  discountReason: null, dueDate: '2026-02-12', reason: 'Correção de teste' };
const editable = await finance.issue(org,actor,{studentId:s.id,kind:'exam',description:'Exame',originalCents:8000,
  discountCents:0,discountReason:null,dueDate:'2026-02-10'});
await assert.rejects(() => finance.correctCharge(other, editable.id, actor, correction), /ausente/);
await finance.correctCharge(org, editable.id, actor, correction);
assert.equal((await finance.chargeDetail(org,editable.id)).charge.originalCents,'8500');
await assert.rejects(() => finance.correctCharge(org,editable.id,actor,correction), /alterada/);
await assert.rejects(() => finance.correctCharge(org,c.id,actor,{...correction,revision:4}), /histórico/);
const may = await finance.generate(org,actor,{...input,periodStart:'2026-05-01'});
await finance.correctCharge(org,may.id,actor,{...correction,periodStart:'2026-06-01'});
assert.equal((await finance.chargeDetail(org,may.id)).charge.periodStart,'2026-06-01');
for (const periodStart of ['2026-05-01','2026-06-01']) {
  const repeated = await finance.generate(org,actor,{...input,periodStart});
  assert.equal(repeated.created,false);
  assert.equal(repeated.id,may.id);
}
const july = await finance.generate(org,actor,{...input,periodStart:'2026-07-01'});
await assert.rejects(() => finance.correctCharge(org,july.id,actor,{...correction,periodStart:'2026-05-01'}),/período escolhido/);
const update = {revision:1,name:'Plano revisado',description:'Novo preço',priceCents:15000,
  intervalMonths:3,status:'active',availableForEnrollment:true,audience:'both',modalities:[{disciplineId:id,weeklyLessons:1}]};
await finance.savePlan(org,p.id,actor,update);
assert.equal((await finance.assignments(org,1,s.id)).items[0].agreedCents,'10000');
assert.equal((await finance.chargeDetail(org,c.id)).charge.originalCents,'10000');
assert.equal((await finance.plans(org,planQuery.parse({}))).items[0].studentCount,1);
await assert.rejects(() => finance.changePlanLifecycle(org,p.id,actor,{revision:2,action:'delete'}),/histórico/);
await finance.changePlanLifecycle(org,p.id,actor,{revision:2,action:'archive'});
assert.ok((await finance.plans(org,planQuery.parse({}))).items[0].archivedAt);
await assert.rejects(() => finance.assign(org,actor,{studentId:s.id,planId:p.id,agreedCents:10000,
  startsOn:'2026-01-01',endsOn:null,dueDay:10}),/indisponível/);
const unused = await finance.savePlan(org,null,actor,{...update,revision:0});
await finance.changePlanLifecycle(org,unused.id,actor,{revision:1,action:'delete'});
assert.equal((await finance.plans(org,planQuery.parse({}))).items.length,1);
console.log('Financeiro: geração idempotente, pagamentos parciais, saldo, estorno e isolamento verificados em PostgreSQL de teste.');}finally{await db.onApplicationShutdown()}
