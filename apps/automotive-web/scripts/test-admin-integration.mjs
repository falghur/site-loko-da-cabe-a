import assert from "node:assert/strict";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { createDatabasePool, getDatabaseUrl } from "./database.mjs";
import argon2 from "argon2";

const databaseUrl = getDatabaseUrl({ testOnly: true });
const origin = await findOrigin();
const secret = randomBytes(32).toString("base64url");
const adminEmail = "admin-goal03@example.test";
const disabledEmail = "disabled-goal03@example.test";
const password = "Integration-only-test-password-96";
const target = new URL(databaseUrl);
if (
  target.hostname !== "postgres-test" ||
  !["", "5432"].includes(target.port) ||
  target.pathname !== "/automotive_test" ||
  target.username !== "automotive_test" ||
  target.search || target.hash
) throw new Error("Use a conexão isolada do serviço postgres-test do Compose.");

const runtimeDatabaseUrl = process.env.TEST_LEGACY_RUNTIME_DATABASE_URL;
if (!runtimeDatabaseUrl) throw new Error("Configure TEST_LEGACY_RUNTIME_DATABASE_URL.");
let runtimeTarget;
try {
  runtimeTarget = new URL(runtimeDatabaseUrl);
} catch {
  throw new Error("TEST_LEGACY_RUNTIME_DATABASE_URL inválida.");
}
if (
  !["postgres:", "postgresql:"].includes(runtimeTarget.protocol) ||
  runtimeTarget.hostname !== target.hostname || runtimeTarget.port !== target.port ||
  runtimeTarget.pathname !== target.pathname ||
  runtimeTarget.username !== "platform_automotive_legacy_runtime_test" ||
  runtimeTarget.search || runtimeTarget.hash
) throw new Error("Destino runtime legado de teste incompatível.");

const testPool = createDatabasePool(databaseUrl);
let verifiedTarget = false;
let serverProcess;
let activeSessionToken;
let activeSessionId;
let adminId;
let disabledId;

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

async function findOrigin() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const address = probe.address();
  if (!address || typeof address === "string") throw new Error("Porta local indisponível.");
  await new Promise((resolve) => probe.close(resolve));
  // The standalone Astro adapter uses localhost when no proxy domains are configured.
  return `http://localhost:${address.port}`;
}

function startServer() {
  serverProcess = spawn(process.execPath, ["./dist/server/entry.mjs"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "test",
      DATABASE_URL: runtimeDatabaseUrl,
      DATABASE_SSL: "disable",
      APP_ORIGIN: origin,
      APP_SECRET: secret,
      HOST: "127.0.0.1",
      PORT: new URL(origin).port,
    },
    stdio: "ignore",
  });
}

async function stopServer() {
  if (!serverProcess || serverProcess.exitCode !== null) return;
  const current = serverProcess;
  serverProcess = undefined;
  current.kill("SIGTERM");
  await Promise.race([
    new Promise((resolve) => current.once("exit", resolve)),
    new Promise((resolve) => setTimeout(resolve, 5_000)),
  ]);
  if (current.exitCode === null) current.kill("SIGKILL");
}

async function waitForServer() {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (serverProcess?.exitCode !== null) throw new Error("Servidor de integração encerrou durante a inicialização.");
    try {
      const response = await fetch(`${origin}/admin/login`, { redirect: "manual" });
      if (response.status === 200 || response.status === 503) return response;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  throw new Error("Servidor de integração não iniciou a tempo.");
}

function firstCookie(response, cookieName) {
  const value = response.headers.getSetCookie().find((cookie) => cookie.startsWith(`${cookieName}=`));
  return value?.split(";", 1)[0];
}

function csrfFromHtml(html) {
  const match = html.match(/name="csrf" value="([^"]+)"/);
  assert.ok(match, "CSRF escondido não apareceu no formulário.");
  return match[1];
}

