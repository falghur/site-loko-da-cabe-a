import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { testSharedAdmin } from "./test-shared-admin.mjs";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest) throw new Error("Use exclusivamente o perfil de teste.");
const legacy = settings(domains[1]);
const core = settings(domains[0]);
const martialArts = settings(domains[2]);
const coreClient = () => connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD"));
const martialArtsClient = () => connect(martialArts.database, martialArts.migrator, required("PLATFORM_MARTIAL_ARTS_MIGRATOR_PASSWORD"));
const legacyClient = () => connect(legacy.database, required("PLATFORM_DB_ADMIN_USER"), required("PLATFORM_DB_ADMIN_PASSWORD"));
const workspace = resolve(import.meta.dirname, "../../..");
const org = randomUUID();
const school = randomUUID();
const unrelated = randomUUID();
const ids = [randomUUID(), randomUUID(), randomUUID()].sort();
const [active, disabled, conflict] = ids;
const password = randomBytes(24).toString("base64url");
const hash = await hashAdminPassword(password);
const email = (id) => `${id}@example.test`;
const bridge = randomBytes(32).toString("base64url");
const secret = randomBytes(32).toString("base64url");
const adminBridge = randomBytes(32).toString("base64url");
const adminPort = await freePort();
const adminOrigin = `http://admin.localhost:${adminPort}`;
const legacySecret = randomBytes(32).toString("base64url");
const running = new Set();
const api = "http://localhost:3000";
const port = await freePort();
const legacyOrigin = `http://localhost:${port}`;
const coreOrigin = `http://automotive.localhost:${port}`;
const schoolPort = await freePort();
const schoolPublicOrigin = `http://127.0.0.1:${schoolPort}`;
let web = legacyOrigin;

async function freePort() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const port = probe.address().port;
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

function start(file, cwd, env, args = []) {
  const child = spawn(process.execPath, [file, ...args], {
    cwd: resolve(workspace, cwd),
    env: { ...process.env, NODE_ENV: "test", ...env },
    stdio: "inherit",
  });
  running.add(child);
  return child;
}

async function stop(child) {
  if (child.exitCode === null && child.signalCode === null) {
    const exited = once(child, "exit");
    const timeout = setTimeout(() => child.kill("SIGKILL"), 5_000);
    child.kill("SIGTERM");
    try { await exited; } finally { clearTimeout(timeout); }
  }
  running.delete(child);
}

