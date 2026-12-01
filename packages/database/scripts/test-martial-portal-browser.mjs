import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest) throw new Error("Portal browser tests require isolated _test databases.");
const core = settings(domains[0]), school = settings(domains[2]);
const workspace = resolve(import.meta.dirname, "../../..");
const org = randomUUID(), adminId = randomUUID(), readerId = randomUUID(), role = `portal_fixture_${randomUUID()}`, readerRole = `portal_reader_fixture_${randomUUID()}`;
const adultId = randomUUID(), minorId = randomUUID(), siblingId = randomUUID(), guardianId = randomUUID(), secondGuardianId = randomUUID(), independentGuardianId = randomUUID(), disciplineId = randomUUID();
const adminEmail = `${adminId}@example.test`, readerEmail = `${readerId}@example.test`, adultEmail = `${adultId}@example.test`, minorEmail = `${minorId}@example.test`, siblingEmail = `${siblingId}@example.test`;
const guardianEmail = `${guardianId}@example.test`, secondGuardianEmail = `${secondGuardianId}@example.test`, independentGuardianEmail = `${independentGuardianId}@example.test`;
const adminPassword = randomBytes(24).toString("base64url"), readerPassword = randomBytes(24).toString("base64url");
const portalPassword = "PortalAlunoTeste1234!", minorPassword = "PortalMenorTeste1234!", guardianPassword = "PortalResponsavel1234!", secondGuardianPassword = "SegundoResponsavel1234!", independentGuardianPassword = "ResponsavelIndependente1234!";
const passwordHash = await hashAdminPassword(adminPassword), readerHash = await hashAdminPassword(readerPassword);
const bridge = randomBytes(32).toString("base64url"), adminBridge = randomBytes(32).toString("base64url"), authSecret = randomBytes(32).toString("base64url");
const adminOrigin = "http://admin.localhost:5173", publicOrigin = "http://localhost:4322", apiOrigin = "http://127.0.0.1:3000";
const root = `/admin/martial-arts/${org}/portal-access`;
const children = [];
let browser;

async function withDb(target, callback) {
  const domain = target === core ? "CORE" : "MARTIAL_ARTS";
  return withClient(connect(target.database, target.migrator, required(`PLATFORM_${domain}_MIGRATOR_PASSWORD`)), async (client) => {
    await verifyTarget(client, target.database);
    return callback(client);
  });
}

async function setup() {
  await withDb(core, async (db) => {
    await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Escola Portal Sintética','martial_arts')", [org]);
    await db.query("INSERT INTO platform.permissions(key) VALUES ('martial_arts.portal.manage') ON CONFLICT DO NOTHING");
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [role]);
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [readerRole]);
    await db.query("INSERT INTO platform.role_permissions(role_key,permission_key) VALUES ($1,'martial_arts.portal.manage')", [role]);
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,'Admin Portal Sintético',$2,$3)", [adminId, adminEmail, passwordHash]);
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,'Leitor Portal Sintético',$2,$3)", [readerId, readerEmail, readerHash]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [adminId, org, role]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [readerId, org, readerRole]);
  });
  await withDb(school, async (db) => {
    await db.query("INSERT INTO platform.disciplines(organization_id,id,slug,name) VALUES ($1,$2,'modalidade-portal-sintetica','Modalidade Portal Sintética')", [org, disciplineId]);
    await db.query(`INSERT INTO platform.students(organization_id,id,full_name,date_of_birth,phone,email)
      VALUES ($1,$2,'Aluno Adulto Portal Sintético','1998-02-01','+5541999990101',$3),
             ($1,$4,'Aluno Menor Portal Sintético','2015-04-01','+5541999990102',$5),
             ($1,$6,'Irmão Portal Sintético','2012-08-01','+5541999990104',$7)`, [org, adultId, adultEmail, minorId, minorEmail, siblingId, siblingEmail]);
    await db.query("INSERT INTO platform.guardians(organization_id,id,name,phone,email) VALUES ($1,$2,'Responsável Portal Sintético','+5541999990103',$3)", [org, guardianId, guardianEmail]);
    await db.query("INSERT INTO platform.guardians(organization_id,id,name,phone,email) VALUES ($1,$2,'Segundo Responsável Portal Sintético','+5541999990105',$3)", [org, secondGuardianId, secondGuardianEmail]);
    await db.query("INSERT INTO platform.guardians(organization_id,id,name,phone,email) VALUES ($1,$2,'Responsável Independente Portal Sintético','+5541999990106',$3)", [org, independentGuardianId, independentGuardianEmail]);
    await db.query(`INSERT INTO platform.student_guardians(organization_id,student_id,guardian_id,relationship,authorized_contact,responsible_payer)
      VALUES ($1,$2,$3,'responsável',true,true),($1,$4,$3,'responsável',true,true),($1,$2,$5,'responsável',true,false)`, [org, minorId, guardianId, siblingId, secondGuardianId]);
    await db.query(`INSERT INTO platform.enrollments(organization_id,student_id,discipline_id,start_date,status)
      VALUES ($1,$2,$3,'2025-01-10','active'),($1,$4,$3,'2025-02-10','active')`, [org, minorId, disciplineId, siblingId]);
  });
}

