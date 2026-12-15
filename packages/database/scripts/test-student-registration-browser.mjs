import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest) throw new Error("Student registration tests require isolated _test databases.");
const core = settings(domains[0]), school = settings(domains[2]);
const adminOrigin = "http://admin.localhost:5173", publicOrigin = "http://localhost:4322", api = "http://127.0.0.1:3000";
const org = randomUUID(), otherOrg = randomUUID(), manager = randomUUID(), reader = randomUUID();
const disciplineA = randomUUID(), disciplineB = randomUUID(), existingStudent = randomUUID();
const planSingle = randomUUID(), planCombined = randomUUID(), planChildren = randomUUID(), classA = randomUUID(), classB = randomUUID(), slotA = randomUUID(), slotB = randomUUID(), slotA2 = randomUUID();
const password = randomBytes(24).toString("base64url"), passwordHash = await hashAdminPassword(password);
const bridge = randomBytes(32).toString("base64url"), adminBridge = randomBytes(32).toString("base64url"), authSecret = randomBytes(32).toString("base64url");
const workspace = new URL("../../..", import.meta.url).pathname, children = [];
const publicHeaders = { "Content-Type": "application/json", "x-auth-bridge": bridge, Origin: publicOrigin };

async function use(target, work) {
  const domain = target === core ? "CORE" : "MARTIAL_ARTS";
  return withClient(connect(target.database, target.migrator, required("PLATFORM_" + domain + "_MIGRATOR_PASSWORD")), async (db) => {
    await verifyTarget(db, target.database); return work(db);
  });
}
const permissions = [["martial_arts.students.read", "martial_arts.students.manage", "martial_arts.charges.read", "martial_arts.charges.manage", "martial_arts.enrollments.read", "martial_arts.enrollments.manage", "martial_arts.plans.read", "martial_arts.classes.manage", "martial_arts.classes.read", "martial_arts.disciplines.read", "martial_arts.graduation.read", "martial_arts.portal.manage"], ["martial_arts.students.read"]];
await use(core, async (db) => {
  await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Escola de teste sintética','martial_arts'),($2,'Outra escola sintética','martial_arts')", [org, otherOrg]);
  for (const [index, id] of [manager, reader].entries()) {
    const role = "student_registration_" + id;
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [role]);
    for (const permission of permissions[index]) {
      await db.query("INSERT INTO platform.permissions(key) VALUES ($1) ON CONFLICT DO NOTHING", [permission]);
      await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,$2)", [role, permission]);
    }
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,$2,$3,$4)", [id, "Usuário Sintético", id + "@example.test", passwordHash]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [id, org, role]);
  }
});
await use(school, async (db) => {
  await db.query("INSERT INTO platform.disciplines(organization_id,id,slug,name,active,published) VALUES ($1,$2,'krav-maga-bukan','Krav Maga Bukan',true,false),($1,$3,'shen-zhen-tao','Shen Zhen Tao',true,false)", [org, disciplineA, disciplineB]);
  await db.query("INSERT INTO platform.fixed_modalities(organization_id,discipline_id,slug,name) VALUES ($1,$2,'krav-maga-bukan','Krav Maga Bukan'),($1,$3,'shen-zhen-tao','Shen Zhen Tao')", [org, disciplineA, disciplineB]);
  await db.query("INSERT INTO platform.students(organization_id,id,full_name,date_of_birth,phone,email) VALUES ($1,$2,'Aluno Existente Sintético','1990-04-03','+5541999990900','existing@example.test')", [org, existingStudent]);
  await db.query(`INSERT INTO platform.financial_plans(organization_id,id,name,price_cents,interval_months,active,target_audience,available_for_enrollment)
    VALUES ($1,$2,'Individual Sintético',10000,1,true,'adult',true),($1,$3,'Combinado Sintético',15000,1,true,'adult',true),($1,$4,'Infantil Sintético',8000,1,true,'children',true)`, [org, planSingle, planCombined, planChildren]);
  await db.query(`INSERT INTO platform.financial_plan_disciplines(organization_id,plan_id,discipline_id,weekly_lessons)
    VALUES ($1,$2,$5,1),($1,$3,$5,1),($1,$3,$6,1),($1,$4,$5,1)`, [org, planSingle, planCombined, planChildren, disciplineA, disciplineB]);
  await db.query(`INSERT INTO platform.classes(organization_id,id,discipline_id,name,capacity,active) VALUES ($1,$2,$3,'Turma A Sintética',30,true),($1,$4,$5,'Turma B Sintética',30,true)`, [org,classA,disciplineA,classB,disciplineB]);
  await db.query(`INSERT INTO platform.class_weekly_sessions(organization_id,id,class_id,weekday,starts_at,ends_at) VALUES ($1,$2,$3,1,'09:00','10:00'),($1,$4,$5,2,'09:00','10:00'),($1,$6,$3,3,'09:00','10:00')`, [org,slotA,classA,slotB,classB,slotA2]);
});