async function ready(origin, path) {
  for (let attempt = 0; attempt < 80; attempt++) {
    const response = await fetch(origin + path, { signal: AbortSignal.timeout(2_000) }).catch(() => null);
    if (response?.ok) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Serviço não ficou pronto: ${path}.`);
}

function startApi(origin = coreOrigin) {
  return start("dist/main.js", "apps/api", { AUTH_ORIGIN: origin, AUTH_SECRET: secret, AUTH_BRIDGE_KEY: bridge, ADMIN_AUTH_ORIGIN: adminOrigin, ADMIN_AUTH_BRIDGE_KEY: adminBridge, MARTIAL_ARTS_APP_ORIGIN: schoolPublicOrigin });
}

function startWeb(mode, appSecret = legacySecret) {
  web = mode === "core" ? coreOrigin : legacyOrigin;
  return start("dist/server/entry.mjs", "apps/automotive-web", {
    APP_ORIGIN: web, APP_SECRET: appSecret, AUTOMOTIVE_AUTH_MODE: mode, AUTOMOTIVE_AUTH_ORGANIZATION_ID: org,
    AUTOMOTIVE_PUBLIC_ORGANIZATION_ID: org, AUTOMOTIVE_PUBLIC_API_ORIGIN: api,
    AUTH_INTERNAL_URL: api, AUTH_BRIDGE_KEY: bridge, DATABASE_URL: required("TEST_LEGACY_RUNTIME_DATABASE_URL"),
    DATABASE_SSL: "disable", HOST: "127.0.0.1", PORT: String(port),
  });
}

function cookies(response) {
  return response.headers.getSetCookie().map((cookie) => cookie.split(";", 1)[0]).join("; ");
}

async function apiRequest(path, { method = "GET", carry, csrf, body, origin = web, address = "fixture", authorized = true } = {}) {
  const headers = {};
  if (authorized) headers["x-auth-bridge"] = bridge;
  if (carry) headers.Cookie = carry;
  if (csrf) headers["x-csrf-token"] = csrf;
  if (method !== "GET") headers.Origin = origin;
  if (body) headers["Content-Type"] = "application/json";
  headers["x-auth-address"] = address;
  return fetch(api + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
}

async function apiLogin(id, { secret = password, organizationId = org, address, carry, badCsrf, skipCsrf, origin } = {}) {
  const challenge = await apiRequest("/auth/challenge");
  assert.equal(challenge.status, 200);
  const { csrf } = await challenge.json();
  return apiRequest("/auth/login", {
    method: "POST", csrf: skipCsrf ? undefined : badCsrf ? "inválido" : csrf, origin, address,
    carry: [cookies(challenge), carry].filter(Boolean).join("; "),
    body: { email: email(id), password: secret, organizationId },
  });
}

async function formLogin() {
  const form = await fetch(web + "/admin/login");
  assert.equal(form.status, 200);
  const field = (await form.text()).match(/name="csrf" value="([^"]+)"/);
  assert.ok(field);
  const response = await fetch(web + "/api/admin/login", {
    method: "POST", redirect: "manual",
    headers: { Origin: web, Cookie: cookies(form), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ csrf: field[1], email: email(active), password }),
  });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/admin");
  return cookies(response);
}

async function dashboard(carry) {
  return fetch(web + "/admin", { redirect: "manual", headers: carry ? { Cookie: carry } : {} });
}

async function sqlCore(operation) {
  return withClient(coreClient(), async (client) => {
    await verifyTarget(client, core.database);
    return operation(client);
  });
}

async function sqlLegacy(operation) {
  return withClient(legacyClient(), async (client) => {
    await verifyTarget(client, legacy.database);
    const { rows: [identity] } = await client.query("SELECT to_regnamespace('platform_test_identity') IS NOT NULL AS ok");
    assert.equal(identity.ok, true);
    return operation(client);
  });
}

async function importFixture(mode, expected = 0) {
  const child = spawn(process.execPath, [
    "./scripts/import-legacy-auth.mjs", "--from-to", legacy.database, core.database, org, mode,
  ], { cwd: import.meta.dirname + "/..", stdio: "inherit" });
  const [exit] = await once(child, "exit");
  assert.equal(exit, expected, `Importação ${mode}`);
}

async function browserFlow() {
  if (process.env.AUTH_CHROMIUM !== "1") return;
  const { chromium } = createRequire(process.env.PLAYWRIGHT_PACKAGE_PATH ?? "/opt/browser/package.json")("playwright-core");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext({ viewport: { width: 375, height: 850 } });
    const page = await context.newPage();
    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ["/", "/veiculos/", "/admin/login"]) {
        assert.equal((await page.goto(web + path)).status(), 200);
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
      }
    }
    await page.goto(web + "/admin/login");
    const challenge = (await context.cookies(web)).find(({ name }) => name === "platform_auth_login");
    assert.ok(challenge?.httpOnly && challenge.sameSite === "Strict");
    await page.locator("input[name=email]").fill(email(active));
    try {
      await page.locator("input[name=password]").fill(password);
    } catch {
      throw new Error("O Chromium não conseguiu preencher o campo de senha.");
    }
    await page.locator("button[type=submit]").click();
    await page.waitForURL(web + "/admin");
    assert.equal((await context.cookies(legacyOrigin)).some(({ name }) => name === "platform_auth_session"), false);
    const session = (await context.cookies(web)).find(({ name }) => name === "platform_auth_session");
    assert.ok(session?.httpOnly && !session.secure && session.sameSite === "Lax");
    assert.equal(await page.evaluate(() => document.cookie.includes("platform_auth_session")), false);
    const [logout] = await Promise.all([
      page.waitForResponse((response) => response.url() === web + "/api/admin/logout"),
      page.locator('form[action="/api/admin/logout"] button').click(),
    ]);
    const logoutHeaders = await logout.request().allHeaders();
    assert.equal(logoutHeaders.origin === web, true, "O formulário de logout deve enviar a origem local.");
    assert.equal(logout.status(), 303);
    await page.waitForURL(web + "/admin/login?saiu=1");
    assert.equal((await context.cookies(web)).some(({ name }) => name === "platform_auth_session"), false);
    console.info("Chromium: cookies, login, logout e layouts em quatro larguras verificados.");
    const adminProcess = start("node_modules/vite/bin/vite.js", "apps/admin", {
      ADMIN_AUTH_ORIGIN: adminOrigin, ADMIN_AUTH_BRIDGE_KEY: adminBridge, ADMIN_AUTH_API_TARGET: api,
    }, ["--port", String(adminPort)]);
    const schoolPublicProcess = start("dist/server/entry.mjs", "apps/martial-arts-web", {
      HOST: "127.0.0.1", PORT: String(schoolPort), NODE_ENV: "test",
      MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID: school,
      MARTIAL_ARTS_PUBLIC_API_ORIGIN: "http://127.0.0.1:3000",
      MARTIAL_ARTS_PUBLIC_ORIGIN: "", MARTIAL_ARTS_APP_ORIGIN: schoolPublicOrigin,
      AUTH_ORIGIN: coreOrigin, AUTH_BRIDGE_KEY: bridge,
    });
    try {
      await ready(adminOrigin, "/login");
      await ready(schoolPublicOrigin, "/");
      await testSharedAdmin({
        browser, origin: adminOrigin, automotiveOrigin: web, apiOrigin: api, bridge: adminBridge, sqlCore,
        schoolPublicOrigin,
        schoolPublicOrigin,
        sqlSchool: (operation) => withClient(martialArtsClient(), operation),
        fixtures: { multiUser: active, organization: org, school, unrelated, password, hash },
      });
    } finally {
      await stop(schoolPublicProcess);
      await stop(adminProcess);
    }
  } finally {
    await browser.close();
  }
}

let seeded = false;
try {
  await sqlLegacy(async (client) => {
    const existing = await client.query("SELECT id, email FROM public.admin_users ORDER BY id");
    if (existing.rowCount) {
      const fixtureEmails = existing.rows.every((row) => /^.{36}@example\.test$/.test(row.email));
      assert.ok(fixtureEmails, "A origem de teste contém usuários não pertencentes às fixtures; interrompendo sem apagar dados.");
      await client.query("DELETE FROM public.admin_users WHERE id = ANY($1)", [existing.rows.map((row) => row.id)]);
    }
    assert.equal((await client.query("SELECT 1 FROM public.admin_users LIMIT 1")).rowCount, 0,
      "A origem descartável não pôde ser preparada para as fixtures.");
    seeded = true;
    for (const id of ids) {
      await client.query(`INSERT INTO public.admin_users (id,name,email,password_hash,is_active,created_at)
        VALUES ($1,'Fixture', $2,$3,$4,'2026-01-01 08:00:00.123456+00')`, [id, email(id), hash, id !== disabled]);
    }
  });
  await sqlCore(async (client) => {
    await client.query(`INSERT INTO platform.organizations (id,name,kind)
      VALUES ($1,'Fixture Automotive','automotive'),($2,'Fixture Martial Arts','martial_arts'),($3,'Fixture Externa','automotive')`, [org, school, unrelated]);
    await client.query("INSERT INTO platform.users (id,name,email,password_hash) VALUES ($1,'Conflito',$2,$3)", [conflict, email(conflict), hash]);
  });
  await importFixture("--apply", 1);
  await sqlCore(async (client) => {
    assert.equal((await client.query("SELECT 1 FROM platform.users WHERE id = ANY($1)", [[active, disabled]])).rowCount, 0);
    await client.query("DELETE FROM platform.users WHERE id = $1", [conflict]);
  });
  await importFixture("--dry-run");
  await sqlCore(async (client) => assert.equal((await client.query("SELECT 1 FROM platform.legacy_account_imports WHERE organization_id=$1", [org])).rowCount, 0));
  await importFixture("--apply");
  await importFixture("--apply");
  const legacyRows = await sqlLegacy(async (client) => (await client.query(`
    SELECT id, email, name, password_hash, is_active, created_at::text, updated_at::text
    FROM public.admin_users WHERE id=ANY($1) ORDER BY id`, [ids])).rows);
  await sqlCore(async (client) => {
    const coreRows = (await client.query(`SELECT id,email,name,password_hash,is_active,created_at::text,updated_at::text
      FROM platform.users WHERE id=ANY($1) ORDER BY id`, [ids])).rows;
    assert.equal(JSON.stringify(coreRows) === JSON.stringify(legacyRows), true, "Reconciliação de identidade");
    assert.equal((await client.query("SELECT 1 FROM platform.memberships WHERE user_id=ANY($1) AND organization_id=$2 AND role_key='organization_admin'", [ids, org])).rowCount, 3);
    assert.equal((await client.query("SELECT 1 FROM platform.platform_administrators WHERE user_id=ANY($1)", [ids])).rowCount, 0);
    await client.query("INSERT INTO platform.memberships (user_id,organization_id,role_key) VALUES ($1,$2,'member')", [active, school]);
  });

  let webProcess = startWeb("legacy");
  await ready(web, "/admin/login");
  const oldCookie = await formLogin();
  assert.equal((await dashboard(oldCookie)).status, 200);
  await stop(webProcess);

  let apiProcess = startApi();
  await ready(api, "/health/ready");
  assert.deepEqual(await (await fetch(api + "/health")).json(), { status: "ok" });
  const openapi = await (await fetch(api + "/openapi.json")).json();
  assert.ok(openapi.paths["/auth/login"].post.responses["429"]);
  webProcess = startWeb("core");
  await ready(web, "/admin/login");
  assert.equal((await dashboard(oldCookie)).status, 303);
  const canonical = await fetch(legacyOrigin + "/admin", { redirect: "manual" });
  assert.equal(canonical.status, 303);
  assert.equal(canonical.headers.get("location"), coreOrigin + "/admin");
  assert.equal((await dashboard()).status, 303);
  assert.equal((await apiRequest("/auth/challenge", { authorized: false })).status, 403);
  assert.equal((await apiLogin(active, { origin: "http://127.0.0.1:4321" })).status, 403);
  assert.equal((await apiLogin(active, { skipCsrf: true })).status, 403);
  assert.equal((await apiLogin(active, { badCsrf: true })).status, 403);
  assert.equal((await apiLogin(active, { secret: "fixture-incorreta" })).status, 401);
  assert.equal((await apiLogin(disabled)).status, 401);
  assert.equal((await apiLogin(active, { organizationId: unrelated })).status, 403);
  assert.equal((await apiLogin(active, { organizationId: school })).status, 403);
  const first = await apiLogin(active);
  assert.equal(first.status, 200);
  const firstCookie = cookies(first);
  const second = await apiLogin(active, { carry: firstCookie });
  assert.equal(second.status, 200);
  let token = cookies(second);
  assert.ok(token !== firstCookie);
  assert.equal((await apiRequest("/auth/me", { carry: firstCookie })).status, 401);
  const identity = await (await apiRequest("/auth/me", { carry: token })).json();
  assert.ok(identity.id === active && identity.platformAdmin === false);
  assert.deepEqual(Object.keys(identity).sort(), ["csrf", "email", "id", "name", "organization", "platformAdmin"]);
  const memberships = await (await apiRequest("/auth/organizations", { carry: token })).json();
  assert.deepEqual(memberships.map(({ id }) => id).sort(), [org, school].sort());
  assert.equal((await apiRequest(`/auth/automotive/${unrelated}`, { carry: token })).status, 403);
  assert.equal((await apiRequest("/auth/organization/select", { method: "POST", carry: token, csrf: identity.csrf, body: { organizationId: unrelated } })).status, 403);
  assert.equal((await apiRequest("/auth/organization/select", { method: "POST", carry: token, csrf: identity.csrf, body: { organizationId: school } })).status, 204);
  assert.equal((await apiRequest(`/auth/automotive/${school}`, { carry: token })).status, 403);
  assert.equal((await apiRequest("/auth/organization/select", { method: "POST", carry: token, csrf: identity.csrf, body: { organizationId: org } })).status, 204);

  await stop(apiProcess);
  apiProcess = startApi();
  await ready(api, "/health/ready");
  assert.equal((await apiRequest("/auth/me", { carry: token })).status, 200);
  assert.equal((await apiRequest("/auth/logout", { method: "POST", carry: token })).status, 403);
  assert.equal((await apiRequest("/auth/logout", { method: "POST", carry: token, csrf: identity.csrf })).status, 204);
  assert.equal((await apiRequest("/auth/me", { carry: token })).status, 401);

  const coreCookie = await formLogin();
  assert.equal((await dashboard(coreCookie)).status, 200);
  await browserFlow();

  const raw = coreCookie.match(/platform_auth_session=([A-Za-z0-9_-]{43})/)?.[1];
  assert.ok(raw);
  await sqlCore(async (client) => {
    const tokenHash = createHash("sha256").update(raw).digest("hex");
    const updated = await client.query("UPDATE platform.sessions SET created_at=now()-interval '2 hours', expires_at=now()-interval '1 hour' WHERE token_hash=$1", [tokenHash]);
    assert.equal(updated.rowCount, 1);
  });
  assert.equal((await dashboard(coreCookie)).status, 303);
  token = cookies(await apiLogin(active, { address: "revogação" }));
  await sqlCore((client) => client.query("UPDATE platform.memberships SET is_active=false WHERE user_id=$1 AND organization_id=$2", [active, org]));
  assert.equal((await apiRequest(`/auth/automotive/${org}`, { carry: token })).status, 401);
  await sqlCore((client) => client.query("UPDATE platform.memberships SET is_active=true, role_key='member' WHERE user_id=$1 AND organization_id=$2", [active, org]));
  assert.equal((await apiLogin(active, { address: "permissões" })).status, 403);
  await sqlCore((client) => client.query("UPDATE platform.memberships SET role_key='organization_admin' WHERE user_id=$1 AND organization_id=$2", [active, org]));
  const protectedCookie = cookies(await apiLogin(active, { address: "teste-permissão" }));
  assert.equal((await apiRequest(`/auth/automotive/${org}`, { carry: protectedCookie })).status, 200);
  await sqlCore((client) => client.query("DELETE FROM platform.role_permissions WHERE role_key='organization_admin' AND permission_key='automotive.admin.access'"));
  try {
    assert.equal((await apiRequest(`/auth/automotive/${org}`, { carry: protectedCookie })).status, 401);
  } finally {
    await sqlCore((client) => client.query("INSERT INTO platform.role_permissions (role_key,permission_key) VALUES ('organization_admin','automotive.admin.access')"));
  }
  const rateId = randomUUID();
  for (let attempt = 0; attempt < 10; attempt++) {
    assert.equal((await apiLogin(rateId, { address: "limitador" })).status, attempt < 9 ? 401 : 429);
  }

  const beforeRollback = await formLogin();
  await stop(apiProcess);
  apiProcess = startApi(coreOrigin.replace("http:", "https:"));
  await ready(api, "/health/ready");
  const httpsChallenge = await apiRequest("/auth/challenge");
  assert.equal(httpsChallenge.status, 200);
  const secureHeader = httpsChallenge.headers.get("set-cookie") ?? "";
  assert.ok(secureHeader.startsWith("__Host-platform_auth_login=") && secureHeader.includes("; Secure"));
  await stop(webProcess);
  webProcess = startWeb("legacy", randomBytes(32).toString("base64url"));
  await ready(web, "/admin/login");
  assert.equal((await dashboard(beforeRollback)).status, 303);
  assert.equal((await dashboard(oldCookie)).status, 303);
  assert.equal((await dashboard(await formLogin())).status, 200);
  console.info("Migração, conflito transacional, isolamento, sessões, cutover e rollback ensaiados em _test.");
} finally {
  await Promise.all([...running].map(stop));
  if (seeded) {
    await sqlCore(async (client) => {
      await client.query("DELETE FROM platform.sessions WHERE user_id=ANY($1)", [ids]);
      await client.query("DELETE FROM platform.legacy_account_imports WHERE user_id=ANY($1)", [ids]);
      await client.query("DELETE FROM platform.memberships WHERE user_id=ANY($1)", [ids]);
      await client.query("DELETE FROM platform.users WHERE id=ANY($1)", [ids]);
      await client.query("DELETE FROM platform.organizations WHERE id=ANY($1)", [[org, school, unrelated]]);
    });
    await sqlLegacy((client) => client.query("DELETE FROM public.admin_users WHERE id=ANY($1)", [ids]));
  }
}
