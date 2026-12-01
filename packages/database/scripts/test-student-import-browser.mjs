import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { deflateRawSync } from "node:zlib";
import { readFile } from "node:fs/promises";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest) throw new Error("Student import browser test requires the isolated _test cluster.");
const core = settings(domains[0]);
const school = settings(domains[2]);
const origin = "http://admin.localhost:5173";
const api = "http://127.0.0.1:3000";
const org = randomUUID(), otherOrg = randomUUID(), manager = randomUUID(), restricted = randomUUID();
const disciplineA = randomUUID(), disciplineB = randomUUID(), classA = randomUUID(), classB = randomUUID();
const levelA = randomUUID(), levelB = randomUUID(), plan = randomUUID(), existingStudent = randomUUID(), formulaStudent = randomUUID();
const password = randomBytes(24).toString("base64url");
const passwordHash = await hashAdminPassword(password);
const bridge = randomBytes(32).toString("base64url");
const adminOrigin = { AUTH_SECRET: randomBytes(32).toString("base64url"), ADMIN_AUTH_BRIDGE_KEY: bridge, ADMIN_AUTH_ORIGIN: origin };
const workspace = new URL("../../..", import.meta.url).pathname;
const children = [];

async function use(target, work) {
  const domain = target === core ? "CORE" : "MARTIAL_ARTS";
  const client = connect(target.database, target.migrator, required(`PLATFORM_${domain}_MIGRATOR_PASSWORD`));
  return withClient(client, async (db) => { await verifyTarget(db, target.database); return work(db); });
}

const ownerPermissions = [
  "students.read", "students.manage", "guardians.read", "guardians.manage", "disciplines.read",
  "classes.read", "classes.manage", "enrollments.read", "enrollments.manage", "graduation.read",
  "graduation.manage", "charges.read", "charges.manage",
].map((permission) => `martial_arts.${permission}`);
const readPermissions = ["students.read", "guardians.read", "disciplines.read", "classes.read", "graduation.read"]
  .map((permission) => `martial_arts.${permission}`);

await use(core, async (db) => {
  await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Escola sintética para importação','martial_arts'),($2,'Outra escola sintética','martial_arts')", [org, otherOrg]);
  for (const [id, role, permissions] of [[manager, `student_import_owner_${org}`, ownerPermissions], [restricted, `student_import_reader_${org}`, readPermissions]]) {
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [role]);
    for (const permission of permissions) {
      await db.query("INSERT INTO platform.permissions(key) VALUES ($1) ON CONFLICT DO NOTHING", [permission]);
      await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,$2)", [role, permission]);
    }
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,$2,$3,$4)", [id, id === manager ? "Administradora Sintética" : "Leitora Sintética", `${id}@example.test`, passwordHash]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [id, org, role]);
  }
});

await use(school, async (db) => {
  await db.query("INSERT INTO platform.disciplines(organization_id,id,slug,name,active,published) VALUES ($1,$2,'krav-maga-bukan','Krav Maga Bukan',true,false),($1,$3,'shen-zhen-tao','Shen Zhen Tao',true,false)", [org, disciplineA, disciplineB]);
  await db.query("INSERT INTO platform.fixed_modalities(organization_id,discipline_id,slug,name) VALUES ($1,$2,'krav-maga-bukan','Krav Maga Bukan'),($1,$3,'shen-zhen-tao','Shen Zhen Tao')", [org, disciplineA, disciplineB]);
  await db.query("INSERT INTO platform.classes(organization_id,id,discipline_id,name,capacity) VALUES ($1,$2,$3,'Turma Krav Sintética',1),($1,$4,$5,'Turma Tao Sintética',1)", [org, classA, disciplineA, classB, disciplineB]);
  await db.query("INSERT INTO platform.progression_levels(organization_id,id,discipline_id,name,display_order,color) VALUES ($1,$2,$3,'Faixa branca',0,'#ffffff'),($1,$4,$5,'Faixa branca',0,'#ffffff')", [org, levelA, disciplineA, levelB, disciplineB]);
  await db.query("INSERT INTO platform.financial_plans(organization_id,id,name,price_cents,interval_months,active) VALUES ($1,$2,'Plano Sintético',18000,1,true)", [org, plan]);
  await db.query("INSERT INTO platform.financial_plan_disciplines(organization_id,plan_id,discipline_id) VALUES ($1,$2,$3),($1,$2,$4)", [org, plan, disciplineA, disciplineB]);
  await db.query("INSERT INTO platform.students(organization_id,id,full_name,date_of_birth,phone) VALUES ($1,$2,'Aluno Existente Sintético','2000-01-02','+5541999990009'),($1,$3,'=HYPERLINK(\"https://example.invalid\")','2000-01-03',NULL)", [org, existingStudent, formulaStudent]);
});