async function login(email, attemptPassword, options = {}) {
  const formResponse = await fetch(`${origin}/admin/login`, { redirect: "manual" });
  const html = await formResponse.text();
  const csrf = csrfFromHtml(html);
  const csrfCookie = firstCookie(formResponse, "prime_admin_login_csrf");
  const body = new URLSearchParams({ email, password: attemptPassword, csrf: options.csrf ?? csrf });
  return fetch(`${origin}/api/admin/login`, {
    method: "POST",
    redirect: "manual",
    headers: {
      Origin: origin,
      Cookie: options.cookieOverride ?? csrfCookie ?? "",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });
}

async function insertTestAdmin(email, active = true) {
  const passwordHash = await argon2.hash(password, {
    type: argon2.argon2id,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
    hashLength: 32,
  });
  const result = await testPool.query(
    "INSERT INTO admin_users (name, email, password_hash, is_active) VALUES ($1, $2, $3, $4) RETURNING id",
    [email.startsWith("disabled") ? "Conta desativada de teste" : "Admin de integração", email, passwordHash, active],
  );
  return result.rows[0].id;
}

async function main() {
  const { rows: [identity] } = await testPool.query(`
    SELECT current_database() = 'automotive_test'
      AND current_user = 'automotive_test'
      AND current_setting('platform.cluster_kind', true) = 'test'
      AND to_regnamespace('platform_test_identity') IS NOT NULL AS valid
  `);
  if (identity?.valid !== true) throw new Error("Banco de integração não provisionado no cluster de teste.");
  verifiedTarget = true;
  const migration = spawn(process.execPath, ["./scripts/migrate.mjs", "--test"], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL: "", TEST_DATABASE_URL: databaseUrl },
    stdio: "inherit",
  });
  const migrationCode = await new Promise((resolve) => migration.once("exit", resolve));
  assert.equal(migrationCode, 0, "Migrations de teste falharam.");

  await testPool.query("DELETE FROM admin_sessions");
  await testPool.query("DELETE FROM admin_users");
  await testPool.query("DELETE FROM admin_login_limits");
  adminId = await insertTestAdmin(adminEmail);
  disabledId = await insertTestAdmin(disabledEmail, false);

  startServer();
  const ready = await waitForServer();
  assert.equal(ready.status, 200, "Tela de login indisponível; verifique APP_SECRET e APP_ORIGIN.");
  const readyHtml = await ready.text();
  assert.match(readyHtml, /autocomplete="username"/);
  assert.match(readyHtml, /autocomplete="current-password"/);
  assert.match(readyHtml, /Mostrar/);
  assert.match(readyHtml, /noindex, nofollow/);

  const anonymous = await fetch(`${origin}/admin`, { redirect: "manual" });
  assert.equal(anonymous.status, 303, "Acesso anônimo ao dashboard não foi redirecionado.");

  const invalidSession = await fetch(`${origin}/admin`, {
    redirect: "manual",
    headers: { Cookie: "prime_admin_session=invalid-token" },
  });
  assert.equal(invalidSession.status, 303, "Sessão inválida não foi negada.");

  const badPassword = await login(adminEmail, "incorrect-integration-password");
  assert.equal(badPassword.status, 303);
  assert.match(badPassword.headers.get("location") ?? "", /erro=1/);
  const unknownUser = await login("unknown-goal03@example.test", "incorrect-integration-password");
  assert.equal(unknownUser.status, 303);
  assert.match(unknownUser.headers.get("location") ?? "", /erro=1/);
  const disabled = await login(disabledEmail, password);
  assert.equal(disabled.status, 303);
  assert.match(disabled.headers.get("location") ?? "", /erro=1/);

  const missingCsrf = await login(adminEmail, password, { csrf: "invalid" });
  assert.equal(missingCsrf.status, 403, "Login sem CSRF não foi negado.");
  const wrongOrigin = await fetch(`${origin}/api/admin/login`, {
    method: "POST",
    headers: { Origin: "https://attacker.invalid", "Content-Type": "application/x-www-form-urlencoded" },
    body: "email=admin-goal03%40example.test&password=irrelevant&csrf=invalid",
    redirect: "manual",
  });
  assert.equal(wrongOrigin.status, 403, "Login cross-origin não foi negado.");

  const valid = await login(adminEmail, password);
  assert.equal(valid.status, 303, "Login válido não redirecionou para o painel.");
  assert.equal(valid.headers.get("location"), "/admin");
  const sessionCookie = firstCookie(valid, "prime_admin_session");
  assert.ok(sessionCookie, "Cookie de sessão ausente.");
  assert.match(valid.headers.getSetCookie().find((cookie) => cookie.startsWith("prime_admin_session=")) ?? "", /HttpOnly/);
  assert.match(valid.headers.getSetCookie().find((cookie) => cookie.startsWith("prime_admin_session=")) ?? "", /SameSite=Lax/);
  activeSessionToken = sessionCookie.split("=", 2)[1];
  const storedSession = await testPool.query(
    "SELECT id, token_hash, revoked_at FROM admin_sessions WHERE token_hash = $1",
    [hashToken(activeSessionToken)],
  );
  assert.equal(storedSession.rowCount, 1);
  assert.notEqual(storedSession.rows[0].token_hash, activeSessionToken);
  activeSessionId = storedSession.rows[0].id;

  let dashboard = await fetch(`${origin}/admin`, { headers: { Cookie: sessionCookie } });
  assert.equal(dashboard.status, 200);
  let dashboardHtml = await dashboard.text();
  assert.match(dashboardHtml, /Bem-vindo, <em>Admin de integração\.<\/em>/);
  assert.match(dashboardHtml, /Gerenciamento de estoque/);
  assert.doesNotMatch(dashboardHtml, /veículos vendidos|faturamento/);
  const dashboardCsrf = csrfFromHtml(dashboardHtml);

  const csrfDenied = await fetch(`${origin}/api/admin/logout`, {
    method: "POST",
    headers: { Origin: origin, Cookie: sessionCookie, "Content-Type": "application/x-www-form-urlencoded" },
    body: "csrf=incorrect",
    redirect: "manual",
  });
  assert.equal(csrfDenied.status, 403, "Logout sem CSRF não foi negado.");

  await stopServer();
  startServer();
  await waitForServer();
  dashboard = await fetch(`${origin}/admin`, { headers: { Cookie: sessionCookie } });
  assert.equal(dashboard.status, 200, "Sessão não persistiu após reiniciar o servidor.");
  dashboardHtml = await dashboard.text();
  assert.match(dashboardHtml, /Admin de integração/);

  const logout = await fetch(`${origin}/api/admin/logout`, {
    method: "POST",
    headers: { Origin: origin, Cookie: sessionCookie, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ csrf: dashboardCsrf }),
    redirect: "manual",
  });
  assert.equal(logout.status, 303);
  const revoked = await testPool.query("SELECT revoked_at FROM admin_sessions WHERE id = $1", [activeSessionId]);
  assert.ok(revoked.rows[0]?.revoked_at, "Logout não revogou a sessão no banco.");
  const afterLogout = await fetch(`${origin}/admin`, { headers: { Cookie: sessionCookie }, redirect: "manual" });
  assert.equal(afterLogout.status, 303, "Sessão revogada ainda acessa o painel.");

  const expiredToken = randomBytes(32).toString("base64url");
  const expiredId = randomUUID();
  await testPool.query(
    `INSERT INTO admin_sessions (id, admin_user_id, token_hash, csrf_token_hash, created_at, expires_at)
     VALUES ($1, $2, $3, $4, now() - interval '2 hours', now() - interval '1 minute')`,
    [expiredId, adminId, hashToken(expiredToken), hashToken("expired-csrf-placeholder")],
  );
  const expired = await fetch(`${origin}/admin`, {
    redirect: "manual",
    headers: { Cookie: `prime_admin_session=${expiredToken}` },
  });
  assert.equal(expired.status, 303, "Sessão expirada não foi negada.");

  const disabledToken = randomBytes(32).toString("base64url");
  const disabledSessionId = randomUUID();
  await testPool.query(
    `INSERT INTO admin_sessions (id, admin_user_id, token_hash, csrf_token_hash, expires_at)
     VALUES ($1, $2, $3, $4, now() + interval '1 hour')`,
    [disabledSessionId, disabledId, hashToken(disabledToken), hashToken("disabled-csrf-placeholder")],
  );
  const disabledSession = await fetch(`${origin}/admin`, {
    redirect: "manual",
    headers: { Cookie: `prime_admin_session=${disabledToken}` },
  });
  assert.equal(disabledSession.status, 303, "Usuário desativado ainda acessa o painel.");

  let limited = false;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const response = await login("rate-limit-goal03@example.test", "incorrect-integration-password");
    if ((response.headers.get("location") ?? "").includes("erro=limite")) {
      limited = true;
      break;
    }
  }
  assert.equal(limited, true, "Rate limiting não bloqueou tentativas consecutivas.");

  console.info("Integração de autenticação concluída em banco isolado.");
}

try {
  await main();
} finally {
  await stopServer();
  if (verifiedTarget) {
    await testPool.query("DELETE FROM admin_sessions").catch(() => undefined);
    await testPool.query("DELETE FROM admin_users").catch(() => undefined);
    await testPool.query("DELETE FROM admin_login_limits").catch(() => undefined);
  }
  await testPool.end();
}