function start(command, args, cwd, extra = {}) {
  const child = spawn(command, args, { cwd: resolve(workspace, cwd), env: {
    ...process.env, NODE_ENV: "test", PLATFORM_DB_CLUSTER: "test", AUTH_SECRET: authSecret, AUTH_BRIDGE_KEY: bridge,
    AUTH_ORIGIN: "http://automotive.localhost:5173", ADMIN_AUTH_ORIGIN: adminOrigin,
    ADMIN_AUTH_BRIDGE_KEY: adminBridge, ADMIN_AUTH_API_TARGET: apiOrigin,
    MARTIAL_ARTS_APP_ORIGIN: publicOrigin, MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID: org,
    MARTIAL_ARTS_PUBLIC_API_ORIGIN: apiOrigin, ...extra,
  }, stdio: "inherit" });
  children.push(child);
  return child;
}

async function ready(url) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const response = await fetch(url, { signal: AbortSignal.timeout(1500) }).catch(() => null);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error(`Service did not become ready: ${url}`);
}

async function stop(child) {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit"); const timer = setTimeout(() => child.kill("SIGKILL"), 5000);
    child.kill("SIGTERM");
    try { await exited; } finally { clearTimeout(timer); }
  }
}

async function adminCall(page, path, method = "GET", body) {
  return page.evaluate(async (input) => {
    const identity = await (await fetch("/auth/me", { cache: "no-store" })).json();
    const headers = { "X-CSRF-Token": identity.csrf };
    const init = { method: input.method, credentials: "same-origin", cache: "no-store", headers };
    if (input.method !== "GET") { headers["Content-Type"] = "application/json"; init.body = JSON.stringify(input.body ?? {}); }
    const response = await fetch(input.path, init);
    return { status: response.status, json: await response.json().catch(() => null) };
  }, { path, method, body });
}

async function activate(page, invitationUrl, password) {
  await page.goto(invitationUrl);
  await page.getByRole("heading", { name: "Ativar acesso" }).waitFor();
  await page.getByLabel(/Crie uma senha/).fill(password);
  await page.getByLabel("Repita a senha").fill(password);
  await page.getByRole("button", { name: "Ativar acesso" }).click();
  await page.waitForURL(publicOrigin + "/portal/");
  await page.getByRole("heading", { name: /Olá,/ }).waitFor();
}

function invitation(accesses, recipientName, recipientEmail) {
  return { recipientName, recipientEmail, recipientUsername: null, identityVerified: true, accesses };
}
function studentGrant(studentId, child = false) {
  return { kind: "student", studentId, guardianId: null, personalAccess: true, academicAccess: true,
    financialAccess: false, childAccountAuthorized: child, relationshipVerified: false };
}

