import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { provisionBelts } from "./official-belts.mjs";
import { isTest } from "./config.mjs";

export async function checkBelts({ withSchool, dateOffset, org, otherOrg, adminId, adminCall, adminPage, browser,
  disciplineId, secondDisciplineId, adultId, minorId, otherStudentId, kravLevelCurrentId, sztLevelCurrentId,
  root, invitation, studentGrant, adultEmail, guardianEmail, guardianId, activate, portalPassword, guardianPassword,
  publicOrigin, adminOrigin, portalCall, schoolToday, readerEmail, readerPassword }) {
  assert(isTest);
  const api = '/admin/martial-arts/'+org;
  const call = (path,method,body)=>adminCall(adminPage,api+path,method,body);
  const provision = async db=>{
    await db.query("BEGIN");
    try {
      const report=await provisionBelts(db,org);
      await db.query("COMMIT");
      return report;
    } catch(error){ await db.query("ROLLBACK"); throw error; }
  };
  const snapshot = async db=>(await db.query("SELECT * FROM platform.progression_current WHERE organization_id=$1 ORDER BY student_id,discipline_id",[org])).rows;
  const before = await withSchool(async db=>{
    assert((await db.query("SELECT current_database() AS name")).rows[0].name.endsWith('_test'));
    await db.query("INSERT INTO platform.fixed_modalities(organization_id,discipline_id,slug,name) SELECT organization_id,id,slug,name FROM platform.disciplines WHERE organization_id=$1",[org]);
    await db.query("UPDATE platform.progression_levels SET name=CASE display_order WHEN 1 THEN 'Branca' ELSE 'Azul' END WHERE organization_id=$1 AND discipline_id=$2",[org,secondDisciplineId]);
    await db.query("UPDATE platform.progression_events SET promotion_date='2023-01-01' WHERE organization_id=$1 AND student_id=$2 AND event_type='initial' AND discipline_id=$3",[org,adultId,disciplineId]);
    await db.query("UPDATE platform.progression_events SET promotion_date='2023-08-31' WHERE organization_id=$1 AND student_id=$2 AND new_level_id=$3",[org,adultId,kravLevelCurrentId]);
    await db.query("UPDATE platform.progression_events SET promotion_date=($3::date-interval '2 months')::date WHERE organization_id=$1 AND student_id=$2 AND new_level_id=$4",[org,adultId,schoolToday,sztLevelCurrentId]);
    await db.query("INSERT INTO platform.progression_levels(organization_id,discipline_id,name,display_order) VALUES ($1,$2,'Branca',3)",[org,disciplineId]);
    await assert.rejects(provision(db),/conflito/);
    await db.query("UPDATE platform.progression_levels SET name='DEMO antigo' WHERE organization_id=$1 AND display_order=3",[org]);
    const current=await snapshot(db);
    const result=await provision(db);
    assert.equal(result.matched,4);
    assert.equal(result.created,11);
    assert.equal(result.review.length,1);
    assert.equal((await provision(db)).unchanged,15);
    await assert.rejects(db.query("DELETE FROM platform.progression_levels WHERE organization_id=$1 AND id=$2",[org,kravLevelCurrentId]),{code:'23514'});
    // Generic schools still manage their own catalogue.
    await db.query("BEGIN");
    try {
      const unrestricted=await db.query(`INSERT INTO platform.progression_levels(organization_id,discipline_id,name,display_order)
        SELECT organization_id,id,'Faixa sintética',1 FROM platform.disciplines WHERE organization_id=$1 RETURNING id`,[otherOrg]);
      assert.equal(unrestricted.rowCount,1);
    } finally { await db.query("ROLLBACK"); }
    return current;
  });
  console.info('Belts: preservation, conflict, idempotence');
  const levels = async id=>{
    const res=await call('/levels?discipline='+id);
    assert.equal(res.status,200);
    return res.json.filter(l=>l.position);
  };
  const krav=await levels(disciplineId), kung=await levels(secondDisciplineId);
  assert.deepEqual(krav.map(l=>l.name.replace('Faixa ','')),['Branca','Amarela','Laranja','Verde','Azul','Marrom','Preta']);
  assert.deepEqual(krav.map(l=>l.minimumMonths),[6,6,12,24,24,36,null]);
  assert.deepEqual(kung.map(l=>l.name),['Branca','Azul','Amarela','Laranja','Verde','Vermelha I','Vermelha II','Preta']);
  assert.deepEqual(kung.map(l=>l.minimumMonths),[6,6,6,6,18,12,24,null]);
  const {id,position,locked,...fields}=krav[1];
  assert(locked && position===2);
  assert.equal(id,kravLevelCurrentId);
  const body={...fields,disciplineId};
  assert.equal((await call('/levels','POST',{...body,revision:0})).status,409);
  assert.equal((await call('/levels/'+id,'PUT',{...body,displayOrder:90})).status,409);
  assert.equal((await adminCall(adminPage,'/admin/martial-arts/'+otherOrg+'/levels/'+id,'PUT',body)).status,403);
  const reader=await browser.newPage();
  await reader.goto(adminOrigin+'/login');
  await reader.getByLabel('E-mail').fill(readerEmail);
  await reader.getByLabel('Senha').fill(readerPassword);
  await reader.getByRole('button',{name:'Entrar',exact:true}).click();
  await reader.getByRole('navigation',{name:'Navegação principal'}).waitFor();
  assert.equal((await adminCall(reader,api+'/levels/'+id,'PUT',{...body,minimumMonths:7})).status,403);
  const roster=async query=>{
    const result=await call('/progressions?'+query);
    assert.equal(result.status,200);
    return result.json.items;
  };
  assert.equal((await roster('discipline='+disciplineId+'&className=KMB&level='+id)).length,1);
  const ready=await roster('tenure=ready');
  assert.equal(ready.length,1);
  assert.equal(ready[0].tenure.due,'2024-02-29');
  assert.equal(ready[0].tenure.percent,100);
  assert.equal((await roster('tenure=missing'))[0].tenure.due,null);
  assert.equal((await roster('tenure=training&level='+id))[0].tenure.percent,0);
  console.info('Belts: permissions, calendar, roster');
  const captures = async (page,kind,path,selector)=>{
    for (const width of [1440,390]) for (const theme of ['light','dark']) {
      await page.setViewportSize({width,height:940});
      await page.evaluate(([kind,theme])=>localStorage.setItem(kind+'-theme',theme),[kind,theme]);
      await page.goto(path);
      await page.locator(selector).first().waitFor({timeout:10000});
      await page.evaluate(()=>document.fonts.ready);
      assert.equal(await page.evaluate(kind=>document.documentElement.getAttribute(kind==='admin'?'data-theme':'data-portal-theme'),kind),theme);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      if(kind==='portal') {
        await page.addStyleTag({content:'astro-dev-toolbar{display:none!important}'});
        await page.locator('.portal-app-controls').waitFor();
        assert(await page.evaluate(()=>Array.from(document.images).filter(i=>i.offsetWidth).every(i=>i.naturalWidth>0)));
      }
      if(process.env.BELT_SCREENSHOTS) await page.screenshot({path:process.env.BELT_SCREENSHOTS+'/'+kind+'-'+width+'-'+theme+'.png'});
    }
  };
  await captures(adminPage,'admin',adminOrigin+'/martial-arts/graduation','table tbody tr');
  await adminPage.getByText('Ver alunos com prazo atingido').click();
  await adminPage.getByRole('link',{name:'Abrir exames'}).click();
  await adminPage.waitForURL('**/martial-arts/exams');
  assert.equal((await call('/exams')).json.items.length,0);
  const eventRoot=api+'/events', adminCertificateRoot=api+'/certificates';
  const eventDate=(days,hour)=>dateOffset(days)+'T'+hour+':00:00-03:00';
  const freeEventInput={description:'Evento de teste',eventType:'workshop',location:'Sala sintética',paid:false,priceCents:0,
    disciplineId,graduationLevelId:kravLevelCurrentId,audience:'adult',classId:null,state:'published'};
  const certificateEventInput = { ...freeEventInput, revision: 0, name: "Seminário de participação sintético", startsAt: eventDate(-3,"18"), endsAt: eventDate(-3,"20"), registrationOpensAt: eventDate(-6,"00"), registrationClosesAt: eventDate(1,"23"), capacity: null };
  const certificateEvent = await adminCall(adminPage, eventRoot, "POST", certificateEventInput);
  assert.equal(certificateEvent.status, 201, JSON.stringify(certificateEvent.json));
  const certificateRegistrations = await Promise.all([adultId].map(studentId => adminCall(adminPage,`${eventRoot}/${certificateEvent.json.id}/registrations`,"POST",{studentId})));
  assert.deepEqual(certificateRegistrations.map(item=>item.status),[201],`admin can register eligible synthetic students for the certificate event: ${JSON.stringify(certificateRegistrations)}`);
  for (const registration of certificateRegistrations) assert.equal((await adminCall(adminPage,`${eventRoot}/registrations/${registration.json.id}/decision`,"PUT",{revision:1,action:"confirm"})).status,200);
  const certificateAttendance = certificateRegistrations.map(item=>({registrationId:item.json.id,revision:2,status:"present",confirmParticipation:true}));
  assert.equal((await adminCall(adminPage,`${eventRoot}/${certificateEvent.json.id}/attendance/batch`,"POST",{items:certificateAttendance})).status,201,"certificates use only official attendance recorded by an administrator");
  const template=await call('/certificates/templates','POST',{revision:0,title:'Certificado sintético',certificateType:'participation',
    bodyText:'Participação sintética para validação.',workloadHours:2,instructorName:'Instrutor sintético',instructorTitle:'Professor',active:true});
  assert.equal(template.status,201);
  const issued=await call('/certificates/issue','POST',{eventId:certificateEvent.json.id,templateId:template.json.id,items:[{studentId:adultId}]});
  assert.equal(issued.status,201);
  const certificates=async()=>withSchool(async db=>(await db.query('SELECT id,snapshot FROM platform.school_certificates WHERE organization_id=$1',[org])).rows);
  const issuedBefore=await certificates();
  assert.equal(issuedBefore.length,1);
  await adminPage.goto(adminOrigin+'/martial-arts/graduation');
  await adminPage.getByRole('combobox',{name:'Modalidade',exact:true}).selectOption(disciplineId);
  await adminPage.getByRole('button',{name:'Alterar prazo de Faixa Amarela'}).click();
  await adminPage.getByLabel('Prazo mínimo em meses').fill('7');
  await adminPage.getByText('Salvar prazo').click();
  await adminPage.getByRole('dialog').waitFor({state:'hidden',timeout:5000});
  await withSchool(async db=>{
    await provision(db);
    const {rows}=await db.query("SELECT previous_months,new_months FROM platform.student_events WHERE organization_id=$1 AND actor_id=$2 AND resource_id=$3",[org,adminId,id]);
    assert.deepEqual(rows,[{previous_months:6,new_months:7}]);
  });
  assert.equal((await levels(disciplineId))[1].minimumMonths,7);
  assert.equal((await roster('tenure=ready'))[0].tenure.due,'2024-03-31');
  console.info('Belts: admin, audit');
  const invite=async(access,name,email,password)=>{
    const res=await adminCall(adminPage,root+'/invitations','POST',{invitations:[invitation([access],name,email)]});
    assert.equal(res.status,201);
    const page=await browser.newPage();
    await activate(page,res.json.items[0].invitationUrl,password);
    return page;
  };
  const achievementRoot=api+'/achievements';
  const graduationDefinition = await adminCall(adminPage,`${achievementRoot}/definitions`,"POST",{name:"Graduação oficial sintética",description:"Marcos registrados",icon:"Award",disciplineId,audience:"adult",rule:"graduation",threshold:2,hidden:false,state:"active",revision:0});
  assert.equal(graduationDefinition.status,201,JSON.stringify(graduationDefinition.json));
  const student=await invite(studentGrant(adultId),'Aluno sintético',adultEmail,portalPassword);
  const evolution=(page,studentId)=>portalCall(page,'/api/portal/dependents/'+studentId+'/progression');
  const data=await evolution(student,adultId);
  assert.equal(data.json.modalities.length,2);
  assert.equal(data.json.events.length,4);
  assert.equal(data.json.modalities.find(m=>m.disciplineId===disciplineId).tenure.months,7);
  assert.equal(data.json.modalities.find(m=>m.disciplineId===secondDisciplineId).tenure.months,6);
  assert.equal((await evolution(student,otherStudentId)).status,403);
  const assessmentRoot = `/admin/martial-arts/${org}/academic-assessments`;
  const criterionId = randomUUID();
  const templateBody = { disciplineId, classId:null, levelId:kravLevelCurrentId, audience:"adult", name:"Avaliação técnica sintética", description:"", criteria:[{id:criterionId,name:"Critério configurado",scale:{type:"numeric",min:0,max:10}}], active:true, revision:0 };
  const assessmentTemplate = await adminCall(adminPage, `${assessmentRoot}/templates`, "POST", templateBody);
  assert.equal(assessmentTemplate.status,201,JSON.stringify(assessmentTemplate.json));
  const assessment = await adminCall(adminPage, assessmentRoot,"POST",{studentId:adultId,templateId:assessmentTemplate.json.id,templateRevision:1,assessedOn:schoolToday,results:{[criterionId]:6},feedback:"Feedback compartilhado sintético",internalNotes:"Nota interna secreta sintética"});
  assert.equal(assessment.status,201,JSON.stringify(assessment.json));
  const academicHistory = () => portalCall(student, `/api/portal/dependents/${adultId}/progression`);
  assert.equal((await academicHistory()).json.assessments.length,0,"draft assessments stay private");
  const publishedAssessment = await adminCall(adminPage,`${assessmentRoot}/${assessment.json.id}/visibility`,"PUT",{revision:1,published:true});
  assert.equal(publishedAssessment.status,200,JSON.stringify(publishedAssessment.json));
  assert.equal((await academicHistory()).json.assessments.length,1);
  const awards=await portalCall(student,'/api/portal/dependents/'+adultId+'/achievements');
  assert(awards.json.awards.some(item=>item.achievementId===graduationDefinition.json.id));
  console.info('Belts: assessment, achievement');
  const policy=await call('/training-library/settings','PUT',{studentAccessEnabled:false,tuitionEnforcementEnabled:false,gracePeriodDays:0,revision:1});
  assert.equal(policy.status,200);
  const settings=await call('/training-library/settings','PUT',{studentAccessEnabled:true,tuitionEnforcementEnabled:false,gracePeriodDays:0,revision:policy.json.revision});
  assert.equal(settings.status,200);
  const library=await portalCall(student,'/api/portal/training-library/'+adultId);
  assert.equal(library.status,200);
  for(const title of ['Material Krav atual sintético','Material SZT atual sintético']) assert(library.json.items.some(item=>item.title===title));
  assert(!library.json.items.some(item=>item.title.includes("antigo")));
  const videoAsset=library.json.items.find(item=>item.title==="Material SZT atual sintético").assets.find(asset=>asset.assetType==="video");
  assert.ok(videoAsset,"a processed private video is listed only through an eligible material");
  const videoRange=await student.evaluate(async url=>{const r=await fetch(url,{headers:{Range:"bytes=2-5"},cache:"no-store"});return {status:r.status,range:r.headers.get("content-range"),body:await r.text()};},videoAsset.href);
  assert.deepEqual(videoRange,{status:206,range:"bytes 2-5/12",body:"2345"},"private video range reads require the portal session and preserve byte ranges");
  const routineRoot=api+'/training-routines';
  const multiRoutine=await adminCall(adminPage,routineRoot,"POST",{title:"Rotina multi sintética",description:"Alvos independentes.",audience:"adult",estimatedMinutes:20,weeklyFrequency:2,displayOrder:2,revision:0,
    targets:[{disciplineId,graduationId:kravLevelCurrentId,classId:null},{disciplineId:secondDisciplineId,graduationId:sztLevelCurrentId,classId:null}],
    exercises:[{name:"Exercício multi sintético",instructions:"Seguir apenas as orientações cadastradas.",sets:null,repetitions:null,durationSeconds:null,restSeconds:null,referencedMaterialId:null,supervision:"independent"}]});
  assert.equal(multiRoutine.status,201,JSON.stringify(multiRoutine.json));
  assert.equal((await adminCall(adminPage,`${routineRoot}/${multiRoutine.json.id}/publish`,"POST",{revision:1})).status,201);
  const path='/api/portal/training-routines/'+adultId;
  const routine=(await portalCall(student,path)).json.routines.find(r=>r.id===multiRoutine.json.id);
  const session=await portalCall(student,path+'/sessions','POST',{routineId:routine.id,disciplineId});
  const sessionPath=path+'/sessions/'+session.json.id;
  assert.equal((await portalCall(student,sessionPath+'/exercises/'+routine.exercises[0].id+'/complete','POST')).status,201);
  assert.equal((await portalCall(student,sessionPath+'/finish','POST')).status,201);
  assert.equal((await call('/training-library/settings','PUT',{studentAccessEnabled:true,tuitionEnforcementEnabled:true,gracePeriodDays:0,revision:settings.json.revision})).status,200);
  assert.equal((await portalCall(student,'/api/portal/training-library/'+adultId)).json.items.length,0);
  assert.equal((await portalCall(student,'/api/portal/dependents/'+adultId+'/card')).status,200);
  console.info('Belts: targeted library, tuition, routine, card');
  await captures(student,'portal',publicOrigin+'/portal/alunos/'+adultId+'/progresso/?modalidade='+secondDisciplineId,'.belt-time progress');
  await student.getByText('A graduação depende da avaliação e aprovação do professor.').waitFor();
  await student.getByRole('combobox',{name:'Modalidade',exact:true}).selectOption(disciplineId);
  await student.getByText('Prazo mínimo atingido',{exact:true}).waitFor();
  const guardian=await invite({kind:'guardian',studentId:minorId,guardianId,personalAccess:false,academicAccess:true,
    financialAccess:false,childAccountAuthorized:false,relationshipVerified:true},'Responsável sintético',guardianEmail,guardianPassword);
  const child=await evolution(guardian,minorId);
  assert.equal(child.status,200);
  assert.equal(child.json.modalities.find(m=>m.disciplineId===secondDisciplineId).tenure.status,'missing');
  assert.equal((await evolution(guardian,adultId)).status,403);
  assert.deepEqual(await certificates(),issuedBefore);
  const exam=await call('/exams','POST',{date:schoolToday,disciplineId,revision:0,location:null,notes:null});
  assert.equal(exam.status,201);
  const examPath='/exams/'+exam.json.id;
  for(const studentId of [adultId,minorId]) assert.equal((await call(examPath+'/participants','PUT',{revision:0,studentId,result:'approved',observations:null})).status,200);
  assert.deepEqual(await withSchool(snapshot),before);
  assert.equal((await call('/levels/'+id,'PUT',{...body,minimumMonths:8})).status,409);
  const items=[{studentId:adultId,newLevelId:krav[2].id,revision:1},{studentId:minorId,newLevelId:krav[2].id,revision:1}];
  const promoted=await call(examPath+'/promotions','POST',{items});
  assert.deepEqual(promoted.json.results.map(r=>r.success),[true,true]);
  const repeat=await call(examPath+'/promotions','POST',{items});
  assert.deepEqual(repeat.json.results.map(r=>r.success),[false,false]);
  assert.equal((await call('/exams')).json.items.length,1);
  assert.equal((await call('/progressions','POST',{studentId:adultId,disciplineId,newLevelId:krav[6].id,revision:2,eventType:'correction',
    promotionDate:schoolToday,examResult:null,instructorId:null,notes:null})).status,201);
  assert.equal((await roster('tenure=maximum'))[0].tenure.due,null);
  const kungExam=await call('/exams','POST',{date:schoolToday,disciplineId:secondDisciplineId,revision:0,location:null,notes:null});
  assert.equal((await call('/exams/'+kungExam.json.id+'/participants','PUT',{studentId:minorId,result:'approved',revision:0,observations:null})).status,200);
  assert.equal((await call('/progressions','POST',{studentId:minorId,disciplineId:secondDisciplineId,newLevelId:kung[1].id,revision:0,eventType:'initial',
    promotionDate:schoolToday,examId:kungExam.json.id,examResult:null,instructorId:null,notes:null})).status,201);
  const childKung=(await evolution(guardian,minorId)).json.modalities.find(m=>m.disciplineId===secondDisciplineId);
  assert.equal(childKung.tenure.months,6);
  assert.equal(childKung.tenure.next,'Amarela');
  assert.deepEqual(await certificates(),issuedBefore);
  console.info('Belts: student, guardian, library and no automatic promotion passed');
}
