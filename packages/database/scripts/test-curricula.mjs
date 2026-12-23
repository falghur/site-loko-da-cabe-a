import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function checkCurricula({
  adminId,
  otherOrg,
  readerId,
  readerRole,
  libraryMediaId,
  librarySztId,
  withCore,
  withSchool,
  org,
  adminCall,
  page,
  browser,
  adultId,
  minorId,
  siblingId,
  otherStudentId,
  disciplineId,
  secondDisciplineId,
  kravClassId,
  kravLevelCurrentId,
  kravLevelOldId,
  sztLevelCurrentId,
  libraryKravId,
  root,
  invitation,
  studentGrant,
  adultEmail,
  guardianEmail,
  guardianId,
  activate,
  portalPassword,
  guardianPassword,
  publicOrigin,
  adminOrigin,
  portalCall,
  schoolToday,
  readerEmail,
  readerPassword,
}) {
  const future = randomUUID(),
    exam = randomUUID(),
    routineId = randomUUID();
  await withSchool(async (db) => {
    assert((await db.query("select current_database() name")).rows[0].name.endsWith("_test"));
    const initial = randomUUID();
    await db.query(
      "INSERT INTO platform.progression_events(organization_id,id,student_id,discipline_id,new_level_id,promotion_date,actor_id,event_type) VALUES($1,$2,$3,$4,$5,$6,$7,'initial')",
      [org, initial, minorId, secondDisciplineId, sztLevelCurrentId, schoolToday, adminId],
    );
    await db.query(
      "INSERT INTO platform.progression_current(organization_id,student_id,discipline_id,level_id,event_id) VALUES($1,$2,$3,$4,$5)",
      [org, minorId, secondDisciplineId, sztLevelCurrentId, initial],
    );
    await db.query(
      "INSERT INTO platform.training_routines(organization_id,id,title,state,created_by,updated_by,published_at) VALUES($1,$2,'Rotina sintética','published',$3,$3,now())",
      [org, routineId, adminId],
    );
    await db.query(
      "INSERT INTO platform.training_routine_targets(organization_id,routine_id,discipline_id,graduation_id) VALUES($1,$2,$3,$4)",
      [org, routineId, disciplineId, kravLevelCurrentId],
    );
    await db.query(
      "INSERT INTO platform.training_routine_exercises(organization_id,routine_id,display_order,name,instructions,supervision) VALUES($1,$2,0,'Exercício sintético','Teste da rotina','theoretical')",
      [org, routineId],
    );
    await db.query(
      "UPDATE platform.progression_levels SET official_position=display_order,minimum_months=1 WHERE organization_id=$1",
      [org],
    );
    await db.query(
      "INSERT INTO platform.progression_levels(organization_id,id,discipline_id,name,display_order,official_position) VALUES($1,$2,$3,'Superior de teste',3,3)",
      [org, future, disciplineId],
    );
    await db.query(
      "INSERT INTO platform.graduation_exams(organization_id,id,discipline_id,exam_date) VALUES($1,$2,$3,$4)",
      [org, exam, disciplineId, schoolToday],
    );
    await db.query("INSERT INTO platform.exam_participants(organization_id,exam_id,student_id) VALUES($1,$2,$3)", [
      org,
      exam,
      adultId,
    ]);
  });
  const base = "/admin/martial-arts/" + org;
  const path = base + "/curricula";
  async function api(suffix = "", body, status = body ? 201 : 200) {
    const res = await adminCall(page, path + suffix, body ? "POST" : "GET", body);
    assert.equal(res.status, status, suffix + " " + res.status + " " + res.json?.erro);
    return res.json;
  }
  const reader = await browser.newPage();
  await reader.goto(adminOrigin + "/martial-arts");
  await reader.getByLabel("E-mail").fill(readerEmail);
  await reader.getByLabel("Senha").fill(readerPassword);
  await reader.getByRole("button", { name: "Entrar", exact: true }).click();
  await reader.getByRole("navigation", { name: "Navegação principal" }).waitFor();
  assert.equal((await adminCall(reader, path + "/assessment")).status, 403);
  assert.equal((await adminCall(page, path.replace(org, otherOrg))).status, 403);
  await withSchool(async (db) => {
    const instructor = randomUUID();
    await db.query(
      "INSERT INTO platform.instructors(organization_id,id,name,platform_user_id,active) VALUES ($1,$2,'Docente de teste',$3,true)",
      [org, instructor, readerId],
    );
    await db.query(
      "INSERT INTO platform.instructor_disciplines(organization_id,instructor_id,discipline_id) VALUES ($1,$2,$3)",
      [org, instructor, disciplineId],
    );
    await db.query(
      "INSERT INTO platform.class_instructors(organization_id,instructor_id,class_id) VALUES ($1,$2,$3)",
      [org, instructor, kravClassId],
    );
  });
  await withCore((db) =>
    db.query(
      "INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,'martial_arts.training.assigned.manage'),($1,'martial_arts.graduation.manage')",
      [readerRole],
    ),
  );
  const item = {
    id: randomUUID(),
    title: "Item de teste",
    kind: "material",
    ref: libraryKravId,
    notes: "",
    technical: true,
    required: true,
  };
  const text = {
    ...item,
    id: randomUUID(),
    title: "Leitura complementar",
    kind: "text",
    ref: null,
    technical: false,
    required: false,
  };
  const routine = { ...text, kind: "routine", title: "Rotina sintética", ref: routineId, id: randomUUID() };
  const data = {
    disciplineId,
    levelId: kravLevelCurrentId,
    classes: [kravClassId],
    audience: "adult",
    document: {
      title: "Trilha de teste",
      description: "Currículo sintético para validação",
      notes: "",
      modules: [
        { title: "Módulo A", notes: "", items: [item, routine] },
        { title: "Módulo B", notes: "", items: [text] },
      ],
    },
  };
  const create = (data) => api("", { action: "save", data });
  const transition = (id, revision, action) => api("", { id, revision, action });
  const { id } = await create(data);
  await api("", {
    action: "save",
    id,
    revision: 1,
    data: { ...data, document: { ...data.document, modules: [...data.document.modules].reverse() } },
  });
  await transition(id, 2, "publish");
  const copy = await transition(id, 3, "copy");
  assert.notEqual(id, copy.id);
  await transition(copy.id, 1, "archive");
  const version = await transition(id, 3, "version");
  assert.equal((await api()).plans.find((x) => x.id === version.id).version, 2);
  const make = async (title, levelId, audience = "adult", discipline = disciplineId) => {
    const plan = await create({
      ...data,
      disciplineId: discipline,
      levelId,
      audience,
      classes: [],
      document: { ...data.document, title, modules: [data.document.modules[1]] },
    });
    await transition(plan.id, 1, "publish");
    return plan.id;
  };
  const old = await make("Trilha anterior", kravLevelOldId);
  await make("Trilha superior", future);
  const child = await make("Infantil de teste", sztLevelCurrentId, "child", secondDisciplineId);
  const kung = await make("Segunda modalidade", sztLevelCurrentId, "adult", secondDisciplineId);
  await api("", { action: "save", data: { ...data, levelId: otherStudentId } }, 400);
  await api(
    "",
    {
      action: "save",
      data: {
        ...data,
        document: {
          ...data.document,
          modules: [{ title: "Teste", notes: "", items: [{ ...item, ref: otherStudentId }] }],
        },
      },
    },
    400,
  );
  const restricted = await adminCall(reader, path);
  assert.equal(restricted.status, 200);
  assert(restricted.json.plans.some((x) => x.id === id));
  assert(!restricted.json.plans.some((x) => x.id === child || x.id === kung));
  assert.equal(
    (await adminCall(reader, path, "POST", { action: "save", data: { ...data, classes: [] } })).status,
    403,
  );
  assert.equal((await adminCall(reader, path + "/assessment/clearance", "POST", {})).status, 403);
  const wrongPlan = {
    ...data,
    document: { ...data.document, modules: [{ title: "Texto", items: [text], notes: "" }] },
  };
  assert.equal((await adminCall(reader, path, "POST", { action: "save", data: wrongPlan })).status, 201);
  await reader.close();
  console.info("19C snapshots OK");
  const policy = async (revision, enabled, strict) => {
    const r = await adminCall(page, base + "/training-library/settings", "PUT", {
      revision,
      studentAccessEnabled: enabled,
      tuitionEnforcementEnabled: strict,
      gracePeriodDays: 0,
    });
    assert.equal(r.status, 200);
  };
  await policy(1, false, true);
  await policy(2, true, true);
  async function account(access, email, password) {
    const res = await adminCall(page, root + "/invitations", "POST", {
      invitations: [invitation(access, "Pessoa de teste", email)],
    });
    assert.equal(res.status, 201);
    const client = await browser.newPage();
    await activate(client, res.json.items[0].invitationUrl, password);
    return client;
  }
  const student = await account([studentGrant(adultId)], adultEmail, portalPassword);
  const prefix = "/api/portal/curricula/";
  const portal = async (client = student, studentId = adultId) => {
    const res = await portalCall(client, prefix + studentId);
    assert.equal(res.status, 200);
    return res.json;
  };
  assert.equal((await portal()).plans.length, 0);
  const board = await api("/assessment");
  const person = board.people.find((x) => x.student === adultId && x.disciplineId === disciplineId);
  assert(person.plans.includes(id));
  const input = {
    plan: id,
    item: item.id,
    enrollment: person.id,
    result: "Em desenvolvimento",
    feedback: "Feedback sintético",
    internal: "Privado de teste",
    prior: null,
  };
  await api("/assessment", input);
  await api("/assessment", input, 409);
  await api("/assessment", { ...input, enrollment: otherStudentId }, 404);
  await api("/assessment", { ...input, item: text.id }, 404);
  await policy(3, false, false);
  await policy(4, true, false);
  const result = await portal();
  assert.deepEqual(result.plans.map((p) => p.id).sort(), [id, old, kung].sort());
  assert.equal(result.plans.find((p) => p.id === id).modules[0].title, "Módulo B");
  assert.equal(result.technical.find((p) => p.id === kung).items.length, 0);
  assert(result.plans.find((p) => p.id === id).modules[1].items.find((i) => i.ref === routineId)?.available);
  assert.equal((await portalCall(student, prefix + adultId + "/" + id + "/" + item.id, "POST", {})).status, 201);
  const image=await student.evaluate(()=>{
    const c=document.createElement("canvas");c.width=c.height=640;
    const ctx=c.getContext("2d");ctx.fillStyle="#881233";ctx.fillRect(0,0,640,640);
    ctx.fillStyle="#f3d798";ctx.beginPath();ctx.arc(320,260,138,0,Math.PI*2);ctx.fill();
    ctx.beginPath();ctx.arc(320,703,267,0,Math.PI*2);ctx.fill();
    return c.toDataURL("image/png").split(",")[1];
  });
  const portrait=(person,body)=>adminCall(page,base+"/students/"+person+"/portrait","PUT",body);
  const start={action:"authorize",image,consent:true,guardianId:null,revision:0};
  const card=()=>portalCall(student,"/api/portal/dependents/"+adultId+"/card");
  assert.equal((await portrait(adultId,{...start,consent:false})).status,400);
  const first=await portrait(adultId,start);
  assert.equal(first.status,200,JSON.stringify(first.json));
  assert.match((await card()).json.portrait,/^data:image.webp/);
  await student.goto(publicOrigin+"/portal/alunos/"+adultId+"/carteirinha/");
  await student.locator("canvas").first().waitFor({state:"attached"});
  await shot(student,"foto-privada",390);
  await shot(student,"foto-privada",1440);
  assert.equal((await portrait(adultId,start)).status,409);
  assert.equal((await portrait(adultId,{...start,revision:1})).status,200);
  assert.equal((await portrait(adultId,{action:"remove",revision:2})).status,200);
  assert(!("portrait" in (await card()).json));
  assert.equal((await portrait(minorId,start)).status,409);
  assert.equal((await portrait(minorId,{...start,guardianId})).status,200);
  assert.equal((await portalCall(student,"/api/portal/dependents/"+minorId+"/card")).status,403);
  assert.equal((await adminCall(page,base.replace(org,otherOrg)+"/students/"+adultId+"/portrait")).status,403);
  console.log("20A portrait OK");
  const manageUrl=base+"/training-library/materials/"+libraryKravId+"/discussion";
  const workshopDate=days=>new Date(Date.now()+days*86400000).toISOString();
  const workshopInput={revision:0,name:"Teste isolado de materiais",description:"",eventType:"workshop",startsAt:workshopDate(4),endsAt:workshopDate(5),location:"Teste",capacity:null,registrationOpensAt:workshopDate(-1),registrationClosesAt:workshopDate(2),paid:false,priceCents:0,disciplineId:null,graduationLevelId:null,audience:"all",classId:null,state:"published"};
  const workshop=await adminCall(page,base+"/events","POST",workshopInput);
  assert.equal(workshop.status,201,JSON.stringify(workshop.json));
  const place=(revision,eventId,document=true)=>adminCall(page,manageUrl,"POST",{action:"placement",revision,document,eventId});
  const linked=async()=> (await portalCall(student,"/api/portal/training-library/"+adultId)).json.items.find(i=>i.id===libraryKravId);
  assert.equal((await place(0,randomUUID())).status,404);
  assert.equal((await place(0,workshop.json.id)).status,201);
  assert.equal((await linked()).document,true);
  assert.equal((await linked()).event,null);
  const reg=await portalCall(student,"/api/portal/dependents/"+adultId+"/events/"+workshop.json.id+"/registrations","POST",{studentId:adultId});
  assert.equal(reg.status,201,JSON.stringify(reg.json));
  assert.equal((await adminCall(page,base+"/events/registrations/"+reg.json.id+"/decision","PUT",{revision:1,action:"confirm"})).status,200);
  assert.equal((await linked()).event,workshop.json.id);
  const changed={...workshopInput,revision:1,notifyChanges:true,participationNotes:"Orientação de teste"};
  assert.equal((await adminCall(page,base+"/events/"+workshop.json.id,"PUT",changed)).status,200);
  assert.equal((await adminCall(page,base+"/events/"+workshop.json.id,"PUT",changed)).status,409);
  assert.equal((await portalCall(student,"/api/portal/notifications")).json.items.filter(n=>n.title==="Evento atualizado").length,1);
  const cancelEvent=()=>adminCall(page,base+"/events/registrations/"+reg.json.id+"/decision","PUT",{revision:2,action:"cancel"});
  assert.equal((await cancelEvent()).status,200);
  assert.equal((await cancelEvent()).status,409);
  assert.equal((await linked()).event,null);
  assert.equal((await place(0,null)).status,409);
  assert.equal((await place(1,null,false)).status,201);
  assert.equal((await linked()).document,false);
  assert.equal((await linked()).event,null);
  assert.equal((await adminCall(page,manageUrl)).json.history.length,2);
  console.log("20B/20C documents and event placements OK");
  const interact=(action,body={})=>portalCall(student,"/api/portal/study/"+adultId+"/"+libraryKravId,"POST",{action,...body});
  const teaching=await adminCall(page,base+"/curricula/assessment/teaching");
  assert.equal(teaching.status,200);
  assert(Number.isInteger(teaching.json.pending)&&Array.isArray(teaching.json.materials));
  assert(!("history" in teaching.json));
  const challengeUrl=base+"/achievements/challenges";
  const challenge=await adminCall(page,challengeUrl,"POST",{action:"create",source:"attendance",title:"Participação de teste",target:3,starts:schoolToday,ends:schoolToday});
  assert.equal(challenge.status,201,JSON.stringify(challenge.json));
  assert.ok((await adminCall(page,challengeUrl)).json.some(c=>c.id===challenge.json.id));
  assert.equal((await adminCall(page,challengeUrl,"POST",{action:"archive",id:challenge.json.id})).status,201);
  assert.equal((await adminCall(page,base+"/birthdays")).status,200);
  const announcementUrl=base+"/portal-access/announcements";
  for(const person of [adultId,minorId]){
    const draft=await adminCall(page,announcementUrl,"POST",{title:"Contato individual",message:"Revisão",startsAt:workshopDate(1),expiresAt:null,audience:{studentIds:[person]},revision:0});
    assert.equal(draft.status,201);
    const contact=await adminCall(page,announcementUrl+"/"+draft.json.id+"/contact","POST",{revision:draft.json.revision});
    assert.equal(contact.status,person===adultId?201:403);
    const entry=(await adminCall(page,announcementUrl)).json.items.find(x=>x.id===draft.json.id);
    assert.equal(entry.contacts,person===adultId?1:0);
    assert.equal(entry.processed,0);
  }
  const settingUrl=base+"/portal-access/announcement-settings";
  const settings=(await adminCall(page,settingUrl)).json;
  assert.equal(settings.examInvitesEnabled,false);
  const changes=(await adminCall(page,base+"/classes/"+kravClassId+"/schedule-options")).json.sessions[0];
  const holiday=new Date(schoolToday);
  holiday.setUTCDate(holiday.getUTCDate()+28+changes.weekday-holiday.getUTCDay());
  const holidayDate=holiday.toISOString().slice(0,10);
  const closedDay=await adminCall(page,base+"/sessions/closure","POST",{classId:kravClassId,kind:"Feriado",confirmed:true,occurrences:[{date:holidayDate,source:changes.id,startsAt:changes.startsAt,endsAt:changes.endsAt}]});
  assert.equal(closedDay.status,201);
  const arrange={...settings,examInvitesEnabled:true,scheduleChangesEnabled:true};
  const saveNotice=await adminCall(page,settingUrl,"PUT",arrange);
  assert.equal(saveNotice.status,200,JSON.stringify(saveNotice.json));
  const scheduleAlerts=async()=> (await portalCall(student,"/api/portal/notifications")).json.items.filter(n=>n.title==="Aula cancelada"&&n.message.includes(holidayDate.split("-").reverse().join("/")));
  assert.equal((await scheduleAlerts()).length,1);
  assert.equal((await scheduleAlerts()).length,1);
  const invitations=async()=> (await portalCall(student,"/api/portal/notifications")).json.items.filter(n=>n.title==="Participação em exame");
  assert.equal((await invitations()).length,1);
  assert.equal((await invitations()).length,1);
  assert.equal((await adminCall(page,settingUrl,"PUT",{...settings,revision:settings.revision+1})).status,200);
  assert.equal((await invitations()).length,0);
  assert.equal((await scheduleAlerts()).length,0);
  console.log("20D internal settings and invitations OK");
  const template={title:"Modelo",message:"{{titulo}}",audience:{template:true,topic:"event"},startsAt:workshopDate(1),expiresAt:null,revision:0};
  const stored=await adminCall(page,announcementUrl,"POST",template);
  assert.equal(stored.status,201);
  const templateUrl=announcementUrl+"/"+stored.json.id;
  assert.equal((await adminCall(page,templateUrl,"PUT",{...template,title:"Versão dois",revision:1})).status,200);
  assert.equal((await adminCall(page,templateUrl+"/publish","POST",{revision:2})).status,400);
  const survey=await adminCall(page,announcementUrl,"POST",{title:"Teste dirigido",message:"Opinião sobre o Portal",startsAt:new Date(Date.now()-60000).toISOString(),expiresAt:null,audience:{studentIds:[adultId]},survey:true,revision:0});
  assert.equal(survey.status,201);
  assert.equal((await adminCall(page,announcementUrl+"/"+survey.json.id+"/publish","POST",{revision:survey.json.revision})).status,201);
  const feedbackUrl=base+"/portal-access/feedback";
  const experience=body=>portalCall(student,"/api/portal/experience/"+adultId,"POST",body);
  const experienceAnswer={action:"send",category:"portal",score:4,message:"Experiência sintética",announcementId:null};
  assert.equal((await experience({...experienceAnswer,category:"survey",announcementId:randomUUID()})).status,403);
  assert((await experience({action:"get"})).json.surveys.some(s=>s.id===survey.json.id));
  const directed={...experienceAnswer,category:"survey",announcementId:survey.json.id};
  assert.equal((await experience(directed)).status,201);
  assert.equal((await experience(directed)).status,403);
  assert.equal((await experience(experienceAnswer)).status,400);
  const feedback=await adminCall(page,feedbackUrl);
  assert.ok(feedback.json.groups.some(g=>g.category==="survey"&&Number(g.average)===4));
  assert.equal((await adminCall(page,feedbackUrl,"POST",{id:feedback.json.items[0].id})).status,201);
  const referral=action=>portalCall(student,"/api/portal/referrals/"+adultId,"POST",{action});
  assert.equal((await interact("ask",{question:"Pergunta sintética"})).status,409);
  const preferences=await adminCall(page,manageUrl,"POST",{action:"preferences",questions:true,acknowledge:true,revision:0});
  assert.equal(preferences.status,201,JSON.stringify(preferences.json));
  const firstMessage=await interact("ask",{question:"Pergunta sintética"});
  assert.equal(firstMessage.status,201);
  const answer=await adminCall(page,manageUrl,"POST",{action:"answer",id:firstMessage.json.messages[0].id,answer:"Resposta de teste"});
  assert.equal(answer.status,201);
  assert.equal((await interact("read")).json.messages[0].answer,"Resposta de teste");
  for(let request=0;request<2;request++){
    const inbox=await portalCall(student,"/api/portal/notifications");
    assert.equal(inbox.json.items.filter(n=>n.title==="Resposta do professor").length,1);
    assert(!JSON.stringify(inbox.json).includes("Resposta de teste"));
  }
  const listed=await portalCall(student,"/api/portal/training-library/"+adultId);
  const lesson=listed.json.items.find(m=>m.id===libraryKravId);
  assert.equal((await interact("ack",{revision:lesson.revision})).json.total,1);
  assert.equal((await interact("ack",{revision:lesson.revision})).json.total,1);
  const code=(await referral("create")).json.code;
  assert.ok(code);assert.equal((await referral("create")).json.code,code);
  assert.equal((await referral("revoke")).json.code,null);
  const saveStudy=(kind,id,action)=>portalCall(student,"/api/portal/study/"+adultId,"POST",{kind,id,action});
  assert.equal((await saveStudy("material",libraryKravId,"save")).json.saved,true);
  assert.equal((await saveStudy("material",libraryKravId,"visit")).json.saved,true);
  assert.equal((await saveStudy("routine",routineId,"save")).json.saved,true);
  assert.equal((await saveStudy("material",otherStudentId,"save")).status,404);
  const playback =
    "/api/portal/training-library/" + adultId + "/materials/" + librarySztId + "/progress/" + libraryMediaId;
  assert.equal((await portalCall(student, playback, "POST", { seconds: 9 })).status, 201);
  assert.equal((await portal()).technical.find((p) => p.id === id).items[0].result, "Em desenvolvimento");
  await withSchool((db) =>
    db.query("UPDATE platform.enrollment_classes SET ended_at=now() WHERE organization_id=$1 AND class_id=$2", [
      org,
      kravClassId,
    ]),
  );
  assert(!(await portal()).plans.some((x) => x.id === id));
  await withSchool((db) =>
    db.query("UPDATE platform.enrollment_classes SET ended_at=null WHERE organization_id=$1 AND class_id=$2", [
      org,
      kravClassId,
    ]),
  );
  const changeMaterial = async (action, revision) =>
    adminCall(page, base + "/training-library/materials/" + libraryKravId + "/" + action, "POST", { revision });
  assert.equal((await changeMaterial("unpublish", 1)).status, 201);
  assert.equal((await saveStudy("material",libraryKravId,"visit")).status,404);
  assert.equal((await interact("read")).status,404);
  const revoked = (await portal()).plans.find((p) => p.id === id).modules[1].items[0];
  assert(!revoked.available && !revoked.ref && !revoked.title);
  assert.equal((await changeMaterial("publish", 2)).status, 201);
  assert((await portalCall(student, prefix + adultId + "/assessment", "POST", input)).status >= 400);
  const guardian = await account(
    [minorId, siblingId].map((studentId) => ({
      kind: "guardian",
      studentId,
      guardianId,
      personalAccess: false,
      academicAccess: true,
      financialAccess: false,
      childAccountAuthorized: false,
      relationshipVerified: true,
    })),
    guardianEmail,
    guardianPassword,
  );
  assert.deepEqual(
    (await portal(guardian, minorId)).plans.map((x) => x.id),
    [child],
  );
  const childCard=()=>portalCall(guardian,"/api/portal/dependents/"+minorId+"/card");
  assert.match((await childCard()).json.portrait,/^data:image.webp/);
  assert.equal((await portrait(minorId,{action:"revoke",revision:1})).status,200);
  assert(!("portrait" in (await childCard()).json));
  await guardian.goto(publicOrigin+"/portal/");
  await guardian.getByText("Resumo acadêmico",{exact:true}).first().click();
  await guardian.getByText(/chamadas no mês|Sem chamadas neste mês/).first().waitFor();
  await guardian.setViewportSize({width:390,height:850});
  await guardian.getByText("Resumo acadêmico",{exact:true}).first().evaluate(e=>e.scrollIntoView({block:"center",behavior:"instant"}));
  await shot(guardian,"familia",390);
  assert.equal((await portal(guardian, siblingId)).plans.length, 0);
  assert.equal((await portalCall(guardian, prefix + adultId)).status, 404);
  assert.equal(
    (await portalCall(guardian, prefix + minorId + "/" + child + "/" + text.id, "POST", {})).status,
    403,
  );
  console.info("19C access OK");
  async function shot(client, name, w) {
    await client.setViewportSize({ width: w, height: w === 390 ? 850 : 1000 });
    await client.waitForTimeout(300);
    assert(
      await client.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      name + " overflow " + w,
    );
    if (process.env.CURRICULUM_SHOTS)
      await client.screenshot({
        path: process.env.CURRICULUM_SHOTS + "/" + name + "-" + w + ".png",
        animations: "disabled",
        style: "astro-dev-toolbar{display:none!important}",
      });
  }
  const adminUrl = adminOrigin + "/martial-arts/curricula";
  page.setDefaultTimeout(9000);
  await page.goto(adminUrl);
  await page.getByRole("button", { name: "Novo currículo" }).waitFor();
  await shot(page, "curriculos", 1440);
  await page.getByRole("button", { name: "Novo currículo" }).click();
  const drawer = page.getByRole("dialog");
  await drawer.getByRole("textbox", { name: "Título", exact: true }).fill("Rascunho de teste");
  await drawer.getByRole("combobox", { name: "Modalidade" }).selectOption(disciplineId);
  await drawer.getByRole("combobox", { name: "Graduação oficial" }).selectOption(kravLevelCurrentId);
  await drawer.getByRole("button", { name: "Adicionar módulo" }).click();
  await drawer.getByRole("textbox", { name: "Nome do módulo" }).fill("Exemplo sintético");
  await drawer.getByRole("button", { name: "Adicionar conteúdo" }).click();
  await drawer.getByRole("combobox", { name: "Conteúdo", exact: true }).selectOption(libraryKravId);
  await shot(page, "editor", 390);
  await drawer.getByRole("button", { name: "Salvar rascunho" }).click();
  await drawer.waitFor({ state: "hidden" });
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.getByRole("tab", { name: "Avaliação técnica" }).click();
  await page.getByRole("combobox", { name: "Avaliar", exact: true }).selectOption("tech");
  await page.getByRole("combobox", { name: "Turma", exact: true }).selectOption(kravClassId);
  await page.getByRole("combobox", { name: "Currículo", exact: true }).selectOption(id);
  await page.getByRole("combobox", { name: "Resultado", exact: true }).selectOption("Domínio confirmado");
  await shot(page, "turma", 768);
  await shot(page, "turma", 390);
  await page.setViewportSize({ width: 1440, height: 950 });
  await page.getByRole("button", { name: /Salvar e compartilhar/ }).click();
  await page.getByText("Avaliações registradas e compartilhadas.").waitFor();
  const updated = await api("/assessment");
  assert.equal(updated.history.filter((r) => r.enrollment === person.id).length, 2);
  assert.equal(updated.history[0].result, "Domínio confirmado");
  const prep = (await api("/assessment/preparation")).people.find((x) => x.id === person.id);
  assert.equal(prep.exams.length, 1);
  assert.equal(prep.tenure.status, "ready");
  assert(!prep.released);
  assert.deepEqual(await api("/assessment/study/" + person.id), { total: 1, done: 1 });
  await page.getByRole("tab", { name: "Preparação para exames" }).click();
  await page.getByRole("combobox", { name: "Situação", exact: true }).selectOption("done");
  await page.getByRole("button", { name: "Ver consulta de materiais" }).click();
  await page.getByText("1 de 1 obrigatório consultado").waitFor();
  await page.getByRole("button", { name: "Liberar para exame" }).click();
  await page.getByRole("button", { name: "Revogar liberação" }).waitFor();
  for (const w of [390, 768, 1440]) await shot(page, "exames", w);
  await page
    .getByRole("button", { name: /Usar tema/ })
    .first()
    .click();
  for (const w of [1440, 768, 390]) await shot(page, "exames-alternativo", w);
  const studentUrl = publicOrigin + "/portal/alunos/" + adultId + "/progresso/";
  await student.goto(publicOrigin+"/portal/");
  await student.locator(".portal-welcome").waitFor();
  await shot(student,"inicio",1440);
  await shot(student,"inicio",390);
  await student.getByText("Sugestões e pesquisas",{exact:true}).click();
  await student.getByText("Enviar à escola",{exact:true}).waitFor();
  const guide=student.locator("article").filter({hasText:"Primeiros passos"});
  await guide.getByText("Continuar",{exact:true}).click();
  await student.reload();
  await guide.getByText(/2 de 3/).waitFor();
  await guide.getByText("Continuar",{exact:true}).click();
  await guide.getByText("Concluir").click();
  await student.reload();
  await student.locator(".portal-welcome").waitFor();
  await student.waitForFunction(()=>Object.keys(localStorage).some(k=>k.startsWith("portal.welcome.")&&localStorage[k]==="3"));
  await guide.waitFor({state:"hidden"});
  await student.goto(publicOrigin+"/portal/alunos/"+adultId+"/conquistas/");
  const review=student.locator("section.portal-card").filter({hasText:"Retrospectiva marcial"});
  const year=await review.locator("select").inputValue();
  const download=student.waitForEvent("download");
  await review.getByText("Salvar resumo individual").click();
  const file=await download;
  assert.equal(file.suggestedFilename(),"retrospectiva-"+year+".txt");
  let summary="";
  for await(const chunk of await file.createReadStream())summary+=chunk.toString();
  assert(summary.startsWith("Retrospectiva · "+year+"\n"));
  for(const row of await review.locator(".portal-grid div").allTextContents()){
    const [total,...label]=row.trim().split(" ");
    assert(summary.includes(label.join(" ")+" · "+total));
  }
  console.log("20A/C welcome and review OK");
  if(process.env.CHAPTER_TEST==="1"){
    await student.goto(publicOrigin+"/portal/alunos/"+adultId+"/biblioteca/?material="+librarySztId);
    await student.waitForFunction(()=>document.querySelectorAll("dialog video").length===2&&Array.from(document.querySelectorAll("dialog video")).every(v=>v.readyState>=1));
    const videos=student.locator("dialog video");
    assert.equal(await videos.first().evaluate(v=>Math.round(v.currentTime)),9);
    await student.getByRole("button",{name:/Primeiro trecho/}).click();
    await student.getByRole("button",{name:/Segundo trecho/}).click();
    await student.waitForFunction(()=>Array.from(document.querySelectorAll("dialog video")).every((v,i)=>!v.seeking&&Math.round(v.currentTime)===[2,5][i]));
    await student.getByLabel("Velocidade").first().selectOption("1.5");
    assert.equal(await videos.first().evaluate(v=>v.playbackRate),1.5);
    console.log("20A chapters and resume OK");
  }
  await student.goto(studentUrl + "?aba=curriculo");
  await student.locator(".curr-item").first().waitFor();
  await student.getByRole("combobox", { name: "Trilha", exact: true }).selectOption(id);
  for (const w of [1440, 768, 390]) await shot(student, "trilha", w);
  await student.locator(".portal-theme-toggle").first().click();
  for (const w of [390, 768, 1440]) await shot(student, "trilha-alternativa", w);
  await student.locator(".curr-item").last().scrollIntoViewIfNeeded();
  await shot(student, "modulos", 1440);
  await student.setViewportSize({ width: 390, height: 850 });
  await student.locator(".grade-tabs a").first().click();
  await student.getByRole("heading", { name: "Domínio técnico" }).waitFor();
  assert(!(await student.locator("body").innerText()).includes(input.internal));
  await student.getByText(input.feedback).first().waitFor();
  await student.getByRole("heading", { name: "Domínio técnico" }).scrollIntoViewIfNeeded();
  await shot(student, "evolucao", 768);
  await transition(version.id, 1, "publish");
  assert(!(await portal()).plans.some((p) => p.id === id));
  await transition(version.id, 2, "withdraw");
  assert(!(await portal()).plans.some((p) => p.id === version.id));
  assert.equal((await portalCall(student, prefix + adultId + "/" + id + "/" + item.id, "POST", {})).status, 404);
  await transition(id, 4, "archive");
  const archived = await api("/assessment/history/" + id);
  assert.equal(archived.length, 2);
  assert(archived[0].correction);
  assert.equal(archived[0].internal, input.internal);
  const examStatus = await api("/assessment/preparation");
  assert(examStatus.people.find((x) => x.id === person.id).released);
  assert(!examStatus.people.find((x) => x.student === adultId && x.disciplineId === secondDisciplineId).released);
  await student.reload();
  await student.getByText(input.feedback).first().waitFor();
  await withSchool(async (db) => {
    const {
      rows: [row],
    } = await db.query(
      "SELECT level_id FROM platform.progression_current WHERE organization_id=$1 AND student_id=$2 AND discipline_id=$3",
      [org, adultId, disciplineId],
    );
    assert.equal(row.level_id, kravLevelCurrentId);
    assert.equal(
      (
        await db.query("SELECT result FROM platform.exam_participants WHERE organization_id=$1 AND exam_id=$2", [
          org,
          exam,
        ])
      ).rows[0].result,
      "pending",
    );
  });
  console.info("19C assessment, exam and history OK");
}