async function cleanup() {
  await withDb(core, async (db) => {
    await db.query("DELETE FROM platform.portal_access_events WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.portal_invitation_access WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.portal_access WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.portal_invitations WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.portal_accounts WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.sessions WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.memberships WHERE organization_id=$1", [org]);
    await db.query("DELETE FROM platform.users WHERE id=ANY($1) OR email=ANY($2)", [[adminId, readerId], [adminEmail, readerEmail, adultEmail, minorEmail, siblingEmail, guardianEmail, secondGuardianEmail, independentGuardianEmail]]);
    await db.query("DELETE FROM platform.role_permissions WHERE role_key=$1", [role]);
    await db.query("DELETE FROM platform.role_permissions WHERE role_key=$1", [readerRole]);
    await db.query("DELETE FROM platform.roles WHERE key=$1", [role]);
    await db.query("DELETE FROM platform.roles WHERE key=$1", [readerRole]);
    await db.query("DELETE FROM platform.organizations WHERE id=$1", [org]);
  });
  await withDb(school, async (db) => {
    await db.query("DELETE FROM platform.enrollments WHERE organization_id=$1 AND student_id=ANY($2)", [org, [adultId, minorId, siblingId]]);
    await db.query("DELETE FROM platform.student_guardians WHERE organization_id=$1 AND student_id=ANY($2)", [org, [adultId, minorId, siblingId]]);
    await db.query("DELETE FROM platform.students WHERE organization_id=$1 AND id=ANY($2)", [org, [adultId, minorId, siblingId]]);
    await db.query("DELETE FROM platform.guardians WHERE organization_id=$1 AND id=ANY($2)", [org, [guardianId, secondGuardianId, independentGuardianId]]);
    await db.query("DELETE FROM platform.disciplines WHERE organization_id=$1 AND id=$2", [org, disciplineId]);
  });
}

