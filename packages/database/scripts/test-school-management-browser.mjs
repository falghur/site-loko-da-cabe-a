import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest) throw new Error("Use exclusivamente o cluster isolado de teste.");
const core = settings(domains[0]);
const school = settings(domains[2]);
const origin = "http://admin.localhost:5173";
const api = "http://127.0.0.1:3000";
const [org, otherOrg, manager, restricted, student, discipline, secondDiscipline, minorStudent, contractStudent] = Array.from({ length: 9 }, randomUUID);
const [contractClass, secondContractClass] = Array.from({ length: 2 }, randomUUID);
const contractSlots = Array.from({ length: 6 }, randomUUID);
const password = randomBytes(24).toString("base64url");
const hash = await hashAdminPassword(password);
const browserOrigin = { AUTH_SECRET: randomBytes(32).toString("base64url"), ADMIN_AUTH_BRIDGE_KEY: randomBytes(32).toString("base64url"), ADMIN_AUTH_ORIGIN: origin };
const screenshotDir = process.env.ADMIN_SCREENSHOT_DIR;
const schoolToday = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const monthOffset = (date, months) => { const value = new Date(`${date.slice(0,7)}-01T12:00:00Z`); value.setUTCMonth(value.getUTCMonth()+months); return value.toISOString().slice(0,10); };
const dateOffset = (date, days) => { const value = new Date(`${date}T12:00:00Z`); value.setUTCDate(value.getUTCDate()+days); return value.toISOString().slice(0,10); };
const previousWeekday = (date, weekday) => { const value = new Date(`${date}T12:00:00Z`); const distance=(value.getUTCDay()-weekday+7)%7||7; return dateOffset(date,-distance); };

async function use(target, work) {
  const client = connect(target.database, target.migrator, required(`PLATFORM_${target === core ? "CORE" : "MARTIAL_ARTS"}_MIGRATOR_PASSWORD`));
  return withClient(client, async (db) => { await verifyTarget(db, target.database); return work(db); });
}

await use(core, async (db) => {
  const roles = [`store_smoke_${org}`, `martial_arts_instructor_smoke_${org}`];
  await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Escola fictícia de teste','martial_arts')", [org]);
  await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Outra escola sintética','martial_arts')", [otherOrg]);
  for (const [index, id] of [manager, restricted].entries()) {
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [roles[index]]);
    const permissions = ["students.read", ...(index ? ["attendance.assigned.read", "attendance.assigned.manage"] : ["enrollments.read","enrollments.manage","classes.read","classes.manage","attendance.read","attendance.manage","charges.manage","charges.read","payments.read","payments.manage","plans.read","plans.manage",
      "disciplines.read","instructors.read","graduation.read","graduation.manage","exams.read","exams.manage",
      "settings.read","inquiries.read","inquiries.manage","assessments.configure","assessments.manage","assessments.review"])]
      .map(key => `martial_arts.${key}`);
    await db.query("INSERT INTO platform.role_permissions SELECT $1, unnest($2::text[])", [roles[index], permissions]);
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,'Operador de teste',$2,$3)", [id, `${id}@example.test`, hash]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [id, org, roles[index]]);
  }
});
await use(school, async db => {
  await db.query("INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES ($1,$2,'Aluno sintético','2000-01-01'),($1,$3,'Aluno menor sintético','2015-01-01'),($1,$4,'Aluno contrato sintético','2000-01-01')", [org, student, minorStudent, contractStudent]);
});

