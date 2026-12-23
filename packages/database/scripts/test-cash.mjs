import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

export async function checkCash({withSchool,minorId,minorStudentPlanId,disciplineId,adminCall,adminPage,org,otherOrg,guardianId,secondGuardianId,minorChargeId,siblingChargeId,schoolToday,kravClassId,adminOrigin}){
 const root='/admin/martial-arts/'+org;
 const request=(path,body)=>adminCall(adminPage,root+path,body?'POST':'GET',body);
 const dates='?from='+schoolToday+'&to='+schoolToday;
 const options=await request("/classes/"+kravClassId+"/schedule-options");
 const slot=options.json.sessions[0];
 const day=new Date(schoolToday);
 day.setUTCDate(day.getUTCDate()+14+slot.weekday-day.getUTCDay());
 const date=day.toISOString().slice(0,10);
 const target={date,source:slot.id,startsAt:slot.startsAt,endsAt:slot.endsAt};
 const closure={confirmed:true,kind:"Feriado",classId:kravClassId,occurrences:[target]};
 assert.equal((await request("/sessions/closure",{...closure,occurrences:[target,target]})).status,409);
 assert.equal((await request("/sessions/closure",closure)).status,201);
 const sessions=await request("/sessions?from="+date+"&to="+date);
 assert(sessions.json.items.some(s=>s.classId===kravClassId&&s.status==="cancelled"&&s.disciplineName));
 const map=await request('/classes/'+kravClassId+'/attendance/history'+dates);
 assert.equal(map.status,200);
 assert(map.json.items.every(row=>Array.isArray(row.missed)));
 const summary=async()=>{
   const res=await request('/cash-summary'+dates);
   assert.equal(res.status,200);
   return res.json;
 };
 const before=await summary();
 assert.equal(before.people,2);
 assert.equal(before.modalities.reduce((n,m)=>n+m.total,0),4);
 assert.equal((await request('/charges?plan='+randomUUID()+'&modality='+randomUUID())).json.items.length,0);
 assert.equal(before.enrollments,4);
 const expense={id:randomUUID(),revision:0,description:'Teste isolado',category:'Teste',date:schoolToday,amountCents:1250,method:'cash',notes:null,reason:null};
 assert.equal((await request('/expenses',expense)).status,201);
 assert.equal((await request('/expenses',expense)).status,409);
 assert.equal((await request('/expenses',{...expense,revision:1,reason:'Correção',amountCents:1400})).status,201);
 const entry={balance:5000,amountCents:1000,revision:1,date:schoolToday,method:'cash',reference:null,notes:null,charge:minorChargeId};
 const batch={id:randomUUID(),confirmed:true,payer:guardianId,entries:[entry,{...entry,charge:siblingChargeId,balance:20000}]};
 const post=data=>request('/payment-batches',data);
 assert.equal((await adminCall(adminPage,root.replace(org,otherOrg)+'/payment-batches','POST',batch)).status,403);
 assert.equal((await post({...batch,payer:secondGuardianId})).status,409);
 assert.equal((await post({...batch,entries:[entry,{...entry,charge:siblingChargeId,amountCents:21000,balance:20000}]})).status,409);
 assert.equal((await summary()).incoming,before.incoming);
 const pair=await Promise.all([post(batch),post(batch)]);
 assert.deepEqual(pair.map(r=>r.status),[201,201]);
 assert.deepEqual(pair[0].json,pair[1].json);
 assert.equal((await post({...batch,id:randomUUID()})).status,409);
 assert.equal((await post({...batch,entries:[entry]})).status,409);
 const after=await summary();
 assert.equal(Number(after.incoming)-Number(before.incoming),2000);
 assert.equal(Number(after.pending)-Number(before.pending),-2000);
 assert.equal(Number(after.expenses)-Number(before.expenses),1400);
 assert.equal(after.records.length,2);
 // Uma cobrança já tinha um recebimento parcial anterior ao lote.
 assert.equal(after.partial-before.partial,1);
 const partialIds=(await request('/charges?status=partial')).json.items.map(c=>c.id);
 assert(partialIds.includes(minorChargeId)&&partialIds.includes(siblingChargeId));
 assert.equal(after.batches.length,1);
 const enrollment=await withSchool(async db=>{
   assert((await db.query("select current_database() name")).rows[0].name.endsWith("_test"));
   const {rows:[row]}=await db.query(`INSERT INTO platform.student_plan_enrollments(organization_id,student_plan_id,enrollment_id,student_id,discipline_id)
     SELECT organization_id,$2,id,student_id,discipline_id FROM platform.enrollments WHERE organization_id=$1 AND student_id=$3 AND discipline_id=$4 RETURNING enrollment_id`,
     [org,minorStudentPlanId,minorId,disciplineId]);
   return row.enrollment_id;
 });
 const month=n=>{const date=new Date(schoolToday.slice(0,7)+"-01");date.setUTCMonth(date.getUTCMonth()+n);return date.toISOString().slice(0,10)};
 const issue=n=>request('/charges/generate',{studentPlanId:minorStudentPlanId,periodStart:month(n),discountCents:0,discountReason:null});
 const transition=async(status,decision)=>{
   const path='/enrollments/'+enrollment;
   const {json:record}=await request(path);
   const body={studentId:minorId,disciplineId,startDate:record.startDate.slice(0,10),endDate:status==="ended"?schoolToday:null,revision:record.revision,status,
     classIds:status==="ended"?[]:record.history.filter(c=>!c.endedAt).map(c=>c.classId),observations:null,
     lifecycle:{decision,reason:"Teste isolado",expectedReturn:status==="suspended"?month(4):null,plan:minorStudentPlanId}};
   const response=await adminCall(adminPage,root+path,"PUT",body);
   assert.equal(response.status,200,JSON.stringify(response.json));
   assert.equal((await adminCall(adminPage,root+path,"PUT",body)).status,409);
 };
 const rosterId=await withSchool(async db=>{
   await db.query("INSERT INTO platform.enrollment_classes(organization_id,enrollment_id,class_id) VALUES ($1,$2,$3)",[org,enrollment,kravClassId]);
   return (await db.query("SELECT id FROM platform.class_sessions WHERE organization_id=$1 AND class_id=$2 AND session_date=$3 AND status='scheduled' LIMIT 1",[org,kravClassId,schoolToday])).rows[0].id;
 });
 const inRoster=async()=>{
   const roster=await request("/sessions/"+rosterId+"/attendance");
   assert.equal(roster.status,200);
   return roster.json.students.some(s=>s.id===minorId);
 };
 assert(await inRoster());
 await transition("suspended","keep");
 assert(!await inRoster());
 const created=await issue(1);
 assert.equal(created.status,201);
 await transition("active","keep");
 assert(await inRoster());
 await transition("suspended","suspend");
 assert(!await inRoster());
 const previous=await issue(1);assert.equal(previous.status,201,JSON.stringify(previous.json));assert.equal(previous.json.id,created.json.id);
 assert.equal((await issue(2)).status,409);
 await transition("active","keep");
 assert.equal((await issue(2)).status,201);
 await transition("ended","end");
 assert.equal((await issue(3)).status,409);
 assert.equal((await issue(1)).json.id,created.json.id);
 assert.equal((await summary()).incoming,after.incoming);
 const totals=await summary();
 for(const key of ["issued","incoming","reversals","expenses"])assert.equal(totals.monthly.reduce((n,m)=>n+BigInt(m[key]),0n),BigInt(totals[key]));
 console.log('20B attendance and 20D cash OK');
}
