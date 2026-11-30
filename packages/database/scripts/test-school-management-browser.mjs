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
const [org, otherOrg, manager, restricted, student, discipline] = Array.from({ length: 6 }, randomUUID);
const password = randomBytes(24).toString("base64url");
const hash = await hashAdminPassword(password);
const browserOrigin = { AUTH_SECRET: randomBytes(32).toString("base64url"), ADMIN_AUTH_BRIDGE_KEY: randomBytes(32).toString("base64url"), ADMIN_AUTH_ORIGIN: origin };
const screenshotDir = process.env.ADMIN_SCREENSHOT_DIR;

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
    const permissions = ["students.read", ...(index ? ["attendance.assigned.read", "attendance.assigned.manage"] : ["charges.manage","charges.read","payments.read","payments.manage","plans.read","plans.manage",
      "disciplines.read","instructors.read","graduation.read","graduation.manage","exams.read","exams.manage",
      "settings.read","inquiries.read","inquiries.manage","assessments.configure","assessments.manage","assessments.review"])]
      .map(key => `martial_arts.${key}`);
    await db.query("INSERT INTO platform.role_permissions SELECT $1, unnest($2::text[])", [roles[index], permissions]);
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,'Operador de teste',$2,$3)", [id, `${id}@example.test`, hash]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [id, org, roles[index]]);
  }
});
await use(school, async db => {
  await db.query("INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES ($1,$2,'Aluno sintético','2000-01-01')", [org, student]);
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
  await db.query("INSERT INTO platform.enrollments(organization_id,student_id,discipline_id,start_date,status) VALUES ($1,$2,$3,'2026-01-01','active')", [org,student,discipline]);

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
  await go('plans');
  await button('Criar plano').click();
  await dialog().getByLabel('Nome', { exact: true }).fill('Plano sintético');
  await dialog().getByLabel('Preço (R$)', { exact: true }).fill('120,00');
  await dialog().getByLabel('Modalidade sintética').check();
  await dialog().getByRole('button', { name: 'Salvar plano' }).click();
  await dialog().getByText('Plano salvo.').waitFor();
  await page.keyboard.press('Escape');
  await button('Atribuir plano a aluno').click();
  const studentPicker = dialog().getByRole('combobox', { name: 'Aluno', exact: true });
  await studentPicker.fill('Aluno sintético');
  await dialog().getByRole('option', { name: /Aluno sintético/ }).waitFor();
  await studentPicker.press('ArrowDown');
  await studentPicker.press('Enter');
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
  await button('Editar plano').click();
  await dialog().getByLabel('Preço (R$)').fill('140,00');
  await dialog().getByRole('button', { name: 'Salvar plano' }).click();
  await page.getByRole('cell', { name: /140,00/ }).waitFor();
  await page.getByRole('cell', { name: /100,00/ }).waitFor();
  await button('Duplicar plano').click();
  await dialog().getByLabel('Nome', { exact: true }).fill('Cópia sintética');
  await dialog().getByRole('button', { name: 'Salvar plano' }).click();
  await dialog().getByText('Plano salvo.').waitFor();
  await page.keyboard.press('Escape');
  await page.getByRole('row', { name: /Plano sintético.*140,00/ }).getByRole('button', { name: 'Arquivar plano' }).click();
  await dialog().getByRole('button', { name: 'Confirmar arquivar' }).click();
  await page.getByRole('cell', { name: 'Arquivado' }).waitFor();
  await go('finance');
  await page.getByRole('columnheader', { name: 'Responsável pagador' }).waitFor();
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
  await page.getByRole('cell', { name: 'Sem graduação', exact: true }).waitFor();
  await page.getByRole('link', { name: 'Abrir histórico' }).click();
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

  console.log('Chromium: seleção de aluno, cobranças, planos, graduação, avaliação e recusa de acesso confirmados.');
} finally {
  await browser?.close();
  for (const child of children) child.kill();
}
