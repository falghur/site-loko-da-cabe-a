import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {DatabaseService} from '../src/core/database/database.service.ts';
import {Students} from '../src/modules/martial-arts/students/service.ts';
import {Finance} from '../src/modules/martial-arts/finance/service.ts';
import {FamilyDiscounts} from '../src/modules/martial-arts/finance/family-discounts.ts';

if(process.env.NODE_ENV!=='test'||process.env.PLATFORM_DB_CLUSTER!=='test')throw Error('Somente bancos _test.');
const db=new DatabaseService(),students=new Students(db),finance=new Finance(db),families=new FamilyDiscounts(db),org=randomUUID(),other=randomUUID(),actor=randomUUID();
async function student(name,organization=org){return students.save(organization,null,actor,{revision:0,fullName:name,preferredName:null,dateOfBirth:'2000-01-01',phone:null,email:null,enrollmentDate:null,emergencyContact:null,observations:null,status:'active'});}
async function planFor(s,price=10010){const plan=await finance.savePlan(org,null,actor,{revision:0,name:`Plano ${s.fullName}`,description:'',priceCents:price,intervalMonths:1,active:true,disciplineIds:[]});return finance.assign(org,actor,{studentId:s.id,planId:plan.id,agreedCents:price,startsOn:'2026-01-01',endsOn:null,dueDay:10});}
async function config(revision,{enabled=false,scope='all_members',percent=5,primaryStudentId=null,members,minimum=3}={}){return {revision,name:'Família de teste',discountEnabled:enabled,discountPercent:percent,discountScope:scope,primaryStudentId,minimumEligibleStudents:minimum,members};}
try{
 const a=await student('Pessoa A'),b=await student('Pessoa B'),c=await student('Pessoa C'),outsider=await student('Pessoa externa',other);
 const plans=await Promise.all([a,b,c].map(s=>planFor(s)));
 await assert.rejects(async()=>families.save(org,null,actor,await config(0,{members:[a.id,b.id,outsider.id]})));
 assert.equal((await families.list(org,1)).items.length,0,'failed foreign member transaction rolls back group creation');
 const created=await families.save(org,null,actor,await config(0,{members:[a.id,b.id,c.id]}));
 assert.equal(created.revision,1);
 const prior=await finance.generate(org,actor,{studentPlanId:plans[0].id,periodStart:'2026-02-01',discountCents:0,discountReason:null});
 assert.equal(String(prior.discountCents),'0','disabled default never discounts');
 const disabledRepeat=await finance.generate(org,actor,{studentPlanId:plans[0].id,periodStart:'2026-02-01',discountCents:0,discountReason:null});
 assert.equal(disabledRepeat.created,false,'recurring generation remains idempotent');
 const updated=await families.save(org,created.id,actor,await config(1,{enabled:true,scope:'all_members',percent:5,members:[a.id,b.id,c.id]}));
 const all=await Promise.all(plans.map(p=>finance.generate(org,actor,{studentPlanId:p.id,periodStart:'2026-03-01',discountCents:0,discountReason:null})));
 assert.deepEqual(all.map(x=>String(x.discountCents)),['501','501','501'],'5% of 10,010 cents rounds half up to 501 cents');
 assert.ok(all.every(x=>x.discountSource==='family'&&x.discountSnapshot?.eligibleStudents===3));
 assert.equal(String((await finance.chargeDetail(org,prior.id)).charge.discountCents),'0','previously issued charge remains unchanged after enabling rule');
 await families.save(org,created.id,actor,await config(updated.revision,{enabled:true,scope:'additional_members',percent:5,primaryStudentId:a.id,members:[a.id,b.id,c.id]}));
 const additional=await Promise.all(plans.map(p=>finance.generate(org,actor,{studentPlanId:p.id,periodStart:'2026-04-01',discountCents:0,discountReason:null})));
 assert.deepEqual(additional.map(x=>String(x.discountCents)),['0','501','501'],'primary pays full price; additional eligible members receive discount');
 const manual=await finance.generate(org,actor,{studentPlanId:plans[1].id,periodStart:'2026-05-01',discountCents:200,discountReason:'Exceção autorizada'});
 assert.equal(String(manual.discountCents),'200');assert.equal(manual.discountSource,'manual');assert.equal(manual.discountSnapshot,null,'manual individual discount takes precedence without stacking');
 const before=await families.list(org,1),group=before.items[0];
 assert.equal(group.members.length,3);
 const preview=await families.preview(org,created.id,'2026-06-01');
 assert.equal(preview.eligibleStudents,3);assert.equal(preview.plans.filter(x=>x.discountApplies).length,2);
 await students.save(org,c.id,actor,{revision:1,fullName:'Pessoa C',preferredName:null,dateOfBirth:'2000-01-01',phone:null,email:null,enrollmentDate:null,emergencyContact:null,observations:null,status:'inactive'});
 const afterEligibilityChange=await families.preview(org,created.id,'2026-07-01');
 assert.equal(afterEligibilityChange.eligibleStudents,2);assert.equal(afterEligibilityChange.minimumMet,false);
 const noLongerEligible=await finance.generate(org,actor,{studentPlanId:plans[1].id,periodStart:'2026-07-01',discountCents:0,discountReason:null});
 assert.equal(String(noLongerEligible.discountCents),'0','active eligibility threshold is recalculated on each future generation');
 await assert.rejects(async()=>families.save(org,created.id,actor,await config(1,{enabled:true,members:[a.id,b.id,c.id]})),/alterado/,'stale revision is rejected');
 const audit=await db.connections.martialArts.db.execute((await import('@platform/database')).sql`SELECT count(*)::int AS n FROM platform.finance_events WHERE organization_id=${org} AND resource_type='family_group' AND resource_id=${created.id}`);
 assert.ok(Number(audit.rows[0].n)>=2,'create and update actions are audited');
 assert.equal((await families.list(other,1)).items.length,0,'organization scope prevents group visibility across organizations');
 const avulsa=await finance.issue(org,actor,{studentId:a.id,kind:'other',description:'Desconto manual',originalCents:1000,discountCents:100,discountReason:'Exceção',dueDate:'2026-06-10'});
 assert.ok(avulsa.id,'existing manually discounted charge path remains available');
 console.log('Descontos familiares: isolamento, configuração desativada, elegibilidade, modo todos/adicionais, precedência, arredondamento, snapshots, idempotência e auditoria verificados em PostgreSQL _test.');
}finally{await db.onApplicationShutdown();}
