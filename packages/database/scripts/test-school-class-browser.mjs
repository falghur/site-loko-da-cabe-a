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
const [org, discipline, klass, inactiveClass, student, other, unenrolledStudent, manager, restricted, instructor, enrollment] = Array.from({ length: 11 }, randomUUID);
const password = randomBytes(24).toString("base64url");
const hash = await hashAdminPassword(password);
const browserOrigin = { AUTH_SECRET: randomBytes(32).toString("base64url"), ADMIN_AUTH_BRIDGE_KEY: randomBytes(32).toString("base64url"), ADMIN_AUTH_ORIGIN: origin };
const screenshotDir = process.env.ADMIN_SCREENSHOT_DIR;

async function use(target, work) {
  const client = connect(target.database, target.migrator, required(`PLATFORM_${target === core ? "CORE" : "MARTIAL_ARTS"}_MIGRATOR_PASSWORD`));
  await withClient(client, async (db) => { await verifyTarget(db, target.database); await work(db); });
}

await use(core, async (db) => {
  const roles = [`class_smoke_${org}`, `class_read_${org}`];
  await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Escola fictícia de teste','martial_arts')", [org]);
  for (const [index, id] of [manager, restricted].entries()) {
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [roles[index]]);
    const permissions = ["classes.read", "students.read", "guardians.read", "enrollments.read",
      ...(index ? [] : ["classes.manage", "enrollments.manage", "disciplines.read", "instructors.read"])].map((key) => `martial_arts.${key}`);
    await db.query("INSERT INTO platform.role_permissions SELECT $1, unnest($2::text[])", [roles[index], permissions]);
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,'Operador de teste',$2,$3)", [id, `${id}@example.test`, hash]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [id, org, roles[index]]);
  }
});
await use(school, async (db) => {
  await db.query("INSERT INTO platform.disciplines(organization_id,id,slug,name) VALUES ($1,$2,'modalidade-teste','Modalidade de teste')", [org, discipline]);
  await db.query("INSERT INTO platform.instructors(organization_id,id,name) VALUES ($1,$2,'Professor de teste')", [org, instructor]);
  await db.query("INSERT INTO platform.classes(organization_id,id,discipline_id,name,capacity) VALUES ($1,$2,$3,'Turma de teste',1)", [org, klass, discipline]);
  await db.query("INSERT INTO platform.classes(organization_id,id,discipline_id,name,capacity,active) VALUES ($1,$2,$3,'Turma inativa de teste',5,false)", [org, inactiveClass, discipline]);
  await db.query("INSERT INTO platform.class_instructors(organization_id,class_id,instructor_id) VALUES ($1,$2,$3)", [org, klass, instructor]);
  await db.query("INSERT INTO platform.class_weekly_sessions(organization_id,class_id,weekday,starts_at,ends_at) VALUES ($1,$2,1,'17:00','18:00')", [org, klass]);
  for (const [index, id] of [student, other, unenrolledStudent].entries()) {
    await db.query("INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES ($1,$2,$3,'2000-01-01')", [org, id, ["Ana de teste", "Bruno de teste", "Carla sem matrícula"][index]]);
    if (index < 2) await db.query("INSERT INTO platform.enrollments(organization_id,id,student_id,discipline_id,start_date,status) VALUES ($1,$2,$3,$4,'2025-01-01','active')",
      [org, index ? randomUUID() : enrollment, id, discipline]);
  }
  const session = randomUUID(), level = randomUUID();
  await db.query("INSERT INTO platform.class_sessions(organization_id,id,class_id,session_date,starts_at,ends_at) VALUES ($1,$2,$3,'2025-05-01','17:00','18:00')", [org, session, klass]);
  await db.query("INSERT INTO platform.attendance(organization_id,session_id,student_id,status,updated_by) VALUES ($1,$2,$3,'present',$4)", [org, session, student, manager]);
  await db.query("INSERT INTO platform.progression_levels(organization_id,id,discipline_id,name,display_order) VALUES ($1,$2,$3,'Nível de teste',0)", [org, level, discipline]);
  await db.query("INSERT INTO platform.progression_events(organization_id,student_id,discipline_id,new_level_id,promotion_date,actor_id,event_type) VALUES ($1,$2,$3,$4,'2025-05-01',$5,'initial')",
    [org, student, discipline, level, manager]);
  await db.query("INSERT INTO platform.charges(organization_id,student_id,kind,description,original_cents,due_date,created_by) VALUES ($1,$2,'other','Cobrança de teste',100,'2025-05-01',$3)", [org, student, manager]);
});