const publicOrigin = 'http://localhost:4322';
const inquiryId = randomUUID();
const examId = randomUUID();
const publicEnv = {
  MARTIAL_ARTS_ASSESSMENT_KEYS: JSON.stringify({ synthetic: randomBytes(32).toString('base64url') }),
  MARTIAL_ARTS_ASSESSMENT_ACTIVE_KEY: 'synthetic',
  AUTH_BRIDGE_KEY: randomBytes(32).toString('base64url'), MARTIAL_ARTS_APP_ORIGIN: publicOrigin,
  MARTIAL_ARTS_PUBLIC_API_ORIGIN: api, MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID: org,
};
await use(school, async db => {
  await db.query("INSERT INTO platform.school_settings (organization_id,name,published,updated_by) VALUES ($1,'Escola sintética',true,$2)", [org, manager]);
  await db.query("INSERT INTO platform.disciplines (organization_id,id,slug,name,published) VALUES ($1,$2,'modalidade-sintetica','Modalidade sintética',true)", [org, discipline]);
  await db.query("INSERT INTO platform.disciplines (organization_id,id,slug,name,published) VALUES ($1,$2,'modalidade-sintetica-dois','Modalidade sintética dois',true)", [org, secondDiscipline]);
  await db.query("INSERT INTO platform.enrollments(organization_id,student_id,discipline_id,start_date,status) VALUES ($1,$2,$3,'2026-01-01','active')", [org,student,discipline]);
  await db.query(`INSERT INTO platform.classes(organization_id,id,discipline_id,name,min_age,max_age,capacity,location,active)
    VALUES ($1,$2,$3,'Turma de contrato SZT',18,80,30,'Sala sintética',true),($1,$4,$5,'Turma de contrato KMB',18,80,30,'Sala sintética',true)`,
    [org,contractClass,discipline,secondContractClass,secondDiscipline]);
  const weekly = [
    [contractClass,1,'09:00','10:00'],[contractClass,3,'09:00','10:00'],[contractClass,6,'09:00','10:00'],
    [secondContractClass,2,'09:00','10:00'],[secondContractClass,4,'09:00','10:00'],[secondContractClass,6,'10:00','11:00'],
  ];
  for (let index=0;index<weekly.length;index++) await db.query(
    "INSERT INTO platform.class_weekly_sessions(organization_id,id,class_id,weekday,starts_at,ends_at) VALUES ($1,$2,$3,$4,$5,$6)",
    [org,contractSlots[index],...weekly[index]]);

  await db.query("INSERT INTO platform.progression_levels(organization_id,discipline_id,name,display_order) VALUES ($1,$2,'Nível inicial sintético',0),($1,$2,'Nível seguinte sintético',1)",[org,discipline]);
  await db.query("INSERT INTO platform.graduation_exams(organization_id,id,discipline_id,exam_date) VALUES ($1,$2,$3,'2026-11-01')",[org,examId,discipline]);
  await db.query("INSERT INTO platform.exam_participants(organization_id,exam_id,student_id,result) VALUES ($1,$2,$3,'approved')",[org,examId,student]);
  await db.query("INSERT INTO platform.experimental_inquiries(organization_id,id,name,phone,status,discipline_id,submission_key) VALUES ($1,$2,'Visitante sintético','+5542999999900','attended',$3,$4)",[org,inquiryId,discipline,randomUUID()]);

});
const children = [
  spawn(process.execPath, ['node_modules/astro/bin/astro.mjs', 'dev', '--host', '127.0.0.1', '--port', '4322'],
    { cwd: '/workspace/apps/martial-arts-web', env: { ...process.env, ...publicEnv }, stdio: 'ignore' }),
  spawn(process.execPath, ["--import","tsx","src/main.ts"], { cwd: "/workspace/apps/api", env: {...process.env,...browserOrigin,...publicEnv,NODE_ENV:"test"}, stdio:["ignore","ignore","inherit"] }),
  spawn(process.execPath, ["node_modules/vite/bin/vite.js"], { cwd: "/workspace/apps/admin", env:{...process.env,...browserOrigin,ADMIN_AUTH_API_TARGET:api},stdio:"ignore" }),
];
async function ready(url) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if ((await fetch(url,{signal:AbortSignal.timeout(1500)}).catch(()=>null))?.ok) return;
    await new Promise((resolve)=>setTimeout(resolve,125));
  }
  throw Error(`Serviço de teste indisponível: ${url}`);
}
const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
let browser;
try {
  await Promise.all([ready(api+"/health/ready"),ready(origin+"/login"),ready(publicOrigin+"/loja/")]);
  if (screenshotDir) await mkdir(screenshotDir,{recursive:true});
  browser = await chromium.launch({executablePath:"/usr/bin/chromium",args:["--no-sandbox"]});
  async function login(id) {
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    await page.goto(origin);
    await page.getByLabel("E-mail").fill(`${id}@example.test`);
    await page.getByLabel("Senha").fill(password);
    await page.getByRole("button",{name:"Entrar",exact:true}).click();
    await page.getByRole("navigation",{name:"Navegação principal"}).getByRole("link",{name:"Alunos",exact:true}).waitFor();
    return page;
  }
  async function capture(page, name) {
    if (screenshotDir) await page.screenshot({fullPage:true,path:`${screenshotDir}/${name}.png`});
  }
  const page = await login(manager);
  const go = async path => { await page.goto(origin + '/martial-arts/' + path); };
  const button = name => page.getByRole('button', { name, exact: true });
  const dialog = () => page.getByRole('dialog');
  const planRow = name => page.getByRole('row').filter({ has: page.getByText(name, { exact: true }) });
  await go('plans');
  const createPlan = async ({ name, price, audience, status, available, allowances }) => {
    await button('Criar plano').click();
    await dialog().getByLabel('Nome', { exact: true }).fill(name);
    await dialog().getByLabel('Preço mensal (R$)', { exact: true }).fill(price);
    await dialog().getByLabel('Público-alvo').selectOption(audience);
    await dialog().getByLabel('Situação').selectOption(status);
    for (const [disciplineName, lessons] of allowances) {
      await dialog().getByLabel(disciplineName, { exact: true }).check();
      await dialog().getByLabel(`Aulas por semana — ${disciplineName}`, { exact: true }).fill(String(lessons));
    }
    if (available) await dialog().getByLabel('Disponível para novas matrículas').check();
    await dialog().getByRole('button', { name: 'Salvar plano' }).click();
    await dialog().getByText('Plano salvo.').waitFor();
    await page.keyboard.press('Escape');
  };
  await createPlan({ name: 'Plano sintético', price: '120,00', audience: 'adult', status: 'active', available: true,
    allowances: [['Modalidade sintética', 2]] });
  await createPlan({ name: 'Plano combinado sintético', price: '240,00', audience: 'children', status: 'draft', available: false,
    allowances: [['Modalidade sintética', 1], ['Modalidade sintética dois', 2]] });
  await createPlan({ name: 'Plano infantil sintético', price: '80,00', audience: 'children', status: 'active', available: true,
    allowances: [['Modalidade sintética', 1]] });
  await createPlan({ name: 'Contrato combinado de teste', price: '240,00', audience: 'both', status: 'active', available: true,
    allowances: [['Modalidade sintética', 3], ['Modalidade sintética dois', 3]] });
  const plansBefore = await page.evaluate(async org => (await (await fetch(`/admin/martial-arts/${org}/plans?status=all`)).json()).items, org);
  const adultPlan = plansBefore.find(item => item.name === 'Plano sintético');
  const combinedPlan = plansBefore.find(item => item.name === 'Plano combinado sintético');
  const childPlan = plansBefore.find(item => item.name === 'Plano infantil sintético');
  const agreementPlan = plansBefore.find(item => item.name === 'Contrato combinado de teste');
  assert.equal(combinedPlan.modalities.length, 2);
  assert.deepEqual(combinedPlan.modalities.map(item => item.weeklyLessons).sort(), [1, 2]);
  assert.equal(combinedPlan.status, 'draft');
  assert.equal(combinedPlan.availableForEnrollment, false);
  assert.equal(agreementPlan.modalities.length, 2);
  assert.deepEqual(agreementPlan.modalities.map(item => item.weeklyLessons).sort(), [3, 3]);
  const identity = await page.evaluate(async () => (await (await fetch('/auth/me')).json()));
  const invalidPlanStatus = await page.evaluate(async ({ org, csrf, discipline }) => (await fetch(`/admin/martial-arts/${org}/plans`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify({ revision: 0, name: 'Plano inválido', description: '', priceCents: 10000,
      intervalMonths: 1, audience: 'adult', status: 'draft', availableForEnrollment: true,
      modalities: [{ disciplineId: discipline, weeklyLessons: 1 }] }),
  })).status, { org, csrf: identity.csrf, discipline });
  assert.equal(invalidPlanStatus, 400, 'A API rejeita rascunho marcado como disponível.');
  const invalidPlanModalities = await page.evaluate(async ({ org, csrf }) => (await fetch(`/admin/martial-arts/${org}/plans`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify({ revision: 0, name: 'Plano sem modalidade', description: '', priceCents: 10000,
      intervalMonths: 1, audience: 'adult', status: 'draft', availableForEnrollment: false, modalities: [] }),
  })).status, { org, csrf: identity.csrf });
  assert.equal(invalidPlanModalities, 400, 'A API exige pelo menos uma modalidade e um limite semanal.');
  const contractOptionsResponse = await page.evaluate(async ({ org, studentId }) => {
    const response = await fetch(`/admin/martial-arts/${org}/enrollments/agreements/options?studentId=${studentId}`);
    return { status: response.status, body: await response.text() };
  }, { org, studentId: contractStudent });
  assert.equal(contractOptionsResponse.status, 200, `A consulta das opções do contrato falhou: ${contractOptionsResponse.body.slice(0, 500)}`);
  const contractOptions = JSON.parse(contractOptionsResponse.body);
  const agreementBody = { studentId: contractStudent, planId: agreementPlan.id, planRevision: agreementPlan.revision,
    agreedCents: 24000, priceOverrideReason: null, startsOn: schoolToday, dueDay: 10, replacesStudentPlan: null,
    modalities: agreementPlan.modalities.map(modality => ({ disciplineId: modality.disciplineId, enrollmentId: null, enrollmentRevision: null,
      slots: contractOptions.slots.filter(slot => slot.disciplineId === modality.disciplineId).slice(0, modality.weeklyLessons)
        .map(slot => ({ weeklySessionId: slot.weeklySessionId, classRevision: slot.classRevision })) })) };
  const invalidSchedule = await page.evaluate(async ({ org, csrf, body }) => {
    body.modalities[0].slots.pop();
    const response = await fetch(`/admin/martial-arts/${org}/enrollments/agreements`, { method:'POST',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrf}, body:JSON.stringify(body) });
    return response.status;
  }, { org, csrf: identity.csrf, body: structuredClone(agreementBody) });
  assert.equal(invalidSchedule,409,'A API exige exatamente os limites semanais contratados.');
  const adultModality = adultPlan.modalities[0];
  const invalidAudience = await page.evaluate(async ({ org, csrf, studentId, plan, slots, startsOn }) => {
    const response = await fetch(`/admin/martial-arts/${org}/enrollments/agreements`, { method:'POST',
      headers:{'Content-Type':'application/json','X-CSRF-Token':csrf}, body:JSON.stringify({studentId,planId:plan.id,planRevision:plan.revision,
        agreedCents:Number(plan.priceCents),priceOverrideReason:null,startsOn,dueDay:10,replacesStudentPlan:null,
        modalities:[{disciplineId:plan.modalities[0].disciplineId,enrollmentId:null,enrollmentRevision:null,slots}]} )});
    return response.status;
  }, { org, csrf: identity.csrf, studentId: minorStudent, plan: adultPlan, startsOn:schoolToday,
    slots: contractOptions.slots.filter(slot=>slot.disciplineId===adultModality.disciplineId).slice(0,adultModality.weeklyLessons).map(slot=>({weeklySessionId:slot.weeklySessionId,classRevision:slot.classRevision})) });
  assert.equal(invalidAudience,409,'Plano adulto não pode gerar contrato para menor.');
  const crossOrg = await page.evaluate(async otherOrg => (await fetch(`/admin/martial-arts/${otherOrg}/plans`)).status, otherOrg);
  assert.equal(crossOrg, 403, 'O filtro de planos respeita a organização autorizada.');
  await page.getByLabel('Tipo').selectOption('combined');
  await page.getByLabel('Público-alvo').selectOption('children');
  await page.getByLabel('Situação').selectOption('draft');
  await page.getByRole('row', { name: /Plano combinado sintético/ }).waitFor();
  assert.equal(await page.getByRole('row', { name: /Plano infantil sintético/ }).count(), 0);
  await page.getByLabel('Tipo').selectOption('all');
  await page.getByLabel('Público-alvo').selectOption('all');
  await page.getByLabel('Situação').selectOption('all');

  const assignPlan = (studentId, planId) => page.evaluate(async ({ org, csrf, studentId, planId, startsOn }) => (await fetch(`/admin/martial-arts/${org}/student-plans`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
    body: JSON.stringify({ studentId, planId, agreedCents: 8000, startsOn, endsOn: null, dueDay: 10 }),
  })).status, { org, csrf: identity.csrf, studentId, planId, startsOn: schoolToday });
  assert.equal(await assignPlan(student, childPlan.id), 409, 'Plano infantil não pode ser atribuído a adulto.');
  assert.equal(await assignPlan(minorStudent, childPlan.id), 201, 'Plano infantil pode ser atribuído a aluno menor.');

  await go('enrollments');
  await button('Novo contrato').click();
  await dialog().locator('select').first().selectOption({ label:'Aluno contrato sintético' });
  await dialog().getByLabel('Plano comercial').selectOption(agreementPlan.id);
  await dialog().getByLabel('Data de início').fill(schoolToday);
  await dialog().getByRole('checkbox').nth(0).check();
  await dialog().getByRole('checkbox').nth(1).check();
  await dialog().getByRole('checkbox').nth(2).check();
  await dialog().getByRole('checkbox').nth(3).check();
  await dialog().getByRole('checkbox').nth(4).check();
  await dialog().getByRole('checkbox').nth(5).check();
  await dialog().getByRole('button', { name:'Salvar contrato e matrículas' }).click();
  await dialog().waitFor({ state:'hidden', timeout:10000 });

  let agreementAssignments = await page.evaluate(async ({org,studentId}) => (await (await fetch(`/admin/martial-arts/${org}/student-plans?studentId=${studentId}`)).json()).items, {org,studentId:contractStudent});
  assert.equal(agreementAssignments.length,1,'Um plano combinado cria uma única atribuição financeira.');
  const initialAgreement=agreementAssignments[0];
  const initialSchedule = await use(school, async db => (await db.query(`SELECT count(DISTINCT m.discipline_id)::int AS modalities,
      count(DISTINCT link.enrollment_id)::int AS enrollments,count(DISTINCT slot.weekly_session_id)::int AS slots,
      count(DISTINCT slot.discipline_id) FILTER (WHERE slot.weekday=6)::int AS saturday_modalities
    FROM platform.student_plan_modalities m
    JOIN platform.student_plan_enrollments link ON link.organization_id=m.organization_id AND link.student_plan_id=m.student_plan_id AND link.discipline_id=m.discipline_id
    JOIN platform.student_plan_class_slots slot ON slot.organization_id=m.organization_id AND slot.student_plan_id=m.student_plan_id AND slot.discipline_id=m.discipline_id
    WHERE m.organization_id=$1 AND m.student_plan_id=$2`,[org,initialAgreement.id])).rows[0]);
  assert.deepEqual(initialSchedule,{modalities:2,enrollments:2,slots:6,saturday_modalities:2},'As modalidades têm matrículas independentes e cada horário de sábado conta dentro da própria modalidade.');

  const familyGroup= randomUUID();
  await use(school, async db => {
    await db.query(`INSERT INTO platform.family_groups(organization_id,id,name,discount_enabled,discount_percent,discount_scope,primary_student_id,minimum_eligible_students)
      VALUES ($1,$2,'Família sintética',true,10,'all_members',$3,2)`,[org,familyGroup,contractStudent]);
    await db.query(`INSERT INTO platform.family_group_members(organization_id,family_group_id,student_id) VALUES ($1,$2,$3),($1,$2,$4)`,[org,familyGroup,contractStudent,minorStudent]);
  });
  const chargePeriod=monthOffset(schoolToday,1);
  const generateCharge=(studentPlanId,periodStart=chargePeriod)=>page.evaluate(async ({org,csrf,studentPlanId,periodStart})=>{
    const response=await fetch(`/admin/martial-arts/${org}/charges/generate`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},
      body:JSON.stringify({studentPlanId,periodStart,discountCents:0,discountReason:null})});
    return {status:response.status,body:await response.json()};
  },{org,csrf:identity.csrf,studentPlanId,periodStart});
  const firstCharge=await generateCharge(initialAgreement.id);
  assert.equal(firstCharge.status,201);
  assert.equal(firstCharge.body.created,true);
  const duplicateCharge=await generateCharge(initialAgreement.id);
  assert.equal(duplicateCharge.body.created,false,'A repetição do mesmo período não cria outra cobrança.');
  const charged = await use(school, async db => (await db.query(`SELECT count(*)::int AS count,min(original_cents)::text AS original,
      min(discount_cents)::text AS discount,min(discount_snapshot->>'eligibleStudents') AS family_students
    FROM platform.charges WHERE organization_id=$1 AND student_plan_id=$2 AND kind='recurring' AND period_start=$3`,[org,initialAgreement.id,chargePeriod])).rows[0]);
  assert.deepEqual(charged,{count:1,original:'24000',discount:'2400',family_students:'2'},'Uma combinação 3+3 gera uma cobrança de R$ 240 e a família conta pessoas, não modalidades.');

  const saturday=previousWeekday(schoolToday,6);
  const selectedSaturday=contractOptions.slots.find(slot=>slot.disciplineId===discipline&&slot.weekday===6);
  assert.ok(selectedSaturday,'A primeira modalidade possui um horário de sábado configurado.');
  await use(school, async db=>{
    await db.query("UPDATE platform.student_plans SET starts_on=$2 WHERE organization_id=$1 AND id=$3",[org,saturday,initialAgreement.id]);
    await db.query(`UPDATE platform.enrollments e SET start_date=$3 FROM platform.student_plan_enrollments link
      WHERE link.organization_id=$1 AND link.student_plan_id=$2 AND e.organization_id=link.organization_id AND e.id=link.enrollment_id`,[org,initialAgreement.id,saturday]);
    await db.query(`UPDATE platform.enrollment_status_history h SET effective_at=($3::date::timestamp AT TIME ZONE 'America/Sao_Paulo')
      FROM platform.student_plan_enrollments link WHERE link.organization_id=$1 AND link.student_plan_id=$2
        AND h.organization_id=link.organization_id AND h.enrollment_id=link.enrollment_id AND h.status='active'`,[org,initialAgreement.id,saturday]);
    await db.query(`UPDATE platform.enrollment_classes ec SET started_at=($3::date::timestamp AT TIME ZONE 'America/Sao_Paulo')
      FROM platform.student_plan_enrollments link WHERE link.organization_id=$1 AND link.student_plan_id=$2
        AND ec.organization_id=link.organization_id AND ec.enrollment_id=link.enrollment_id`,[org,initialAgreement.id,saturday]);
  });
  const createSession=async input=>page.evaluate(async ({org,csrf,input})=>{
    const response=await fetch(`/admin/martial-arts/${org}/sessions`,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(input)});
    return {status:response.status,body:await response.json()};
  },{org,csrf:identity.csrf,input});
  const missedSession=await createSession({classId:contractClass,date:saturday,startsAt:selectedSaturday.startsAt,endsAt:selectedSaturday.endsAt,status:'scheduled',substituteInstructorId:null,note:null,revision:0,sourceWeeklySessionId:selectedSaturday.weeklySessionId,occurrenceDate:saturday});
  assert.equal(missedSession.status,201);
  const markAttendance=(sessionId,creditKind,replacesSessionId,status)=>page.evaluate(async ({org,csrf,sessionId,studentId,creditKind,replacesSessionId,status})=>{
    const response=await fetch(`/admin/martial-arts/${org}/sessions/${sessionId}/attendance`,{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},
      body:JSON.stringify({studentId,status,revision:0,creditKind,replacesSessionId})});return response.status;
  },{org,csrf:identity.csrf,sessionId,studentId:contractStudent,creditKind,replacesSessionId,status});
  assert.equal(await markAttendance(missedSession.body.id,'regular',null,'absent'),200);
  const replacementSession=await createSession({classId:contractClass,date:schoolToday,startsAt:'00:00',endsAt:'01:00',status:'scheduled',substituteInstructorId:null,note:'Reposição sintética.',revision:0});
  assert.equal(replacementSession.status,201);
  assert.equal(await markAttendance(replacementSession.body.id,'replacement',missedSession.body.id,'present'),200);
  const historyRange={from:saturday,to:schoolToday};
  const attendanceSummary=await page.evaluate(async ({org,studentId,range})=>{
    const response=await fetch(`/admin/martial-arts/${org}/students/${studentId}/attendance?${new URLSearchParams(range)}`);return {status:response.status,body:await response.json()};
  },{org,studentId:contractStudent,range:historyRange});
  assert.equal(attendanceSummary.status,200);
  assert.deepEqual(attendanceSummary.body.summary,{counted:1,present:1,percentage:100},'A reposição conta pela falta original uma vez.');
  const classHistoryResult=await page.evaluate(async ({org,classId,range})=>{
    const response=await fetch(`/admin/martial-arts/${org}/classes/${classId}/attendance/history?${new URLSearchParams(range)}`);return {status:response.status,body:await response.json()};
  },{org,classId:contractClass,range:historyRange});
  assert.equal(classHistoryResult.status,200);
  assert.equal(classHistoryResult.body.summary.present,1,'Histórico da turma atribui a reposição à obrigação original.');
  assert.equal(classHistoryResult.body.summary.absent,0);
  const extraSession=await createSession({classId:contractClass,date:schoolToday,startsAt:'01:00',endsAt:'02:00',status:'scheduled',substituteInstructorId:null,note:'Aula extra sintética.',revision:0});
  assert.equal(extraSession.status,201);
  const extraRoster = await page.evaluate(async ({ org, id }) =>
    (await fetch(`/admin/martial-arts/${org}/sessions/${id}/attendance`)).json(),
    { org, id: extraSession.body.id });
  assert.equal(extraRoster.students.find(student => student.id === contractStudent)?.expected, false);
  assert.equal(await markAttendance(extraSession.body.id,'regular',null,'absent'),409);
  assert.equal(await markAttendance(extraSession.body.id,'extra',null,'present'),200);
  const afterExtra=await page.evaluate(async ({org,studentId,range})=>(await (await fetch(`/admin/martial-arts/${org}/students/${studentId}/attendance?${new URLSearchParams(range)}`)).json()),{org,studentId:contractStudent,range:historyRange});
  assert.deepEqual(afterExtra.summary,attendanceSummary.body.summary,'Aula extra não altera percentual nem denominador.');

  await go('enrollments');
  await button('Novo contrato').click();
  await dialog().locator('select').first().selectOption({label:'Aluno contrato sintético'});
  await dialog().getByLabel('Plano comercial').selectOption(agreementPlan.id);
  await dialog().getByLabel('Data de início').fill(monthOffset(chargePeriod,1));
  await dialog().getByLabel('Contrato a substituir (opcional)').selectOption(initialAgreement.id);
  await dialog().getByLabel('Tratamento do ciclo').selectOption('scheduled');
  await dialog().getByLabel('Justificativa',{exact:true}).fill('Nova vigência de teste');
  const replacementOptions=await page.evaluate(async ({org,studentId})=>(await (await fetch(`/admin/martial-arts/${org}/enrollments/agreements/options?studentId=${studentId}`)).json()),{org,studentId:contractStudent});
  for(let index=0;index<agreementPlan.modalities.length;index++){
    const modality=agreementPlan.modalities[index];
    const enrollment=replacementOptions.enrollments.find(item=>item.disciplineId===modality.disciplineId&&['active','suspended'].includes(item.status));
    assert.ok(enrollment,'A troca futura deve manter uma matrícula identificada por modalidade.');
    await dialog().getByLabel('Matrícula para esta modalidade').nth(index).selectOption(enrollment.id);
  }
  await dialog().getByLabel('Valor mensal acordado (R$)').fill('250,00');
  await dialog().getByLabel('Motivo do valor diferente').fill('Ajuste futuro sintético.');
  for(let index=0;index<6;index++)await dialog().getByRole('checkbox').nth(index).check();
  await dialog().getByRole('button',{name:'Salvar contrato e matrículas'}).click();
  await dialog().waitFor({state:'hidden',timeout:10000});
  agreementAssignments=await page.evaluate(async ({org,studentId})=>(await (await fetch(`/admin/martial-arts/${org}/student-plans?studentId=${studentId}`)).json()).items,{org,studentId:contractStudent});
  assert.equal(agreementAssignments.length,2,'A troca futura mantém os dois acordos no histórico.');
  const futureAgreement=agreementAssignments.find(item=>item.id!==initialAgreement.id);
  const preservedCharge=await use(school,async db=>(await db.query(`SELECT c.original_cents::text AS original,c.discount_cents::text AS discount,sp.agreed_cents::text AS agreed
    FROM platform.charges c JOIN platform.student_plans sp ON sp.organization_id=c.organization_id AND sp.id=c.student_plan_id
    WHERE c.organization_id=$1 AND c.student_plan_id=$2 AND c.period_start=$3`,[org,initialAgreement.id,chargePeriod])).rows[0]);
  assert.deepEqual(preservedCharge,{original:'24000',discount:'2400',agreed:'24000'},'A troca futura não altera preço acordado nem cobrança histórica.');
  const futureCharge=await generateCharge(futureAgreement.id,futureAgreement.startsOn);
  assert.equal(futureCharge.body.created,true);
  assert.equal((await generateCharge(futureAgreement.id,futureAgreement.startsOn)).body.created,false);
  const futurePrice=await use(school,async db=>(await db.query(`SELECT original_cents::text AS original FROM platform.charges
    WHERE organization_id=$1 AND student_plan_id=$2 AND period_start=$3 AND kind='recurring'`,[org,futureAgreement.id,futureAgreement.startsOn])).rows[0]);
  assert.equal(futurePrice.original,'25000','O preço personalizado passa a valer somente no contrato futuro.');

  await go('plans');
  await button('Atribuir plano a aluno').click();
  const studentPicker = dialog().getByRole('combobox', { name: 'Aluno', exact: true });
  await studentPicker.fill('Aluno sintético');
  await dialog().getByRole('option', { name: /Aluno sintético/ }).waitFor();
  await studentPicker.press('ArrowDown');
  await studentPicker.press('Enter');
  const availableOptionLabels = await dialog().locator('select[name=planId] option').allTextContents();
  assert.ok(!availableOptionLabels.includes('Plano combinado sintético'), 'Rascunho combinado não fica disponível para novas matrículas.');
  await dialog().locator('select[name=planId]').selectOption({ label: 'Plano sintético' });
  await dialog().getByLabel('Valor acordado (R$)').fill('100,00');
  await dialog().getByLabel('Início', { exact: true }).fill('2026-01-01');
  await capture(page, 'atribuicao-plano-claro');
  await dialog().getByRole('button', { name: 'Atribuir plano', exact: true }).click();
  await dialog().getByText('Plano atribuído.').waitFor();
  await page.keyboard.press('Escape');
  await button('Gerar cobrança recorrente').click();
  await dialog().getByLabel('Plano atribuído').selectOption({ label: 'Aluno sintético · Plano sintético' });
  await dialog().getByLabel('Período', { exact: true }).fill('2026-02');
  await dialog().getByRole('button', { name: 'Gerar cobrança' }).click();
  await dialog().getByText('Cobrança gerada.').waitFor();
  await page.keyboard.press('Escape');
  await planRow('Plano sintético').getByRole('button', { name: 'Editar plano', exact: true }).click();
  await dialog().getByLabel('Preço mensal (R$)').fill('140,00');
  await dialog().getByLabel('Aulas por semana — Modalidade sintética', { exact: true }).fill('3');
  await dialog().getByRole('button', { name: 'Salvar plano' }).click();
  await page.getByRole('cell', { name: /140,00/ }).waitFor();
  await page.getByRole('cell', { name: /100,00/ }).waitFor();
  await planRow('Plano sintético').getByRole('button', { name: 'Duplicar plano', exact: true }).click();
  await dialog().getByLabel('Nome', { exact: true }).fill('Cópia sintética');
  assert.equal(await dialog().getByLabel('Situação').inputValue(), 'draft', 'Duplicação começa como rascunho.');
  assert.equal(await dialog().getByLabel('Disponível para novas matrículas').isChecked(), false);
  await dialog().getByRole('button', { name: 'Salvar plano' }).click();
  await dialog().getByText('Plano salvo.').waitFor();
  await page.keyboard.press('Escape');
  await planRow('Plano sintético').getByRole('button', { name: 'Arquivar plano', exact: true }).click();
  await dialog().getByRole('button', { name: 'Confirmar arquivar' }).click();
  await page.getByRole('cell', { name: 'Arquivado' }).waitFor();
  await go('finance');
  await page.getByRole('columnheader', { name: 'Responsável pagador' }).waitFor();
  await page.getByRole('row').filter({ hasText: 'Mensalidade' }).getByText(/100,00/).first().waitFor();
  await button('Emitir cobrança avulsa').click();
  const payer = dialog().getByRole('combobox', { name: 'Aluno', exact: true });
  await payer.fill('Aluno sintético');
  await dialog().getByRole('option', { name: /Aluno sintético/ }).click();
  await dialog().getByLabel('Descrição', { exact: true }).fill('Cobrança sintética');
  await dialog().getByLabel('Valor original (R$)').fill('50,00');
  await dialog().getByLabel('Vencimento').fill('2026-12-01');
  await dialog().getByRole('button', { name: 'Emitir cobrança', exact: true }).click();
  await dialog().getByText('Cobrança emitida.').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('row', { name: /Cobrança sintética/ }).getByRole('link', { name: 'Abrir cobrança' }).click();
  await button('Corrigir cobrança').click();
  await dialog().getByLabel('Descrição').fill('Cobrança corrigida sintética');
  await dialog().getByLabel('Justificativa da correção').fill('Correção sintética');
  await dialog().getByRole('button', { name: 'Confirmar correção' }).click();
  await page.getByRole('heading', { name: 'Cobrança corrigida sintética' }).waitFor();
  await button('Duplicar cobrança avulsa').click();
  await dialog().getByLabel('Descrição').fill('Cobrança duplicada sintética');
  await dialog().getByRole('checkbox').check();
  await dialog().getByRole('button', { name: 'Confirmar nova cobrança' }).click();
  await dialog().getByText('Cobrança emitida.').waitFor();
  await page.keyboard.press('Escape');
  await button('Cancelar cobrança').click();
  await dialog().getByLabel('Motivo do cancelamento').fill('Cancelamento sintético');
  await dialog().getByRole('button', { name: 'Confirmar cancelamento' }).click();
  await page.getByText('Cobrança cancelada.', { exact: true }).waitFor();

  await go('graduation');
  const syntheticStudentRow=page.getByRole('row').filter({has:page.locator('td').getByText('Aluno sintético',{exact:true})});
  await syntheticStudentRow.getByRole('cell', { name: 'Sem graduação', exact: true }).waitFor();
  await syntheticStudentRow.getByRole('link', { name: 'Abrir histórico' }).click();
  await page.getByText('Sem graduação inicial registrada.').waitFor();
  await capture(page, 'graduacao-desktop-claro');
  await button('Registrar graduação inicial').click();
  await dialog().locator('select').first().selectOption({ label: 'Nível inicial sintético' });
  await dialog().getByLabel('Data', { exact: false }).fill('2026-01-01');
  await dialog().getByRole('button', { name: 'Confirmar graduação' }).click();
  await page.getByText(/Graduação atual: Nível inicial sintético/).waitFor();
  await go('exams');
  await button('Abrir exame').click();
  await button('Graduação em lote').click();
  await dialog().getByLabel('Novo nível de Aluno sintético').selectOption({ label: 'Nível seguinte sintético' });
  await dialog().getByRole('button', { name: 'Revisar graduações (1)' }).click();
  await capture(page, 'graduacao-lote-previa');
  await dialog().getByRole('button', { name: 'Confirmar graduações' }).click();
  await dialog().getByRole('cell', { name: 'Graduação registrada', exact: true }).waitFor();

  for (const width of [375,768,1024,1440]) {
    await page.setViewportSize({ width, height: 900 });
    await go('finance');
    await page.getByRole('columnheader', { name: 'Responsável pagador' }).waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await capture(page, 'cobrancas-' + width);
  }
  await button('Usar tema escuro').click();
  await page.setViewportSize({ width: 375, height: 900 });
  await capture(page, 'cobrancas-mobile-escuro');
  await page.setViewportSize({ width: 1440, height: 900 });

  await go('settings');
  await button('Editar questionário').click();
  await dialog().getByLabel('Aviso de privacidade').fill('Aviso exclusivo de teste');
  await dialog().getByLabel('Prazo de retenção em dias').fill('30');
  await dialog().getByRole('button', { name: 'Adicionar pergunta' }).click();
  await dialog().getByLabel('Enunciado').fill('Pergunta sintética');
  await dialog().getByRole('button', { name: 'Salvar nova versão' }).click();
  await page.getByText(/Versão 1 · coleta pública desabilitada/).waitFor();
  await button('Habilitar coleta pública').click();
  await dialog().getByRole('checkbox').check();
  await dialog().getByRole('button', { name: 'Confirmar alteração' }).click();
  await page.getByText(/Versão 1 · coleta pública habilitada/).waitFor();
  await go('inquiries/' + inquiryId);
  await button('Gerar link individual').click();
  const link = page.getByLabel('Link individual para enviar ao aluno ou responsável');
  await link.waitFor();
  await page.waitForFunction(() => document.querySelector('input[readonly]')?.value.includes('/avaliacao/'));
  const respondent = await browser.newPage();
  await respondent.goto(await link.inputValue());
  await respondent.getByLabel('Pergunta sintética', { exact: true }).fill('Resposta sintética');
  await respondent.getByLabel('Quem está respondendo?').selectOption('student');
  await respondent.getByRole('checkbox', { name: /Li o aviso/ }).check();
  await respondent.getByRole('button', { name: 'Enviar avaliação' }).click();
  await respondent.getByText('Avaliação recebida pela escola.').waitFor();
  await page.reload();
  await button('Revisar respostas').click();
  await dialog().getByText('Resposta sintética', { exact: true }).waitFor();
  await dialog().getByLabel('Precauções para a atividade').fill('Precaução sintética');
  await dialog().getByRole('button', { name: 'Salvar revisão' }).click();
  await page.getByText(/Versão 1 · Revisada/).waitFor();
  await capture(page, 'avaliacao-revisada-escuro');

  const denied = await login(restricted);
  const response = await denied.evaluate(async ({ org, inquiryId }) =>
    (await fetch(`/admin/martial-arts/${org}/inquiries/${inquiryId}/assessments`)).status, { org, inquiryId });
  assert.equal(response, 403);
  const cross = await page.evaluate(async ({ otherOrg, inquiryId }) =>
    (await fetch(`/admin/martial-arts/${otherOrg}/inquiries/${inquiryId}/assessments`)).status, { otherOrg, inquiryId });
  assert.equal(cross, 403);

  // Exercise the same physical class with three independent weekly allowances.
  await go('plans');
  await createPlan({ name: 'Uma aula semanal', price: '65,00', audience: 'adult', status: 'active', available: true,
    allowances: [['Modalidade sintética', 1]] });
  await createPlan({ name: 'Duas aulas semanais', price: '120,00', audience: 'adult', status: 'active', available: true,
    allowances: [['Modalidade sintética', 2]] });
  const weeklyPlans = await page.evaluate(async org =>
    (await (await fetch(`/admin/martial-arts/${org}/plans?status=all`)).json()).items, org);
  const sharedStudents = [randomUUID(), randomUUID(), randomUUID()];
  await use(school, async db => {
    for (const id of sharedStudents) await db.query(
      "INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES ($1,$2,'Aluno sintético de turma compartilhada','2000-01-01')",
      [org, id]);
  });
  const sharedSlots = contractOptions.slots.filter(slot => slot.classId === contractClass).sort((a,b) => a.weekday-b.weekday);
  assert.deepEqual(sharedSlots.map(slot => slot.weekday), [1,3,6]);
  const selectSlots = slots => slots.map(({weeklySessionId,classRevision}) => ({weeklySessionId,classRevision}));
  for (const [index, name] of ['Uma aula semanal','Duas aulas semanais','Contrato combinado de teste'].entries()) {
    const plan = weeklyPlans.find(item => item.name === name);
    const body = { ...agreementBody, studentId: sharedStudents[index], planId: plan.id, planRevision: plan.revision,
      agreedCents: Number(plan.priceCents), modalities: plan.modalities.map(modality => ({
        disciplineId: modality.disciplineId, enrollmentId: null, enrollmentRevision: null,
        slots: selectSlots(modality.disciplineId === discipline ? sharedSlots.slice(0,index+1)
          : contractOptions.slots.filter(slot => slot.disciplineId === modality.disciplineId).slice(0,modality.weeklyLessons)),
      })) };
    const result = await page.evaluate(async ({ org, csrf, body }) => {
      const response = await fetch(`/admin/martial-arts/${org}/enrollments/agreements`, { method:'POST',
        headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body) });
      return { status:response.status, body:await response.text() };
    }, { org, csrf:identity.csrf, body });
    assert.equal(result.status,201,result.body);
  }
  for (const [index, slot] of sharedSlots.entries()) {
    const date = new Date(schoolToday + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + ((slot.weekday - date.getUTCDay() + 7) % 7 || 7));
    const occurrenceDate = date.toISOString().slice(0,10);
    const lesson = await createSession({classId:contractClass,date:occurrenceDate,startsAt:slot.startsAt,endsAt:slot.endsAt,
      status:'scheduled',substituteInstructorId:null,note:null,revision:0,sourceWeeklySessionId:slot.weeklySessionId,occurrenceDate});
    assert.equal(lesson.status,201,JSON.stringify(lesson.body));
    const roster = await page.evaluate(async ({org,id}) =>
      (await fetch(`/admin/martial-arts/${org}/sessions/${id}/attendance`)).json(), {org,id:lesson.body.id});
    assert.deepEqual(roster.students.filter(row => row.expected && sharedStudents.includes(row.id)).map(row => row.id).sort(),
      sharedStudents.slice(index).sort());
  }

  console.log('Chromium: acordos, horários, frequência, reposições, cobranças, planos, graduação, avaliação e recusa de acesso confirmados.');
} finally {
  await browser?.close();
  for (const child of children) child.kill();
}