const xlsxBuffer = makeWorkbook([
  { name: "Matrículas", rows: [
    ["Relatório privado sintético — título"],
    ["Nome", "Nascimento", "WhatsApp", "Endereço", "Identificador externo", "Data de ingresso", "Situação", "Modalidade", "Turma", "Graduação", "Data da graduação", "Plano", "Valor acordado", "Início do plano", "Dia de vencimento", "Nome do responsável", "Telefone do responsável", "E-mail do responsável", "Vínculo", "Responsável pelo pagamento", "E-mail particular", "Dado de saúde fictício"],
    ["Aluno Sintético A", "10/01/2011", "(41) 99999-0001", "Endereço fictício A", "TEST-EXT-001", "01/03/2025", "Ativo", "Krav Maga Bukan; Shen Zhen Tao", "", "Faixa branca", "10/05/2025", "", "", "", "", "Responsável Sintético", "(41) 98888-0001", "guardiao-ficticio@example.test", "Pai", "Sim", "aluno-a-private@example.test", "FICTITIOUS-HEALTH-PRIVATE-834"],
    ["Aluno Sintético B", "05/02/2013", "(41) 99999-0001", "Endereço fictício B", "TEST-EXT-002", "02/03/2025", "Ativo", "Krav Maga Bukan", "", "", "", "Plano Sintético", "R$ 180,50", "01/11/2026", "15", "", "", "", "", "Não", "aluno-b-private@example.test", "FICTITIOUS-HEALTH-PRIVATE-289"],
    ["Aluno Existente Sintético", "02/01/2000", "(41) 99999-0009", "", "", "", "Ativo", "", "", "", "", "", "", "", "", "", "", "", "", "Não", "existing-private@example.test", "FICTITIOUS-HEALTH-PRIVATE-651"],
    ["Aluno Modalidade Inválida", "11/06/2012", "(41) 99999-0003", "", "", "", "Ativo", "Modalidade Misteriosa", "", "", "", "", "", "", "", "", "", "", "", "Não", "invalid-private@example.test", "FICTITIOUS-HEALTH-PRIVATE-752"],
    ["Aluno Excluído Sintético", "12/07/2014", "(41) 99999-0004", "", "TEST-EXT-EXCLUDED", "", "Ativo", "Krav Maga Bukan", "", "", "", "", "", "", "", "", "", "", "", "Não", "excluded-private@example.test", "FICTITIOUS-HEALTH-PRIVATE-402"],
  ] },
  { name: "Dados privados", rows: [["Pasta", "Valor"], ["outro trabalho", "OTHER-WORKSHEET-PRIVATE-773"]] },
]);

function start(file, cwd, env) {
  const child = spawn(process.execPath, file, { cwd: `${workspace}/${cwd}`, env: { ...process.env, ...env }, stdio: ["ignore", "ignore", "inherit"] });
  children.push(child);
  return child;
}
async function ready(url) {
  for (let attempt = 0; attempt < 80; attempt += 1) {
    if ((await fetch(url, { signal: AbortSignal.timeout(1500) }).catch(() => null))?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 125));
  }
  throw new Error(`Serviço de teste indisponível: ${url}`);
}