function env() {
  return { NODE_ENV: "test", PLATFORM_DB_CLUSTER: "test", AUTH_SECRET: authSecret, AUTH_BRIDGE_KEY: bridge,
    ADMIN_AUTH_BRIDGE_KEY: adminBridge, ADMIN_AUTH_ORIGIN: adminOrigin, ADMIN_AUTH_API_TARGET: api,
    MARTIAL_ARTS_APP_ORIGIN: publicOrigin, MARTIAL_ARTS_PUBLIC_ORIGIN: publicOrigin, MARTIAL_ARTS_PUBLIC_API_ORIGIN: api };
}
function start(command, args, cwd) {
  const child = spawn(command, args, { cwd: workspace + (cwd ? "/" + cwd : ""), env: { ...process.env, ...env() }, stdio: ["ignore", "ignore", "inherit"] });
  children.push(child); return child;
}
async function ready(url) {
  for (let i = 0; i < 100; i++) {
    if ((await fetch(url, { signal: AbortSignal.timeout(1500) }).catch(() => null))?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error("Test service unavailable: " + url);
}
let browser;
try {
  start(process.execPath, ["--import", "tsx", "src/main.ts"], "apps/api");
  start(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "0.0.0.0", "--port", "5173"], "apps/admin");
  start("pnpm", ["--filter", "@platform/martial-arts-web", "dev"], "");
  await Promise.all([ready(api + "/health/ready"), ready(adminOrigin + "/login"), ready(publicOrigin + "/inscricao/")]);
  const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  const publicUrls = [];
  page.on("request", (request) => { if (request.url().startsWith(publicOrigin)) publicUrls.push(request.url()); });
  await login(page, manager);
  const root = "/admin/martial-arts/" + org + "/students";
  await page.goto(adminOrigin + "/martial-arts/students/registrations");
  await page.getByRole("heading", { name: "Inscrições por campanha" }).waitFor();
  await page.getByRole("button", { name: "Nova campanha" }).click();
  await page.getByLabel("Nome da campanha *").fill("Campanha Chromium Sintética");
  await page.getByLabel("Data de encerramento *").fill(localDate(7));
  await page.getByLabel("Máximo de solicitações *").fill("10");
  await page.getByRole("button", { name: "Criar campanha" }).click();
  const qrLink = page.locator("a[data-qr-destination]");
  await qrLink.waitFor();
  const link = await qrLink.getAttribute("href");
  assert.ok(link);
  assert.equal(await qrLink.getAttribute("data-qr-destination"), link);
  await page.getByRole("link", { name: "Baixar QR Code" }).waitFor();
  assert.ok((await page.locator("img[alt='QR Code do link da campanha']").getAttribute("src"))?.startsWith("data:image/png;base64,"));
  const token = new URL(link).hash.slice(1);
  const configured = await publicCampaign(token);
  assert.ok(configured.plans.some((plan) => plan.id === planSingle) && configured.plans.some((plan) => plan.id === planCombined));
  const proposed = (planId, combined = false) => ({ planId, planRevision: 1, modalities: [
    { disciplineId: disciplineA, slots: [{ weeklySessionId: slotA, classRevision: 1 }] },
    ...(combined ? [{ disciplineId: disciplineB, slots: [{ weeklySessionId: slotB, classRevision: 1 }] }] : []),
  ] });
  const invalidAudience = { ...submission("Idade inválida Sintética", "2016-01-01", "(41) 99999-0991"), guardianName: "Responsável Sintético", guardianPhone: "(41) 99999-0992", requestedAgreement: proposed(planSingle) };
  const invalidResponse = await fetch(api + "/public/martial-arts/registrations/submit", { method: "POST", headers: publicHeaders, body: JSON.stringify({ ...invalidAudience, token }) });
  assert.equal(invalidResponse.status, 409, "adult plan is rejected for a child");
  const invalidSlot = { ...submission("Horário inválido Sintético", "1990-01-01", "(41) 99999-0993"), requestedAgreement: proposed(planSingle) };
  invalidSlot.requestedAgreement.modalities[0].slots[0].weeklySessionId = randomUUID();
  assert.equal((await fetch(api + "/public/martial-arts/registrations/submit", { method: "POST", headers: publicHeaders, body: JSON.stringify({ ...invalidSlot, token }) })).status, 409, "unknown slot is rejected");
  const combined = { ...submission("Plano combinado sintético", "1990-01-01", "(41) 99999-0994"), modalities: [{ slug: "krav-maga-bukan", declaredGraduation: null }, { slug: "shen-zhen-tao", declaredGraduation: null }], requestedAgreement: proposed(planCombined, true) };
  await submit(token, combined);
  const child = { ...submission("Plano infantil sintético", "2016-01-01", "(41) 99999-0995"), guardianName: "Responsável Sintético", guardianPhone: "(41) 99999-0996", requestedAgreement: proposed(planChildren) };
  await submit(token, child);
  const combinedRequest = await use(school, async (db) => (await db.query("SELECT id,requested_agreement,student_id FROM platform.student_registration_requests WHERE organization_id=$1 AND submission_key=$2", [org, combined.submissionKey])).rows[0]);
  assert.equal(combinedRequest.student_id, null, "public submission does not create a student or agreement");
  assert.equal(combinedRequest.requested_agreement.modalities.length, 2);
  const combinedDetail = await adminCall(page, root + "/registrations/requests/" + combinedRequest.id);
  const combinedReviewed = await reviewRequest(page, root, combinedDetail.json, true);
  await use(school, (db) => db.query("UPDATE platform.financial_plans SET price_cents=16000,revision=revision+1 WHERE organization_id=$1 AND id=$2", [org, planCombined]));
  const agreement = { planId: planCombined, planRevision: 2, agreedCents: 16000, priceOverrideReason: null, startsOn: localDate(1), dueDay: 10, replacesStudentPlan: null,
    modalities: proposed(planCombined, true).modalities.map((item) => ({ ...item, enrollmentId: null, enrollmentRevision: null })) };
  const approvalBody = { revision: combinedReviewed.revision, existingStudentId: null, agreement, confirmChangedTerms: false };
  assert.equal((await adminCall(page, root + "/registrations/requests/" + combinedRequest.id + "/approve", "POST", approvalBody)).status, 409, "changed terms require explicit confirmation");
  const approvedCombined = await adminCall(page, root + "/registrations/requests/" + combinedRequest.id + "/approve", "POST", { ...approvalBody, confirmChangedTerms: true });
  assert.equal(approvedCombined.status, 201, JSON.stringify(approvedCombined.json));
  const replayCombined = await adminCall(page, root + "/registrations/requests/" + combinedRequest.id + "/approve", "POST", { ...approvalBody, confirmChangedTerms: true });
  assert.equal(replayCombined.json.studentId, approvedCombined.json.studentId);
  const counts = await use(school, async (db) => (await db.query(`SELECT (SELECT count(*)::int FROM platform.student_plans WHERE organization_id=$1 AND student_id=$2) AS plans,
    (SELECT count(*)::int FROM platform.enrollments WHERE organization_id=$1 AND student_id=$2) AS enrollments,
    (SELECT count(*)::int FROM platform.charges WHERE organization_id=$1 AND student_id=$2) AS charges`, [org, approvedCombined.json.studentId])).rows[0]);
  assert.deepEqual(counts, { plans: 1, enrollments: 2, charges: 0 }, "approval replay does not duplicate plans, enrollments or generate charges");
  const portalRequestId = randomUUID();
  await use(school, (db) => db.query(`INSERT INTO platform.portal_contract_requests(organization_id,id,student_id,requested_by,request_type,description,current_snapshot)
    VALUES ($1,$2,$3,$4,'plan','Solicitação sintética de alteração','[]'::jsonb)`, [org,portalRequestId,approvedCombined.json.studentId,manager]));
  const portalRoot = `/admin/martial-arts/${org}/portal-access/contract-requests`;
  const portalList = await adminCall(page, portalRoot);
  assert.equal(portalList.status, 200, "admin proxy exposes request queue");
  assert.ok(portalList.json.items.some((item) => item.id === portalRequestId));
  const current = await use(school, async (db) => ({
    plan: (await db.query("SELECT id,revision FROM platform.student_plans WHERE organization_id=$1 AND student_id=$2", [org,approvedCombined.json.studentId])).rows[0],
    enrollment: (await db.query("SELECT id,revision FROM platform.enrollments WHERE organization_id=$1 AND student_id=$2 AND discipline_id=$3", [org,approvedCombined.json.studentId,disciplineA])).rows[0],
  }));
  const change = { studentId: approvedCombined.json.studentId, planId: planSingle, planRevision: 1, agreedCents: 10000,
    priceOverrideReason: null, startsOn: localDate(2), dueDay: 10, replacesStudentPlan: current.plan,
    modalities: [{ disciplineId: disciplineA, enrollmentId: current.enrollment.id, enrollmentRevision: current.enrollment.revision, slots: [{ weeklySessionId: slotA, classRevision: 1 }] }] };
  const wrongStudent = await adminCall(page, `${portalRoot}/${portalRequestId}/approve`, "POST", { revision: 1, agreement: { ...change, studentId: existingStudent } });
  assert.equal(wrongStudent.status, 409, "request approval cannot target a different student");
  await page.goto(adminOrigin + "/martial-arts/portal-access");
  const contractRow = page.getByRole("row").filter({ hasText: "Solicitação sintética de alteração" });
  await contractRow.getByRole("button", { name: "Revisar" }).click();
  const reviewPanel = page.locator("div").filter({ has: page.getByRole("heading", { name: /Revisar solicitação de Plano combinado sintético/ }) }).last();
  await reviewPanel.getByLabel("Plano revisado").selectOption(planSingle);
  await reviewPanel.getByLabel("Início da vigência").fill(localDate(2));
  await reviewPanel.getByLabel("Dia de vencimento").fill("10");
  await reviewPanel.getByLabel("Contrato a substituir").selectOption(current.plan.id);
  await reviewPanel.locator("label").filter({ hasText: "Matrícula" }).locator("select").selectOption(current.enrollment.id);
  await reviewPanel.getByRole("checkbox", { name: /Turma A Sintética · segunda/ }).check();
  await reviewPanel.getByRole("button", { name: "Aprovar solicitação e contrato" }).click();
  await page.getByText("Solicitação e contrato aprovados.").waitFor();
  assert.equal((await adminCall(page, `${portalRoot}/${portalRequestId}/approve`, "POST", { revision: 1, agreement: change })).status, 409);
  const changedCounts = await use(school, async (db) => (await db.query(`SELECT (SELECT count(*)::int FROM platform.student_plans WHERE organization_id=$1 AND student_id=$2) AS plans,
    (SELECT count(*)::int FROM platform.charges WHERE organization_id=$1 AND student_id=$2) AS charges,
    (SELECT status FROM platform.portal_contract_requests WHERE organization_id=$1 AND id=$3) AS status`, [org,approvedCombined.json.studentId,portalRequestId])).rows[0]);
  assert.deepEqual(changedCounts, { plans: 2, charges: 0, status: "approved" });
  const oldModality = await use(school, async (db) => (await db.query("SELECT status,end_date::text FROM platform.enrollments WHERE organization_id=$1 AND student_id=$2 AND discipline_id=$3", [org,approvedCombined.json.studentId,disciplineB])).rows[0]);
  assert.deepEqual(oldModality, { status: "active", end_date: localDate(1) }, "future removal preserves the current enrollment until its effective date");
  const scheduleRequestId = randomUUID();
  const scheduleState = await use(school, async (db) => ({
    plan: (await db.query("SELECT id,revision FROM platform.student_plans WHERE organization_id=$1 AND student_id=$2 AND plan_id=$3 ORDER BY starts_on DESC LIMIT 1", [org, approvedCombined.json.studentId, planSingle])).rows[0],
    enrollment: (await db.query("SELECT id,revision FROM platform.enrollments WHERE organization_id=$1 AND student_id=$2 AND discipline_id=$3", [org, approvedCombined.json.studentId, disciplineA])).rows[0],
    oldSlots: (await db.query("SELECT weekly_session_id FROM platform.student_plan_class_slots WHERE organization_id=$1 AND student_plan_id=$2 ORDER BY weekly_session_id", [org, current.plan.id])).rows,
  }));
  await use(school, (db) => db.query(`INSERT INTO platform.portal_contract_requests(organization_id,id,student_id,requested_by,request_type,description,current_snapshot)
    VALUES ($1,$2,$3,$4,'schedule','Troca sintética de horário','[]'::jsonb)`, [org,scheduleRequestId,approvedCombined.json.studentId,manager]));
  const scheduleChange = { ...change, startsOn: localDate(3), replacesStudentPlan: scheduleState.plan,
    modalities: [{ disciplineId: disciplineA, enrollmentId: scheduleState.enrollment.id, enrollmentRevision: scheduleState.enrollment.revision, slots: [{ weeklySessionId: slotA2, classRevision: 1 }] }] };
  const scheduled = await adminCall(page, `${portalRoot}/${scheduleRequestId}/approve`, "POST", { revision: 1, agreement: scheduleChange });
  assert.equal(scheduled.status, 201, JSON.stringify(scheduled.json));
  const scheduleAfter = await use(school, async (db) => ({
    oldSlots: (await db.query("SELECT weekly_session_id FROM platform.student_plan_class_slots WHERE organization_id=$1 AND student_plan_id=$2 ORDER BY weekly_session_id", [org, current.plan.id])).rows,
    newSlots: (await db.query("SELECT weekly_session_id FROM platform.student_plan_class_slots WHERE organization_id=$1 AND student_plan_id=$2", [org,scheduled.json.studentPlanId])).rows,
    charges: Number((await db.query("SELECT count(*) FROM platform.charges WHERE organization_id=$1 AND student_id=$2", [org,approvedCombined.json.studentId])).rows[0].count),
  }));
  assert.deepEqual(scheduleAfter.oldSlots, scheduleState.oldSlots, "previous contract schedule snapshot remains unchanged");
  assert.deepEqual(scheduleAfter.newSlots, [{ weekly_session_id: slotA2 }]);
  assert.equal(scheduleAfter.charges, 0);
  const rejectId = randomUUID();
  await use(school, (db) => db.query(`INSERT INTO platform.portal_contract_requests(organization_id,id,student_id,requested_by,request_type,description,current_snapshot)
    VALUES ($1,$2,$3,$4,'modalities','Rejeição sintética','[]'::jsonb)`, [org,rejectId,approvedCombined.json.studentId,manager]));
  assert.equal((await adminCall(page, `${portalRoot}/${rejectId}/reject`, "POST", { revision: 1 })).status, 201);
  assert.equal((await adminCall(page, `${portalRoot}/${rejectId}/reject`, "POST", { revision: 1 })).status, 409);
  const importRecord = { fullName: "Importação de contrato sintética", dateOfBirth: "1991-01-01", status: "active", guardian: null,
    modalities: [disciplineA, disciplineB].map((disciplineId) => ({ disciplineId, enrollmentDate: localDate(1) })),
    membershipAgreement: { planId: planCombined, planRevision: 2, agreedCents: 16000, priceOverrideReason: null, startsOn: localDate(1), dueDay: 10,
      modalities: proposed(planCombined, true).modalities.map((item) => ({ ...item, weeklyLessons: 1 })) } };
  const legacyRecord = { fullName: "Importação legada sintética", dateOfBirth: "1992-01-01", status: "active", modalities: [], guardian: null };
  const preview = await adminCall(page, root + "/import/preview", "POST", { rows: [{ rowKey: "contract", rowNumber: 2, record: importRecord }, { rowKey: "legacy", rowNumber: 3, record: legacyRecord }] });
  assert.equal(preview.status, 201, JSON.stringify(preview.json));
  assert.deepEqual(preview.json.rows.map((row) => row.status), ["ready", "ready"]);
  const batchId = randomUUID();
  const importBody = { batchId, sourceFormat: "csv", finalize: true, rows: [importRecord, legacyRecord].map((record, index) => ({ rowKey: index ? "legacy" : "contract", rowNumber: index + 2, action: "create", record })) };
  const imported = await adminCall(page, root + "/import/confirm", "POST", importBody);
  assert.equal(imported.status, 201, JSON.stringify(imported.json));
  assert.deepEqual(imported.json.rows.map((row) => row.status), ["created", "created"], JSON.stringify(imported.json));
  const replayImport = await adminCall(page, root + "/import/confirm", "POST", importBody);
  assert.deepEqual(replayImport.json.rows.map((row) => row.studentId), imported.json.rows.map((row) => row.studentId), "replaying a batch preserves student identities");
  const importCounts = await use(school, async (db) => (await db.query(`SELECT (SELECT count(*)::int FROM platform.student_plans WHERE organization_id=$1 AND student_id=$2) AS plans,
    (SELECT count(*)::int FROM platform.enrollments WHERE organization_id=$1 AND student_id=$2) AS enrollments,
    (SELECT count(*)::int FROM platform.charges WHERE organization_id=$1 AND student_id=$2) AS charges`, [org, imported.json.rows[0].studentId])).rows[0]);
  assert.deepEqual(importCounts, { plans: 1, enrollments: 2, charges: 0 });
  await use(school, async (db) => {
    const id = randomUUID();
    await db.query("INSERT INTO platform.financial_plans(organization_id,id,name,price_cents,interval_months,active,target_audience,available_for_enrollment) VALUES ($1,$2,'Individual Sintético',10000,1,true,'adult',true)", [org,id]);
    await db.query("INSERT INTO platform.financial_plan_disciplines(organization_id,plan_id,discipline_id,weekly_lessons) VALUES ($1,$2,$3,1)", [org,id,disciplineA]);
  });
  await page.goto(adminOrigin + "/martial-arts/students/import");
  await page.locator('input[type="file"]').setInputFiles({ name: "alunos.csv", mimeType: "text/csv", buffer: Buffer.from("nome,data de nascimento,modalidade,plano contratado\nPessoa Planilha Sintética,1990-01-01,Krav Maga Bukan,Individual Sintético\n") });
  await page.getByRole("button", { name: "Continuar para mapeamento" }).click();
  await page.getByRole("button", { name: "Sugerir colunas pelo cabeçalho" }).click();
  await page.getByRole("button", { name: "Gerar prévia local dos dados selecionados" }).click();
  await page.locator("summary").filter({ hasText: "Pessoa Planilha Sintética" }).click();
  await page.getByText("Plano de matrícula desconhecido ou ambíguo; selecione um plano existente.").first().waitFor();
  assert.ok(await page.getByText("Plano de matrícula desconhecido ou ambíguo; selecione um plano existente.").count(), "ambiguous plan requires manual review");
  await page.goto(adminOrigin + "/martial-arts/students/registrations");
  const stored = await use(school, async (db) => (await db.query("SELECT id,token_digest FROM platform.student_registration_campaigns WHERE organization_id=$1 AND name='Campanha Chromium Sintética'", [org])).rows[0]);
  assert.ok(stored && stored.token_digest !== token && /^[a-f0-9]{64}$/.test(stored.token_digest));

  await page.goto(link);
  await page.getByLabel("Nome completo *").fill("Plano individual via formulário sintético");
  await page.getByLabel(/Data de nascimento/).fill("1990-01-01");
  await page.getByLabel(/WhatsApp com DDD/).fill("(41) 99999-0997");
  await page.getByRole("checkbox", { name: "Krav Maga Bukan" }).check();
  await page.locator("#registration-plan").selectOption(planSingle);
  await page.getByRole("checkbox", { name: /Turma A Sintética · Segunda/ }).check();
  await page.getByLabel(/Autorizo o uso destes dados/).check();
  await page.getByRole("button", { name: "Enviar solicitação" }).click();
  await page.getByText(/Solicitação recebida/).waitFor();
  const singleSnapshot = await use(school, async (db) => (await db.query("SELECT requested_agreement,student_id FROM platform.student_registration_requests WHERE organization_id=$1 AND full_name=$2", [org, "Plano individual via formulário sintético"])).rows[0]);
  assert.equal(singleSnapshot.requested_agreement.planId, planSingle);
  assert.equal(singleSnapshot.student_id, null);
  await page.goto(link);
  await page.reload();
  await page.getByLabel("Nome completo *").fill("Pessoa Adulta Sintética Original");
  await page.getByLabel(/Data de nascimento/).fill("1992-07-14");
  await page.getByLabel(/WhatsApp com DDD/).fill("(41) 99999-0101");
  await page.getByRole("checkbox", { name: "Krav Maga Bukan" }).check();
  await page.getByLabel(/Autorizo o uso destes dados/).check();
  await page.getByRole("button", { name: "Enviar solicitação" }).click();
  await page.getByText(/Solicitação recebida/).waitFor();
  assert.equal(publicUrls.some((url) => url.includes(token)), false, "link token is absent from request URLs");

  await page.goto(adminOrigin + "/martial-arts/students/registrations");
  await page.getByLabel("Buscar pessoa").fill("sem correspondência");
  await page.getByRole("row").filter({ hasText: "Campanha Chromium Sintética" }).getByRole("button", { name: "Ver solicitações" }).click();
  await page.getByRole("button", { name: "Voltar às campanhas" }).waitFor();
  assert.equal(await page.getByLabel("Buscar pessoa").inputValue(), "");
  const row = page.getByRole("row").filter({ hasText: "Pessoa Adulta Sintética Original" });
  await row.getByRole("button", { name: "Revisar" }).click();
  await page.getByLabel("Nome completo *").fill("Pessoa Adulta Sintética Corrigida");
  await page.getByLabel(/Confirmo que revisei os dados e verifiquei a identidade/).check();
  await page.getByRole("button", { name: "Salvar revisão" }).click();
  await page.getByText("Nenhuma correspondência encontrada.").waitFor();
  await page.getByRole("button", { name: "Aprovar e criar aluno" }).click();
  await page.getByText(/Aluno vinculado:/).waitFor();
  const approved = await use(school, async (db) => (await db.query(
    "SELECT r.student_id AS id,(SELECT count(*)::int FROM platform.enrollments e WHERE e.organization_id=s.organization_id AND e.student_id=s.id) AS enrollments,(SELECT count(*)::int FROM platform.student_guardians g WHERE g.organization_id=s.organization_id AND g.student_id=s.id) AS guardians,(SELECT count(*)::int FROM platform.student_plans p WHERE p.organization_id=s.organization_id AND p.student_id=s.id) AS plans,(SELECT count(*)::int FROM platform.progression_current p WHERE p.organization_id=s.organization_id AND p.student_id=s.id) AS graduations FROM platform.student_registration_requests r JOIN platform.students s ON s.organization_id=r.organization_id AND s.id=r.student_id WHERE r.organization_id=$1 AND r.full_name='Pessoa Adulta Sintética Corrigida'", [org])).rows[0]);
  assert.ok(approved.id);
  assert.deepEqual([approved.enrollments, approved.guardians, approved.plans, approved.graduations], [0, 0, 0, 0]);

  const limitCampaign = await createCampaign(page, root, "Limite Concorrente Sintético", 1);
  const limitToken = new URL(limitCampaign.url).hash.slice(1);
  await Promise.all([
    submit(limitToken, submission("Concorrente A Sintético", "1988-02-14", "(41) 99999-0102")),
    submit(limitToken, submission("Concorrente B Sintético", "1989-02-14", "(41) 99999-0103")),
  ]);
  const count = await use(school, async (db) => (await db.query("SELECT submission_count AS count FROM platform.student_registration_campaigns WHERE organization_id=$1 AND id=$2", [org, limitCampaign.id])).rows[0].count);
  assert.equal(count, 1, "concurrent submissions respect the campaign maximum");

  const repeatedPhoneCampaign = await createCampaign(page, root, "Limite por contato Sintético", 20);
  const repeatedPhoneToken = new URL(repeatedPhoneCampaign.url).hash.slice(1);
  for (let attempt = 0; attempt < 6; attempt++) await submit(repeatedPhoneToken, submission("Contato Sintético " + attempt, "1990-02-14", "(41) 99999-0190"));
  const repeatedPhoneCount = await use(school, async (db) => Number((await db.query("SELECT submission_count FROM platform.student_registration_campaigns WHERE organization_id=$1 AND id=$2", [org, repeatedPhoneCampaign.id])).rows[0].submission_count));
  assert.equal(repeatedPhoneCount, 5, "public rate limit is enforced per contact");

  const expired = await createCampaign(page, root, "Expirada Sintética", 5);
  const expiredToken = new URL(expired.url).hash.slice(1);
  await use(school, (db) => db.query("UPDATE platform.student_registration_campaigns SET expires_on=(now() AT TIME ZONE 'America/Sao_Paulo')::date-1 WHERE organization_id=$1 AND id=$2", [org, expired.id]));
  assert.deepEqual(await publicCampaign(expiredToken), { available: false });
  await submit(expiredToken, submission("Expirada Sintética", "1990-02-14", "(41) 99999-0104"));
  const expiredCount = await use(school, async (db) => Number((await db.query("SELECT submission_count FROM platform.student_registration_campaigns WHERE organization_id=$1 AND id=$2", [org, expired.id])).rows[0].submission_count));
  assert.equal(expiredCount, 0);

  const revoked = await createCampaign(page, root, "Revogada Sintética", 5);
  const revokedToken = new URL(revoked.url).hash.slice(1);
  const revokeResult = await adminCall(page, root + "/registrations/campaigns/" + revoked.id + "/revoke", "POST");
  assert.equal(revokeResult.status, 201, JSON.stringify(revokeResult.json));
  assert.deepEqual(await publicCampaign(revokedToken), { available: false });

  const duplicate = await createCampaign(page, root, "Duplicidade Sintética", 10);
  await submit(new URL(duplicate.url).hash.slice(1), submission("Aluno Existente Sintético", "1990-04-03", "(41) 99999-0900", "existing@example.test"));
  const duplicateRequest = await use(school, async (db) => (await db.query("SELECT id FROM platform.student_registration_requests WHERE organization_id=$1 AND campaign_id=$2", [org, duplicate.id])).rows[0].id);
  const duplicateDetail = await adminCall(page, root + "/registrations/requests/" + duplicateRequest);
  assert.equal(duplicateDetail.status, 200);
  assert.ok(duplicateDetail.json.candidates.some((item) => item.id === existingStudent));
  const review = await reviewRequest(page, root, duplicateDetail.json, true);
  const linked = await adminCall(page, root + "/registrations/requests/" + duplicateRequest + "/approve", "POST", { revision: review.revision, existingStudentId: existingStudent });
  assert.equal(linked.json.studentId, existingStudent);
  const replay = await adminCall(page, root + "/registrations/requests/" + duplicateRequest + "/approve", "POST", { revision: review.revision, existingStudentId: existingStudent });
  assert.equal(replay.json.studentId, existingStudent, "repeated approval returns the linked student");

  const minorCampaign = await createCampaign(page, root, "Menor Sintético", 5);
  const minorToken = new URL(minorCampaign.url).hash.slice(1);
  await submit(minorToken, submission("Pessoa Menor Sintética", "2015-03-03", "(41) 99999-0105"));
  let minorCount = await use(school, async (db) => Number((await db.query("SELECT count(*)::int AS n FROM platform.student_registration_requests WHERE organization_id=$1 AND campaign_id=$2", [org, minorCampaign.id])).rows[0].n));
  assert.equal(minorCount, 0, "a minor request without guardian data is not stored");
  const minor = submission("Pessoa Menor Sintética", "2015-03-03", "(41) 99999-0105");
  minor.guardianName = "Responsável Sintético"; minor.guardianPhone = "(41) 98888-0105"; minor.guardianEmail = "guardian@example.test";
  await submit(minorToken, minor);
  const minorRow = await use(school, async (db) => (await db.query("SELECT id FROM platform.student_registration_requests WHERE organization_id=$1 AND campaign_id=$2", [org, minorCampaign.id])).rows[0]);
  const beforeReject = await studentCount();
  const rejection = await adminCall(page, root + "/registrations/requests/" + minorRow.id + "/reject", "POST", { revision: 1 });
  assert.equal(rejection.status, 201); assert.equal(await studentCount(), beforeReject, "rejection creates no student");

  const expiredPendingCampaign = await createCampaign(page, root, "Pendente expirada Sintética", 5);
  const expiredPendingToken = new URL(expiredPendingCampaign.url).hash.slice(1);
  await submit(expiredPendingToken, submission("Pendente expirada Sintética", "1991-08-08", "(41) 99999-0108"));
  const expiredPendingId = await use(school, async (db) => (await db.query("SELECT id FROM platform.student_registration_requests WHERE organization_id=$1 AND campaign_id=$2", [org, expiredPendingCampaign.id])).rows[0].id);
  await use(school, (db) => db.query("UPDATE platform.student_registration_campaigns SET expires_on=(now() AT TIME ZONE 'America/Sao_Paulo')::date-1 WHERE organization_id=$1 AND id=$2", [org, expiredPendingCampaign.id]));
  await use(school, (db) => db.query("UPDATE platform.student_registration_requests SET created_at=now()-interval '2 days' WHERE organization_id=$1 AND id IN ($2,$3)", [org, minorRow.id, expiredPendingId]));

  const batch = await createCampaign(page, root, "Lote Sintético", 5);
  const batchToken = new URL(batch.url).hash.slice(1);
  await submit(batchToken, submission("Pessoa Lote A Sintética", "1994-09-10", "(41) 99999-0106"));
  await submit(batchToken, submission("Pessoa Lote B Sintética", "1995-09-11", "(41) 99999-0107"));
  const batchRows = await use(school, async (db) => (await db.query("SELECT id FROM platform.student_registration_requests WHERE organization_id=$1 AND campaign_id=$2 ORDER BY full_name", [org, batch.id])).rows);
  const requests = [];
  for (const item of batchRows) {
    const detail = await adminCall(page, root + "/registrations/requests/" + item.id);
    const saved = await reviewRequest(page, root, detail.json, true);
    requests.push({ id: item.id, revision: saved.revision });
  }
  const batchResult = await adminCall(page, root + "/registrations/requests/approve-batch", "POST", { requests });
  assert.equal(batchResult.json.approved, 2);
  const retention = await adminCall(page, root + "/registrations/retention/anonymize", "POST", { before: localDate(0) });
  assert.equal(retention.status, 201, JSON.stringify(retention.json)); assert.equal(retention.json.anonymized, 2);
  const redacted = await adminCall(page, root + "/registrations/requests/" + minorRow.id);
  assert.equal(redacted.json.anonymizedAt ? true : false, true); assert.equal(redacted.json.fullName, null); assert.deepEqual(redacted.json.modalities, []);
  const redactedPending = await adminCall(page, root + "/registrations/requests/" + expiredPendingId);
  assert.equal(redactedPending.json.status, "rejected"); assert.ok(redactedPending.json.anonymizedAt); assert.equal(redactedPending.json.guardianName, null);
  const approvedStillPresent = await adminCall(page, root + "/registrations/requests/" + (await use(school, async (db) => (await db.query("SELECT id FROM platform.student_registration_requests WHERE organization_id=$1 AND status='approved' ORDER BY created_at LIMIT 1", [org])).rows[0].id)));
  assert.equal(approvedStillPresent.json.anonymizedAt, null, "approved request records are preserved by retention");
  assert.equal((await adminCall(page, "/admin/martial-arts/" + otherOrg + "/students/registrations/campaigns")).status, 403);
  assert.deepEqual(await publicCampaign("A".repeat(43)), { available: false });

  const limited = await browser.newContext();
  try {
    const restrictedPage = await limited.newPage();
    await login(restrictedPage, reader);
    const denied = await adminCall(restrictedPage, root + "/registrations/campaigns", "POST", { name: "Sem permissão Sintética", expiresOn: localDate(2), maximumSubmissions: 1 });
    assert.equal(denied.status, 403, "campaign management requires server permission");
    assert.equal((await adminCall(restrictedPage, portalRoot)).status, 403, "contract request queue requires portal management permission");
  } finally { await limited.close(); }
  console.log("Chromium + martial_arts_test: public registration, QR, limits, expiry/revocation, duplicates, minor guardian, approval/rejection, batch, replay, retention and organization isolation passed.");
} finally {
  await browser?.close();
  for (const child of children) child.kill("SIGTERM");
}

async function login(page, id) {
  await page.goto(adminOrigin);
  await page.getByLabel("E-mail").fill(id + "@example.test");
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("navigation", { name: "Navegação principal" }).waitFor();
}
async function adminCall(page, path, method = "GET", body) {
  return page.evaluate(async (input) => {
    const identity = await (await fetch("/auth/me", { cache: "no-store" })).json();
    const init = { method: input.method, credentials: "same-origin", cache: "no-store",
      headers: { "X-CSRF-Token": identity.csrf } };
    if (input.method !== "GET" && input.method !== "HEAD") {
      init.headers["Content-Type"] = "application/json"; init.body = JSON.stringify(input.body ?? {});
    }
    const response = await fetch(input.path, init);
    return { status: response.status, json: await response.json().catch(() => null) };
  }, { path, method, body });
}
async function createCampaign(page, root, name, maximumSubmissions) {
  const result = await adminCall(page, root + "/registrations/campaigns", "POST", { name, expiresOn: localDate(5), maximumSubmissions });
  assert.equal(result.status, 201, JSON.stringify(result.json));
  return { id: result.json.campaign.id, url: result.json.registrationUrl };
}
async function reviewRequest(page, root, request, identityVerified) {
  const result = await adminCall(page, root + "/registrations/requests/" + request.id, "PUT", {
    revision: request.revision, fullName: request.fullName, dateOfBirth: String(request.dateOfBirth).slice(0, 10),
    phone: request.phone, email: request.email, approximateStartDate: request.approximateStartDate,
    guardianName: request.guardianName, guardianPhone: request.guardianPhone, guardianEmail: request.guardianEmail,
    modalities: request.modalities.map(({ slug, declaredGraduation }) => ({ slug, declaredGraduation })), identityVerified,
  });
  assert.equal(result.status, 200, JSON.stringify(result.json));
  return result.json;
}
function submission(fullName, dateOfBirth, phone, email = null) {
  return { token: "", submissionKey: randomUUID(), fullName, dateOfBirth, phone, email,
    modalities: [{ slug: "krav-maga-bukan", declaredGraduation: null }], approximateStartDate: null,
    guardianName: null, guardianPhone: null, guardianEmail: null, privacyAccepted: true, honeypot: "" };
}
async function submit(token, record) {
  const response = await fetch(api + "/public/martial-arts/registrations/submit", { method: "POST", headers: publicHeaders, body: JSON.stringify({ ...record, token }) });
  assert.equal(response.status, 202); return response.json();
}
async function publicCampaign(token) {
  const response = await fetch(api + "/public/martial-arts/registrations/campaign", { method: "POST", headers: publicHeaders, body: JSON.stringify({ token }) });
  assert.equal(response.status, 200); return response.json();
}
async function studentCount() {
  return use(school, async (db) => Number((await db.query("SELECT count(*)::int AS n FROM platform.students WHERE organization_id=$1", [org])).rows[0].n));
}
function localDate(addDays) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(new Date()).map((part) => [part.type, part.value]));
  const date = new Date(p.year + "-" + p.month + "-" + p.day + "T12:00:00-03:00");
  date.setDate(date.getDate() + addDays);
  const v = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(date).map((part) => [part.type, part.value]));
  return v.year + "-" + v.month + "-" + v.day;
}