const children = [
  spawn(process.execPath, ["--import","tsx","src/main.ts"], { cwd: "/workspace/apps/api", env: {...process.env,...browserOrigin,NODE_ENV:"test"}, stdio:"ignore" }),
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
  await Promise.all([ready(api+"/health/ready"),ready(origin+"/login")]);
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
    if (screenshotDir) await page.screenshot({path:`${screenshotDir}/${name}.png`});
  }
  async function back(page, name, path) {
    const control = page.getByRole("link",{name});
    await control.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL(origin+path);
  }
  const page=await login(manager);
  const assign = (browserPage, target) => browserPage.evaluate(async ({org,klass,target})=>{
    const user=await (await fetch("/auth/me")).json();
    const response=await fetch(`/admin/martial-arts/${org}/classes/${klass}/students/${target}`,
      {method:"PUT",headers:{"Content-Type":"application/json","X-CSRF-Token":user.csrf},body:JSON.stringify({assigned:true})});
    return {status:response.status, body:await response.json()};
  },{org,klass,target});
  if (process.env.CLASS_CAPACITY_ONLY === "1") {
    await page.goto(`${origin}/martial-arts/classes/${klass}`);
    assert.equal((await assign(page,student)).status,200);
    assert.equal((await assign(page,other)).status,409);
    await page.getByRole("button",{name:"Editar turma",exact:true}).click();
    await page.getByLabel("Capacidade (opcional)").fill("");
    const saved = page.waitForResponse(response => response.request().method() === "PUT" &&
      response.url().endsWith(`/classes/${klass}`));
    await page.getByRole("button",{name:"Salvar alterações"}).click();
    const result = await saved;
    assert.equal(result.status(),200,await result.text());
    await page.getByRole("button",{name:"Fechar",exact:true}).last().click();
    await page.getByRole("region",{name:"Resumo da turma"}).getByText("Sem limite",{exact:true}).first().waitFor();
    assert.equal((await assign(page,other)).status,200);
    await page.reload();
    await page.getByRole("button",{name:"Editar turma",exact:true}).click();
    await page.getByLabel("Capacidade (opcional)").fill("2");
    const capped = page.waitForResponse(response => response.request().method() === "PUT" &&
      response.url().endsWith(`/classes/${klass}`));
    await page.getByRole("button",{name:"Salvar alterações"}).click();
    const cappedResult = await capped;
    assert.equal(cappedResult.status(),200,await cappedResult.text());
    await page.getByRole("button",{name:"Fechar",exact:true}).last().click();
    await page.getByRole("region",{name:"Resumo da turma"}).locator("div").filter({hasText:"Capacidade"}).getByText("2",{exact:true}).waitFor();
    console.log("Capacidade opcional: limite removido no Admin, dois vínculos aceitos e limite configurado novamente.");
  } else {
  await page.goto(origin+"/martial-arts/students");
  const search=page.getByRole("searchbox",{name:"Buscar aluno"});
  await search.pressSequentially("Ana");
  await page.getByRole("table",{name:"Alunos cadastrados"}).getByText("Ana de teste").waitFor();
  assert.equal(await page.getByText("Bruno de teste",{exact:true}).count(),0);
  assert(await search.evaluate(input=>document.activeElement===input && getComputedStyle(input).borderStyle==="solid" && input.offsetHeight>=44));
  await capture(page,"alunos-desktop-claro");
  await page.getByRole("button",{name:"Usar tema escuro"}).click();
  await search.focus();
  assert.equal(await page.locator("html").getAttribute("data-theme"),"dark");
  await capture(page,"alunos-desktop-escuro");
  await page.getByRole("link",{name:"Abrir ficha de Ana de teste"}).click();
  await page.reload();
  await page.getByRole("heading",{name:"Ana de teste"}).waitFor();
  await back(page,"Voltar aos alunos","/martial-arts/students");
  await page.goto(origin+"/martial-arts/classes");
  await page.getByRole("link",{name:"Abrir turma Turma de teste"}).click();
  await page.getByRole("heading",{name:"Turma de teste"}).waitFor();
  await page.goto(`${origin}/martial-arts/classes/${inactiveClass}`);
  await page.getByText("Modalidade de teste · Inativa",{exact:true}).waitFor();
  await page.goto(`${origin}/martial-arts/classes/${klass}`);
  await page.getByText("Professor de teste",{exact:true}).waitFor();
  await page.getByText(/17:00 às 18:00/).waitFor();
  const facts=page.getByRole("region",{name:"Resumo da turma"});
  const count = () => facts.locator("div").filter({hasText:"Alunos vinculados"}).locator("dd").textContent();
  assert.equal(await count(),"0");
  await page.getByRole("searchbox",{name:"Buscar aluno"}).fill("Carla");
  await page.getByRole("link",{name:"Ir para matrículas"}).waitFor();
  await page.getByRole("link",{name:"Ir para matrículas"}).click();
  await page.waitForURL(origin+"/martial-arts/enrollments");
  await page.goto(`${origin}/martial-arts/classes/${klass}`);
  await page.getByRole("heading",{name:"Turma de teste"}).waitFor();
  await page.getByRole("searchbox",{name:"Buscar aluno"}).fill("Ana");
  await page.getByRole("button",{name:"Adicionar",exact:true}).click();
  await page.getByText("Aluno vinculado à turma.",{exact:true}).waitFor();
  await facts.locator("div").filter({hasText:"Alunos vinculados"}).getByText("1",{exact:true}).waitFor();
  const duplicate=await assign(page,student), full=await assign(page,other);
  assert.equal(duplicate.status,409);assert.match(duplicate.body.erro,/já está vinculado/);
  assert.equal(full.status,409);assert.match(full.body.erro,/capacidade/);
  page.once("dialog",dialog=>dialog.accept());
  await page.getByRole("button",{name:"Remover",exact:true}).click();
  await page.getByText(/A matrícula foi preservada/).waitFor();
  await facts.locator("div").filter({hasText:"Alunos vinculados"}).getByText("0",{exact:true}).waitFor();
  await page.setViewportSize({width:390,height:844});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  await capture(page,"turma-mobile");
  await page.reload();
  await page.getByRole("heading",{name:"Turma de teste"}).waitFor();
  await back(page,"Voltar às turmas","/martial-arts/classes");
  const readOnly=await login(restricted);
  await readOnly.goto(`${origin}/martial-arts/classes/${klass}`);
  await readOnly.getByRole("heading",{name:"Turma de teste"}).waitFor();
  assert.equal((await assign(readOnly,student)).status,403);
  await use(school,async (db)=>{
    const {rows:[row]}=await db.query(`SELECT
      (SELECT count(*)::int FROM platform.students WHERE organization_id=$1 AND id=$2) AS student,
      (SELECT count(*)::int FROM platform.enrollments WHERE organization_id=$1 AND id=$3 AND status='active') AS enrollment,
      (SELECT count(*)::int FROM platform.enrollment_classes WHERE organization_id=$1 AND enrollment_id=$3 AND class_id=$4 AND ended_at IS NOT NULL) AS history,
      (SELECT count(*)::int FROM platform.attendance WHERE organization_id=$1 AND student_id=$2) AS attendance,
      (SELECT count(*)::int FROM platform.progression_events WHERE organization_id=$1 AND student_id=$2) AS progression,
      (SELECT count(*)::int FROM platform.charges WHERE organization_id=$1 AND student_id=$2) AS charges`,[org,student,enrollment,klass]);
    assert.deepEqual(row,{student:1,enrollment:1,history:1,attendance:1,progression:1,charges:1});
  });
  console.log("Chromium: busca, temas, ficha, voltar por teclado, capacidade, duplicidade, remoção, contagens, RBAC e histórico preservado.");
  }
} finally {
  await browser?.close();
  for (const child of children) child.kill();
}