let browser;
try {
  start(["--import", "tsx", "src/main.ts"], "apps/api", { ...adminOrigin, NODE_ENV: "test", PLATFORM_DB_CLUSTER: "test", ADMIN_AUTH_API_TARGET: api, MARTIAL_ARTS_APP_ORIGIN: "http://localhost:4322" });
  start(["node_modules/vite/bin/vite.js", "--host", "0.0.0.0", "--port", "5173"], "apps/admin", { ...adminOrigin, NODE_ENV: "test", ADMIN_AUTH_API_TARGET: api });
  await Promise.all([ready(`${api}/health/ready`), ready(`${origin}/login`)]);
  const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  const page = await context.newPage();
  const requests = [];
  page.on("request", (request) => {
    if (!request.url().startsWith(origin) || !request.url().includes("/admin/martial-arts/")) return;
    if (request.method() === "POST") requests.push({ url: request.url(), body: request.postData() ?? "", json: safeJson(request.postData()) });
  });

  await login(page, manager);
  await page.goto(`${origin}/martial-arts/students/import`);
  await page.getByRole("heading", { name: "Importar alunos" }).waitFor();
  await page.getByLabel("Planilha .xlsx ou CSV UTF-8").setInputFiles({ name: "students-synthetic.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: xlsxBuffer });
  await page.getByText("2 aba(s) disponíveis.", { exact: false }).waitFor();
  await page.getByLabel("Aba para este lote").selectOption({ label: "Matrículas" });
  await page.getByLabel("Linha do cabeçalho").selectOption("2");
  await page.getByRole("button", { name: "Continuar para mapeamento" }).click();
  await page.getByRole("heading", { name: "2. Colunas e associações" }).waitFor();
  await page.getByLabel("Nome do mapeamento").fill("Mapeamento sintético");
  await page.getByRole("button", { name: "Salvar mapeamento" }).click();
  const presetData = await page.evaluate((organizationId) => localStorage.getItem(`school.student-import.presets.v1.${organizationId}`), org);
  assert.ok(presetData?.includes("fullName"));
  assert.equal(presetData?.includes("aluno-a-private@example.test"), false);
  assert.equal(presetData?.includes("FICTITIOUS-HEALTH-PRIVATE"), false);
  await page.getByRole("button", { name: "Gerar prévia local dos dados selecionados" }).click();
  await page.getByText("5 linhas no intervalo.", { exact: false }).waitFor();
  await page.getByRole("checkbox", { name: "Incluir linha 7" }).uncheck();
  await page.getByRole("button", { name: "Validar e revisar duplicidades" }).click();
  await page.getByRole("heading", { name: "4. Validação e duplicidades" }).waitFor();
  await page.getByText(/2 novos alunos, 0 atualizações explicitamente aprovadas/).waitFor();
  const preview = requests.find((request) => request.url.endsWith("/import/preview"));
  assert.ok(preview);
  assert.equal(preview.json.rows.length, 3, "only selected, locally valid rows are sent for preview");
  assert.ok(preview.body.includes("Aluno Sintético A"));
  assert.equal(preview.body.includes("Aluno Excluído Sintético"), false);
  assert.equal(preview.body.includes("Aluno Modalidade Inválida"), false);
  assert.equal(preview.body.includes("FICTITIOUS-HEALTH-PRIVATE"), false);
  assert.equal(preview.body.includes("OTHER-WORKSHEET-PRIVATE"), false);
  assert.equal(preview.body.includes("aluno-a-private@example.test"), false);
  const beforeConfirm = await use(school, async (db) => Number((await db.query("SELECT count(*)::int AS total FROM platform.students WHERE organization_id=$1", [org])).rows[0].total));
  assert.equal(beforeConfirm, 2, "preview must not create students");

  await page.getByRole("button", { name: "Confirmar e importar" }).click();
  await page.getByRole("heading", { name: "Resultado da importação" }).waitFor();
  await page.getByText("2 criado(s), 0 atualizado(s), 2 ignorado(s), 0 com falha.").waitFor();
  const confirm = requests.find((request) => request.url.endsWith("/import/confirm"));
  assert.ok(confirm);
  assert.equal(confirm.json.rows.length, 4, "the excluded worksheet row is omitted from confirmation");
  assert.equal(confirm.body.includes("Aluno Excluído Sintético"), false);
  assert.equal(confirm.body.includes("FICTITIOUS-HEALTH-PRIVATE"), false);
  assert.equal(confirm.body.includes("OTHER-WORKSHEET-PRIVATE"), false);
  assert.equal(confirm.body.includes("aluno-a-private@example.test"), false);

  const afterImport = await use(school, async (db) => {
    const students = (await db.query("SELECT id,full_name AS name,phone,email,address,external_student_identifier AS external_id FROM platform.students WHERE organization_id=$1 ORDER BY full_name", [org])).rows;
    const enrollments = (await db.query("SELECT student_id,discipline_id FROM platform.enrollments WHERE organization_id=$1 AND status='active'", [org])).rows;
    const guardians = (await db.query("SELECT sg.student_id,sg.relationship,sg.responsible_payer FROM platform.student_guardians sg WHERE sg.organization_id=$1", [org])).rows;
    const progression = (await db.query("SELECT event_type,notes FROM platform.progression_events WHERE organization_id=$1", [org])).rows;
    const plans = (await db.query("SELECT student_id,agreed_cents::text AS cents FROM platform.student_plans WHERE organization_id=$1", [org])).rows;
    const charges = Number((await db.query("SELECT count(*)::int AS total FROM platform.charges WHERE organization_id=$1", [org])).rows[0].total);
    const history = (await db.query("SELECT kind,actor_id,completed_at FROM platform.student_admin_batches WHERE organization_id=$1", [org])).rows;
    return { students, enrollments, guardians, progression, plans, charges, history };
  });
  assert.equal(afterImport.students.length, 4);
  const studentA = afterImport.students.find((student) => student.name === "Aluno Sintético A");
  const studentB = afterImport.students.find((student) => student.name === "Aluno Sintético B");
  assert.ok(studentA && studentB);
  assert.equal(studentA.phone, "+5541999990001");
  assert.equal(studentB.phone, studentA.phone, "siblings can share a phone without being merged");
  assert.equal(studentA.email, null, "unmapped email is not imported");
  assert.equal(studentA.address, "Endereço fictício A");
  assert.equal(studentA.external_id, "TEST-EXT-001");
  assert.equal(afterImport.enrollments.filter((row) => row.student_id === studentA.id).length, 2, "both official modalities are assigned");
  assert.equal(afterImport.progression.length, 2);
  assert.ok(afterImport.progression.every((event) => event.event_type === "initial" && event.notes.includes("histórico")));
  assert.equal(afterImport.guardians.length, 1);
  assert.equal(afterImport.guardians[0].responsible_payer, true);
  assert.equal(afterImport.plans.length, 1);
  assert.equal(afterImport.plans[0].student_id, studentB.id);
  assert.equal(afterImport.plans[0].cents, "18050");
  assert.equal(afterImport.charges, 0, "plan assignment must not issue charges");
  assert.equal(afterImport.history.length, 1);
  assert.equal(afterImport.history[0].actor_id, manager);
  assert.ok(afterImport.history[0].completed_at);

  const identity = await page.evaluate(async () => (await (await fetch("/auth/me")).json()).csrf);
  const replayResponse = await page.evaluate(async ({ organizationId, csrf, body }) => {
    const response = await fetch(`/admin/martial-arts/${organizationId}/students/import/confirm`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(body) });
    return { status: response.status, value: await response.json() };
  }, { organizationId: org, csrf: identity, body: confirm.json });
  assert.equal(replayResponse.status, 201);
  const afterReplay = await use(school, async (db) => Number((await db.query("SELECT count(*)::int AS total FROM platform.students WHERE organization_id=$1", [org])).rows[0].total));
  assert.equal(afterReplay, afterImport.students.length, "replaying an import batch must not duplicate students");

  await page.getByRole("button", { name: "Concluir e limpar" }).click();
  await page.getByRole("heading", { name: "Alunos e responsáveis" }).waitFor();
  await page.getByRole("link", { name: "Importar alunos" }).click();
  const csvHeaders = ["Nome", "Nascimento", "WhatsApp", "Endereço", "Identificador externo", "Data de ingresso", "Situação", "Modalidade", "Turma", "Graduação", "Data da graduação", "Plano", "Valor acordado", "Início do plano", "Dia de vencimento", "Nome do responsável", "Telefone do responsável", "E-mail do responsável", "Vínculo", "Responsável pelo pagamento", "E-mail particular", "Dado de saúde fictício"];
  await page.getByLabel("Planilha .xlsx ou CSV UTF-8").setInputFiles({
    name: "students-synthetic.csv", mimeType: "text/csv;charset=utf-8",
    buffer: Buffer.from([csvHeaders, ["Aluno CSV Sintético", "09/08/2014", "(41) 99999-0002", "Endereço fictício CSV", "TEST-CSV-001", "03/04/2026", "Ativo", "Shen Zhen Tao", "", "", "", "Plano Sintético", "R$ 175,25", "01/11/2026", "10", "", "", "", "", "Não", "csv-private@example.test", "FICTITIOUS-CSV-HEALTH-997"]].map(makeCsv).join("\r\n"), "utf8"),
  });
  await page.getByText("1 aba(s) disponíveis.", { exact: false }).waitFor();
  await page.getByRole("button", { name: "Continuar para mapeamento" }).click();
  await page.getByLabel("Mapeamento salvo neste navegador").selectOption({ label: "Mapeamento sintético" });
  await page.getByRole("button", { name: "Gerar prévia local dos dados selecionados" }).click();
  await page.getByRole("button", { name: "Validar e revisar duplicidades" }).click();
  await page.getByRole("heading", { name: "4. Validação e duplicidades" }).waitFor();
  await page.getByRole("button", { name: "Confirmar e importar" }).click();
  await page.getByRole("heading", { name: "Resultado da importação" }).waitFor();
  await page.getByText("1 criado(s), 0 atualizado(s), 0 ignorado(s), 0 com falha.").waitFor();
  const csvConfirm = requests.filter((request) => request.url.endsWith("/import/confirm")).at(-1);
  assert.ok(csvConfirm);
  assert.equal(csvConfirm.body.includes("csv-private@example.test"), false);
  assert.equal(csvConfirm.body.includes("FICTITIOUS-CSV-HEALTH-997"), false);
  const afterCsv = await use(school, async (db) => {
    const { rows } = await db.query("SELECT s.id,s.email,sp.agreed_cents::text AS cents FROM platform.students s LEFT JOIN platform.student_plans sp ON sp.organization_id=s.organization_id AND sp.student_id=s.id WHERE s.organization_id=$1 AND s.full_name='Aluno CSV Sintético'", [org]);
    const charges = Number((await db.query("SELECT count(*)::int AS total FROM platform.charges WHERE organization_id=$1", [org])).rows[0].total);
    return { row: rows[0], charges };
  });
  assert.equal(afterCsv.row.email, null);
  assert.equal(afterCsv.row.cents, "17525");
  assert.equal(afterCsv.charges, 0);

  await page.getByRole("button", { name: "Concluir e limpar" }).click();
  await page.getByRole("heading", { name: "Alunos e responsáveis" }).waitFor();
  const historyActors = page.getByRole("region", { name: "Lotes de importação de alunos" }).getByText("Administradora Sintética");
  await historyActors.first().waitFor();
  assert.equal(await historyActors.count(), 2, "both synthetic import batches record the operator");
  const historyItems = await use(school, async (db) => Number((await db.query("SELECT count(*)::int AS total FROM platform.student_admin_batches WHERE organization_id=$1 AND kind='import'", [org])).rows[0].total));
  assert.equal(historyItems, 2);

  await page.getByRole("checkbox", { name: "Selecionar Aluno Sintético A" }).check();
  await page.getByRole("checkbox", { name: "Selecionar Aluno Sintético B" }).check();
  await page.getByRole("button", { name: "Operações em lote (2)" }).click();
  const dialog = () => page.getByRole("dialog");
  await dialog().getByLabel("Operação").selectOption({ label: "Atribuir turma existente" });
  await dialog().getByLabel(/Turma existente/).selectOption({ label: "Turma Krav Sintética" });
  await dialog().getByRole("button", { name: "Pré-visualizar" }).click();
  await dialog().getByText(/1 elegível\(is\), 1 conflito\(s\)/).waitFor();
  await dialog().getByRole("checkbox", { name: "Incluir Aluno Sintético B" }).waitFor();
  assert.equal(await dialog().getByRole("checkbox", { name: "Incluir Aluno Sintético B" }).isDisabled(), true);
  await dialog().getByRole("button", { name: "Confirmar operação em 1 aluno(s)" }).click();
  await page.getByText("0 aluno(s) selecionado(s). O limite por operação é 50.").waitFor();
  const classCount = await use(school, async (db) => Number((await db.query("SELECT count(*)::int AS total FROM platform.enrollment_classes WHERE organization_id=$1 AND class_id=$2 AND ended_at IS NULL", [org, classA])).rows[0].total));
  assert.equal(classCount, 1, "bulk class assignment respects capacity");

  await page.getByRole("checkbox", { name: "Selecionar Aluno Sintético A" }).check();
  await page.getByRole("button", { name: "Operações em lote (1)" }).click();
  await dialog().getByLabel("Operação").selectOption({ label: "Atribuir plano existente" });
  await dialog().getByLabel(/Plano financeiro existente/).selectOption({ label: "Plano Sintético · R$ 180,00" });
  await dialog().getByLabel(/Valor acordado individual/).fill("200,00");
  await dialog().getByLabel(/Início da vigência/).fill("2026-12-01");
  await dialog().getByLabel(/Dia de vencimento/).fill("20");
  await dialog().getByRole("button", { name: "Pré-visualizar" }).click();
  await dialog().getByText(/1 elegível\(is\), 0 conflito\(s\)/).waitFor();
  await dialog().getByRole("button", { name: "Confirmar operação em 1 aluno(s)" }).click();
  await page.getByText("0 aluno(s) selecionado(s). O limite por operação é 50.").waitFor();
  const bulkPlan = await use(school, async (db) => (await db.query("SELECT agreed_cents::text AS cents FROM platform.student_plans WHERE organization_id=$1 AND student_id=$2", [org, studentA.id])).rows[0]?.cents);
  assert.equal(bulkPlan, "20000");

  await page.getByRole("checkbox", { name: "Selecionar =HYPERLINK(\"https://example.invalid\")" }).check();
  await page.getByRole("button", { name: "Operações em lote (1)" }).click();
  await dialog().getByLabel("Operação").selectOption({ label: "Exportar campos selecionados" });
  await dialog().getByLabel("Nome completo").check();
  await dialog().getByRole("button", { name: "Pré-visualizar" }).click();
  await dialog().getByRole("heading", { name: "Prévia da exportação" }).waitFor();
  const downloadPromise = page.waitForEvent("download");
  await dialog().getByRole("button", { name: "Confirmar e baixar CSV" }).click();
  const download = await downloadPromise;
  const csvContents = await readFile(await download.path(), "utf8");
  assert.ok(csvContents.includes("'=HYPERLINK"), "export neutralizes formula-like values");
  const exportBatchCount = await use(school, async (db) => Number((await db.query("SELECT count(*)::int AS total FROM platform.student_admin_batches WHERE organization_id=$1 AND kind='export' AND actor_id=$2", [org, manager])).rows[0].total));
  assert.equal(exportBatchCount, 1);
  await dialog().getByRole("button", { name: "Fechar" }).click();

  const crossOrgStatus = await page.evaluate(async (organizationId) => (await fetch(`/admin/martial-arts/${organizationId}/students/import/options`)).status, otherOrg);
  assert.equal(crossOrgStatus, 403, "cross-organization access is rejected");

  const restrictedContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  try {
    const restrictedPage = await restrictedContext.newPage();
    await login(restrictedPage, restricted);
    await restrictedPage.goto(`${origin}/martial-arts/students/import`);
    await restrictedPage.getByRole("heading", { name: "Acesso negado" }).waitFor();
    const deniedStatus = await restrictedPage.evaluate(async (organizationId) => {
      const identity = await (await fetch("/auth/me")).json();
      return (await fetch(`/admin/martial-arts/${organizationId}/students/import/preview`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": identity.csrf }, body: JSON.stringify({ rows: [] }) })).status;
    }, org);
    assert.equal(deniedStatus, 403, "server rejects import preview without manage permission");
  } finally {
    await restrictedContext.close();
  }

  const postBodies = requests.filter((request) => request.url.includes("/students/import/")).map((request) => request.body);
  assert.ok(postBodies.every((body) => !body.includes("FICTITIOUS-HEALTH-PRIVATE") && !body.includes("FICTITIOUS-CSV-HEALTH")));
  assert.ok(postBodies.every((body) => !body.includes("OTHER-WORKSHEET-PRIVATE")));
  console.log("Chromium: XLSX multiaba, CSV brasileiro, privacidade dos payloads, duplicidades, reenvio idempotente, associações, bulk, exportação segura e bloqueio de acesso confirmados.");
} finally {
  await browser?.close();
  for (const child of children) child.kill("SIGTERM");
}

async function login(page, id) {
  await page.goto(origin);
  await page.getByLabel("E-mail").fill(`${id}@example.test`);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("navigation", { name: "Navegação principal" }).waitFor();
}
function safeJson(value) { try { return value ? JSON.parse(value) : null; } catch { return null; } }
function makeCsv(values) { return values.map(csvCell).join(";"); }
function csvCell(value) { return `"${String(value ?? "").replaceAll('"', '""')}"`; }

function makeWorkbook(sheets) {
  const contentOverrides = sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("");
  const sheetNodes = sheets.map((sheet, index) => `<sheet name="${xmlEscape(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("");
  const relationships = sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join("");
  const entries = [
    ["[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${contentOverrides}</Types>`],
    ["_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetNodes}</sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${relationships}</Relationships>`],
    ...sheets.map((sheet, index) => [`xl/worksheets/sheet${index + 1}.xml`, makeWorksheet(sheet.rows)]),
  ];
  return zip(entries.map(([name, data]) => [name, Buffer.from(data, "utf8")]));
}
function makeWorksheet(rows) {
  const rowNodes = rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((value, columnIndex) => {
    if (value === null || value === undefined || value === "") return "";
    return `<c r="${columnName(columnIndex)}${rowIndex + 1}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
  }).join("")}</row>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowNodes}</sheetData></worksheet>`;
}
function xmlEscape(value) { return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;"); }
function columnName(index) { let name = ""; for (let value = index + 1; value > 0; value = Math.floor((value - 1) / 26)) name = String.fromCharCode(65 + (value - 1) % 26) + name; return name; }
function zip(entries) {
  const localParts = [], centralParts = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const filename = Buffer.from(name, "utf8"), compressed = deflateRawSync(data), crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(filename.length, 26);
    localParts.push(local, filename, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(filename.length, 28); central.writeUInt32LE(offset, 42);
    centralParts.push(central, filename);
    offset += local.length + filename.length + compressed.length;
  }
  const central = Buffer.concat(centralParts), directory = Buffer.alloc(22);
  directory.writeUInt32LE(0x06054b50, 0); directory.writeUInt16LE(entries.length, 8); directory.writeUInt16LE(entries.length, 10); directory.writeUInt32LE(central.length, 12); directory.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, central, directory]);
}
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (-(crc & 1) & 0xedb88320);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