try {
  await setup();
  start(process.execPath, ["--import", "tsx", "src/main.ts"], "apps/api");
  start(process.execPath, ["node_modules/vite/bin/vite.js", "--host", "0.0.0.0", "--port", "5173"], "apps/admin");
  start("pnpm", ["--filter", "@platform/martial-arts-web", "dev"], "", { MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID: org });
  await Promise.all([ready(apiOrigin + "/health/ready"), ready(adminOrigin + "/login"), ready(publicOrigin + "/portal/login/")]);

  const { chromium } = createRequire(process.env.PLAYWRIGHT_PACKAGE_PATH ?? "/opt/browser/package.json")("playwright-core");
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const adminPage = await adminContext.newPage();
  await adminPage.goto(adminOrigin + "/login");
  await adminPage.getByLabel("E-mail").fill(adminEmail);
  await adminPage.getByLabel("Senha").fill(adminPassword);
  await adminPage.getByRole("button", { name: "Entrar", exact: true }).click();
  await adminPage.getByRole("navigation", { name: "Navegação principal" }).waitFor();
  await adminPage.getByRole("link", { name: "Portal do aluno" }).click();
  await adminPage.getByRole("heading", { name: "Acesso ao portal do aluno" }).waitFor();
  const adminRoot = await adminCall(adminPage, root);
  assert.equal(adminRoot.status, 200, `admin portal access denied: ${JSON.stringify(adminRoot)}`);

  const adminChallenge = await fetch(`${apiOrigin}/auth/challenge`, { headers: { "x-auth-bridge": adminBridge } });
  const challengeBody = await adminChallenge.json();
  const challengeCookie = adminChallenge.headers.getSetCookie()[0].split(";", 1)[0];
  const readerLogin = await fetch(`${apiOrigin}/auth/login`, { method: "POST", headers: {
    "Content-Type": "application/json", Origin: adminOrigin, "x-auth-bridge": adminBridge,
    "x-csrf-token": challengeBody.csrf, "x-auth-address": "portal-reader-fixture", Cookie: challengeCookie,
  }, body: JSON.stringify({ email: readerEmail, password: readerPassword }) });
  assert.equal(readerLogin.status, 200);
  const readerSession = readerLogin.headers.getSetCookie().find((value) => value.startsWith("platform_admin_auth_session="));
  assert.ok(readerSession);
  const readerCookie = readerSession.split(";", 1)[0];
  const readerIdentity = await fetch(`${apiOrigin}/auth/me`, { headers: { "x-auth-bridge": adminBridge, Cookie: readerCookie } });
  const readerCsrf = (await readerIdentity.json()).csrf;
  const readerSelection = await fetch(`${apiOrigin}/auth/organization/select`, { method: "POST", headers: {
    "Content-Type": "application/json", Origin: adminOrigin, "x-auth-bridge": adminBridge,
    "x-csrf-token": readerCsrf, Cookie: readerCookie,
  }, body: JSON.stringify({ organizationId: org }) });
  assert.equal(readerSelection.status, 204);
  const readerDenied = await fetch(`${apiOrigin}${root}`, { headers: {
    "x-auth-bridge": adminBridge, Cookie: readerCookie,
  } });
  assert.equal(readerDenied.status, 403, "portal access is enforced by server-side permissions");

  const unverified = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [
    { ...invitation([studentGrant(adultId)], "Unverified Portal Sintético", "unverified@example.test"), identityVerified: false },
  ] });
  assert.equal(unverified.status, 400, "identity verification is mandatory for invitations");
  const unauthorizedChild = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [
    invitation([studentGrant(minorId)], "Menor Não Autorizado Sintético", "minor-unapproved@example.test"),
  ] });
  assert.equal(unauthorizedChild.status, 409, "a minor's own account requires explicit school approval");
  const childFinance = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [
    invitation([{ ...studentGrant(minorId, true), financialAccess: true }], "Menor Financeiro Sintético", "minor-finance@example.test"),
  ] });
  assert.equal(childFinance.status, 400, "a minor account cannot receive financial access");

  const expiring = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [
    invitation([studentGrant(adultId)], "Convite Expirável Sintético", "expired@example.test"),
  ] });
  assert.equal(expiring.status, 201);
  const expiredId = expiring.json.items[0].id, expiredToken = new URL(expiring.json.items[0].invitationUrl).hash.slice(1);
  await withDb(core, (db) => db.query(`UPDATE platform.portal_invitations
    SET created_at=now()-interval '5 minutes', expires_at=now()-interval '1 minute'
    WHERE organization_id=$1 AND id=$2`, [org, expiredId]));
  const expiredInspect = await fetch(`${publicOrigin}/api/portal/auth/activation/inspect`, { method: "POST",
    headers: { "Content-Type": "application/json", Origin: publicOrigin }, body: JSON.stringify({ token: expiredToken }) });
  assert.equal(expiredInspect.status, 401, "expired invitations are unusable");
  const revokable = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [
    invitation([studentGrant(adultId)], "Convite Revogável Sintético", "revoked@example.test"),
  ] });
  assert.equal(revokable.status, 201);
  const revokedId = revokable.json.items[0].id, revokedToken = new URL(revokable.json.items[0].invitationUrl).hash.slice(1);
  assert.equal((await adminCall(adminPage, `${root}/invitations/${revokedId}/revoke`, "POST")).status, 201);
  const revokedInspect = await fetch(`${publicOrigin}/api/portal/auth/activation/inspect`, { method: "POST",
    headers: { "Content-Type": "application/json", Origin: publicOrigin }, body: JSON.stringify({ token: revokedToken }) });
  assert.equal(revokedInspect.status, 401, "revoked invitations are unusable");

  await adminPage.getByLabel("Alunos (use Ctrl ou Command para selecionar vários)").selectOption([adultId, minorId, siblingId]);
  await adminPage.getByLabel(/A escola autorizou conta individual/).check();
  await adminPage.getByLabel(/Confirmei a identidade/).check();
  await adminPage.getByRole("button", { name: "Gerar convite" }).click();
  await adminPage.getByText("3 convite(s) gerado(s)").waitFor();
  const invitationRows = await adminPage.locator(".portal-admin-links li").evaluateAll((rows) => rows.map((row) => ({
    label: row.querySelector("span")?.textContent ?? "", url: row.querySelector("input")?.value ?? "",
  })));
  assert.equal(invitationRows.length, 3, "the admin can issue a bulk batch of individual links");
  const adultInvite = invitationRows.find(({ label }) => label.includes(adultEmail))?.url;
  const minorInvite = invitationRows.find(({ label }) => label.includes(minorEmail))?.url;
  assert.ok(adultInvite && minorInvite);

  const urlsSeen = [];
  const adultContext = await browser.newContext({ viewport: { width: 375, height: 850 } });
  const adultPage = await adultContext.newPage();
  adultPage.on("request", (request) => urlsSeen.push(request.url()));
  await activate(adultPage, adultInvite, portalPassword);
  await adultPage.getByRole("link", { name: "Abrir acesso" }).first().click();
  await adultPage.getByRole("heading", { name: "Dados pessoais" }).waitFor();
  await adultPage.getByRole("heading", { name: "Informações acadêmicas" }).waitFor();
  assert.equal(await adultPage.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true, "portal is usable at mobile width");
  const adultCookies = await adultContext.cookies(publicOrigin);
  const adultSession = adultCookies.find(({ name }) => name === "martial_portal_session");
  assert.ok(adultSession?.httpOnly && adultSession.sameSite === "Lax");
  assert.equal(await adultPage.evaluate(() => document.cookie.includes("martial_portal_session")), false);
  const adultSessionToken = adultSession.value;
  const crossAdmin = await fetch(`${apiOrigin}${root}`, { headers: {
    "x-auth-bridge": adminBridge, Origin: adminOrigin, Cookie: `platform_admin_auth_session=${adultSessionToken}`,
  } });
  assert.equal(crossAdmin.status, 401, "a portal session cannot authenticate an admin endpoint");
  const crossPortal = await fetch(`${apiOrigin}/portal/auth/me`, { headers: {
    "x-auth-bridge": bridge, Cookie: `martial_portal_session=${(await adminContext.cookies(adminOrigin)).find(({ name }) => name === "platform_admin_auth_session")?.value ?? ""}`,
  } });
  assert.equal(crossPortal.status, 401, "an admin session cannot authenticate the student portal");
  const missingCsrf = await adultPage.evaluate(async () => (await fetch("/api/portal/auth/password/change", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: "x", newPassword: "x" }),
  })).status);
  assert.equal(missingCsrf, 403, "portal password changes require CSRF");
  const activationToken = new URL(adultInvite).hash.slice(1);
  const reused = await adultPage.evaluate(async (token) => (await fetch("/api/portal/auth/activation/inspect", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }),
  })).status, activationToken);
  assert.equal(reused, 401, "activation links are single use");
  assert.equal(urlsSeen.some((url) => url.includes(activationToken)), false, "invitation token does not appear in request URLs");
  await adultPage.goto(publicOrigin + "/portal/perfil/");
  await adultPage.getByLabel("Senha atual").fill(portalPassword);
  await adultPage.getByLabel("Nova senha (mínimo de 14 bytes)").fill("PortalAlunoNovaSenha1234!");
  await adultPage.getByLabel("Repita a nova senha").fill("PortalAlunoNovaSenha1234!");
  await adultPage.getByRole("button", { name: "Alterar senha" }).click();
  await adultPage.getByText("Senha alterada. As outras sessões do portal foram encerradas.").waitFor();

  const minorContext = await browser.newContext({ viewport: { width: 768, height: 900 } });
  const minorPage = await minorContext.newPage();
  await activate(minorPage, minorInvite, minorPassword);
  await minorPage.getByRole("link", { name: "Abrir acesso" }).waitFor();
  const minorFinancial = await withDb(core, async (db) => db.query(`SELECT financial_access FROM platform.portal_access
    WHERE organization_id=$1 AND student_id=$2 AND access_kind='student' AND revoked_at IS NULL`, [org, minorId]));
  assert.equal(minorFinancial.rows[0].financial_access, false, "an individual minor account never receives financial scope");

  const guardianAccesses = [minorId, siblingId].flatMap((studentId) => [
    { kind: "guardian", studentId, guardianId, personalAccess: false, academicAccess: true,
      financialAccess: false, childAccountAuthorized: false, relationshipVerified: true },
    { kind: "payer", studentId, guardianId, personalAccess: false, academicAccess: false,
      financialAccess: true, childAccountAuthorized: false, relationshipVerified: true },
  ]);
  const guardianInvite = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [invitation(
    guardianAccesses, "Responsável Portal Sintético", guardianEmail)] });
  assert.equal(guardianInvite.status, 201, JSON.stringify(guardianInvite.json));
  const guardianUrl = guardianInvite.json.items[0].invitationUrl;
  const guardianContext = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const guardianPage = await guardianContext.newPage();
  await activate(guardianPage, guardianUrl, guardianPassword);
  await guardianPage.getByRole("link", { name: "Abrir acesso" }).first().click();
  await guardianPage.getByRole("heading", { name: "Informações acadêmicas" }).waitFor();
  await guardianPage.getByText("Modalidade Portal Sintética").waitFor();
  await guardianPage.getByRole("heading", { name: "Acesso financeiro" }).waitFor();
  assert.equal(await guardianPage.getByRole("heading", { name: "Dados pessoais" }).count(), 0, "academic and payer access does not expose personal records");
  const idor = await guardianPage.evaluate(async (id) => (await fetch(`/api/portal/dependents/${id}/academic`)).status, adultId);
  assert.equal(idor, 403, "guardian access cannot read an unrelated student's academic data");
  await guardianPage.goto(publicOrigin + "/portal/");
  await guardianPage.getByRole("link", { name: "Abrir acesso" }).nth(1).waitFor();
  assert.equal(await guardianPage.getByRole("link", { name: "Abrir acesso" }).count(), 2, "a guardian account can see multiple dependents");
  const siblingGrantIds = await withDb(core, async (db) => (await db.query(`SELECT a.id FROM platform.portal_access a
    JOIN platform.users u ON u.id=a.user_id WHERE a.organization_id=$1 AND u.email=$2 AND a.student_id=$3 AND a.revoked_at IS NULL`,
  [org, guardianEmail, siblingId])).rows.map((row) => row.id));
  assert.ok(siblingGrantIds.length > 0);
  for (const accessId of siblingGrantIds) assert.equal((await adminCall(adminPage, `${root}/access/${accessId}/revoke`, "POST")).status, 201);
  await guardianPage.goto(publicOrigin + "/portal/");
  await guardianPage.getByRole("link", { name: "Abrir acesso" }).first().waitFor();
  assert.equal(await guardianPage.getByRole("link", { name: "Abrir acesso" }).count(), 1,
    "revoking every grant removes only that dependent from the guardian's portal");

  const secondGuardianInvite = await adminCall(adminPage, `${root}/invitations`, "POST", { invitations: [invitation([{
    kind: "guardian", studentId: minorId, guardianId: secondGuardianId, personalAccess: false, academicAccess: true,
    financialAccess: false, childAccountAuthorized: false, relationshipVerified: true,
  }], "Segundo Responsável Portal Sintético", secondGuardianEmail)] });
  assert.equal(secondGuardianInvite.status, 201, JSON.stringify(secondGuardianInvite.json));
  const secondGuardianContext = await browser.newContext({ viewport: { width: 1024, height: 900 } });
  const secondGuardianPage = await secondGuardianContext.newPage();
  await activate(secondGuardianPage, secondGuardianInvite.json.items[0].invitationUrl, secondGuardianPassword);
  assert.equal(await secondGuardianPage.getByRole("link", { name: "Abrir acesso" }).count(), 1, "a second verified guardian can access the same student independently");
  const linkedGuardians = await withDb(core, async (db) => (await db.query(`SELECT count(DISTINCT user_id)::int AS count FROM platform.portal_access
    WHERE organization_id=$1 AND student_id=$2 AND access_kind='guardian' AND revoked_at IS NULL`, [org, minorId])).rows[0].count);
  assert.equal(linkedGuardians, 2, "one student can be linked to multiple verified guardian accounts");

  await adminPage.locator(".stock-form select").first().selectOption("guardian");
  await adminPage.locator(".stock-form select").nth(1).selectOption(independentGuardianId);
  await adminPage.getByLabel("Criar conta sem liberar dados de alunos").check();
  await adminPage.getByLabel(/Confirmei a identidade/).check();
  await adminPage.getByRole("button", { name: "Gerar convite" }).click();
  await adminPage.getByText("1 convite(s) gerado(s)").waitFor();
  const independentLink = await adminPage.locator(".portal-admin-links li").filter({ hasText: independentGuardianEmail }).locator("input").inputValue();
  const independentGuardianPage = await (await browser.newContext()).newPage();
  await activate(independentGuardianPage, independentLink, independentGuardianPassword);
  await independentGuardianPage.getByText("A escola ainda não vinculou um aluno a esta conta.").waitFor();
  assert.equal(await independentGuardianPage.getByRole("link", { name: "Abrir acesso" }).count(), 0,
    "a guardian can activate independently without receiving access to student records");

  const guardianUser = await withDb(core, async (db) => (await db.query("SELECT id FROM platform.users WHERE email=$1", [guardianEmail])).rows[0]);
  const recovery = await adminCall(adminPage, `${root}/recovery`, "POST", { userId: guardianUser.id, identityVerified: true });
  assert.equal(recovery.status, 201, JSON.stringify(recovery.json));
  const recoveryPage = await (await browser.newContext()).newPage();
  await recoveryPage.goto(recovery.json.invitationUrl);
  await recoveryPage.getByRole("heading", { name: "Redefinir senha" }).waitFor();
  await recoveryPage.getByLabel("Nova senha (mínimo de 14 caracteres)").fill("ResponsavelNovaSenha1234!");
  await recoveryPage.getByLabel("Repita a senha").fill("ResponsavelNovaSenha1234!");
  await recoveryPage.getByRole("button", { name: "Salvar nova senha" }).click();
  await recoveryPage.waitForURL(publicOrigin + "/portal/login/?recuperado=1");
  await recoveryPage.getByLabel("E-mail ou usuário").fill(guardianEmail);
  await recoveryPage.getByLabel("Senha").fill("ResponsavelNovaSenha1234!");
  await recoveryPage.getByRole("button", { name: "Entrar" }).click();
  await recoveryPage.waitForURL(publicOrigin + "/portal/");
  await recoveryPage.getByRole("heading", { name: /Olá,/ }).waitFor();

  const suspend = await adminCall(adminPage, `${root}/accounts/${guardianUser.id}/status`, "POST", { status: "suspended" });
  assert.equal(suspend.status, 201, JSON.stringify(suspend.json));
  const suspended = await recoveryPage.evaluate(async () => (await fetch("/api/portal/auth/me", { cache: "no-store" })).status);
  assert.equal(suspended, 401, "suspension revokes portal sessions immediately");
  const invalidOrigin = await fetch(`${apiOrigin}/portal/auth/activation/inspect`, { method: "POST", headers: {
    "Content-Type": "application/json", "x-auth-bridge": bridge, Origin: "http://attacker.invalid",
  }, body: JSON.stringify({ token: "x".repeat(43) }) });
  assert.equal(invalidOrigin.status, 403, "mutating portal requests require the configured origin");

  let rateStatus = 0;
  for (let attempt = 0; attempt < 10; attempt++) {
    const challenge = await fetch(`${apiOrigin}/portal/auth/challenge`, { headers: { "x-auth-bridge": bridge } });
    const challengeData = await challenge.json();
    const challengeCookie = challenge.headers.getSetCookie().find((value) => value.startsWith("martial_portal_login="));
    const login = await fetch(`${apiOrigin}/portal/auth/login`, { method: "POST", headers: {
      "Content-Type": "application/json", Origin: publicOrigin, "x-auth-bridge": bridge,
      "x-csrf-token": challengeData.csrf, "x-auth-address": `portal-rate-fixture-${org}`,
      Cookie: challengeCookie.split(";", 1)[0],
    }, body: JSON.stringify({ identifier: `unknown-${attempt}@example.test`, password: "invalid" }) });
    rateStatus = login.status;
  }
  assert.equal(rateStatus, 429, "portal login attempts are rate limited by address");

  console.info("Portal Chromium + PostgreSQL _test: bulk invitations, identity/minor safeguards, expiry/revocation/single use, student and guardian/payer scopes, independent guardians, dependent revocation, multiple dependents/guardians, RBAC, CSRF, audience isolation, recovery, rate limits and suspension passed.");
} finally {
  await browser?.close();
  for (const child of children) await stop(child).catch(() => child.kill("SIGKILL"));
  await cleanup().catch((error) => console.error("Synthetic portal fixture cleanup failed:", error));
}
