import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest || process.env.PLATFORM_DB_CLUSTER !== "test" || process.env.NODE_ENV === "production") {
  throw new Error("Smoke autenticado do Admin permitido somente no cluster `_test`.");
}

const root = fileURLToPath(new URL("../../..", import.meta.url));
const adminOrigin = "http://admin.localhost:5173";
const { z } = createRequire(fileURLToPath(new URL("../../../apps/admin/package.json", import.meta.url)))("zod");
const historySnapshot = z.object({
  status: z.enum(["available", "reserved", "sold"]),
  publication: z.enum(["draft", "published", "hidden"]),
  archived: z.boolean(), revision: z.number().int(),
});
const historyResponseSchema = z.object({ items: z.array(z.object({
  id: z.string(), actorName: z.string().nullable(), event: z.string(), createdAt: z.string(),
  reason: z.string().nullable(), previous: historySnapshot.nullable(), current: historySnapshot,
})), page: z.number().int(), pageSize: z.number().int(), hasMore: z.boolean() });
const organizationId = required("AUTOMOTIVE_PUBLIC_ORGANIZATION_ID");
const core = settings(domains[0]);
const userId = randomUUID();
const role = "demo-browser-" + randomUUID();
const email = "demo-admin-" + randomUUID() + "@example.test";
const password = randomBytes(24).toString("base64url");
const bridge = randomBytes(32).toString("base64url");
const apiBridge = randomBytes(32).toString("base64url");
const secret = randomBytes(32).toString("base64url");
const mediaRoot = required("MEDIA_STORAGE_ROOT");
const credentialsPath = root + "/infra/demo-data/credentials.admin-browser-" + randomUUID() + ".local.json";
let api;
let admin;
let browser;
let seedAttempted = false;

function run(args, stdio = "inherit") {
  execFileSync("pnpm", args, {
    cwd: root,
    env: { ...process.env, DEMO_DATA_CREDENTIALS_PATH: credentialsPath },
    stdio,
  });
}

function start(command, args, cwd, env) {
  return spawn(process.execPath, [command, ...args], { cwd, env: { ...process.env, ...env }, stdio: "ignore" });
}

async function ready(url, child) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if ((await fetch(url).catch(() => null))?.ok) return;
    if (child.exitCode !== null || child.signalCode !== null) throw new Error("Servidor do smoke Admin encerrou durante o início.");
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error("Servidor do smoke Admin não ficou pronto.");
}

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill("SIGTERM");
  await exited;
}

async function createAdminFixture() {
  await withClient(connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD")), async db => {
    await verifyTarget(db, core.database);
    const { rows: [organization] } = await db.query(
      "SELECT id FROM platform.organizations WHERE id=$1 AND kind='automotive'", [organizationId]);
    if (!organization) throw new Error("Organização Automotive de fixture ausente no core `_test`.");
    const passwordHash = await hashAdminPassword(password);
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,'Admin sintético demo',$2,$3)",
      [userId, email, passwordHash]);
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [role]);
    const { rowCount } = await db.query(
      `INSERT INTO platform.role_permissions(role_key,permission_key)
       SELECT $1,key FROM platform.permissions WHERE key=ANY($2::text[])`,
      [role, ["automotive.admin.access", "automotive.vehicles.read", "automotive.catalog.read"]]);
    if (rowCount !== 3) throw new Error("Permissões Automotive necessárias não estão provisionadas no banco de teste.");
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)",
      [userId, organizationId, role]);
  });
}

try {
  run(["--filter", "@platform/api", "build"]);
  run(["--filter", "@platform/database", "demo-data:test:fixtures"]);
  seedAttempted = true;
  run(["--filter", "@platform/database", "demo-data", "seed", "automotive", "--confirm=seed-local-demo-data"]);
  run(["--filter", "@platform/database", "demo-data", "check", "automotive"]);
  await createAdminFixture();

  api = start("apps/api/dist/main.js", [], root, {
    NODE_ENV: "test", PLATFORM_DB_CLUSTER: "test", HOST: "127.0.0.1", PORT: "3000",
    ADMIN_AUTH_ORIGIN: adminOrigin, ADMIN_AUTH_BRIDGE_KEY: bridge,
    AUTH_ORIGIN: "http://automotive.localhost:4321", AUTH_BRIDGE_KEY: apiBridge, AUTH_SECRET: secret,
    MEDIA_STORAGE_ROOT: mediaRoot,
  });
  await ready("http://127.0.0.1:3000/health/ready", api);
  admin = start("node_modules/vite/bin/vite.js", [], fileURLToPath(new URL("../../../apps/admin", import.meta.url)), {
    ADMIN_AUTH_ORIGIN: adminOrigin, ADMIN_AUTH_BRIDGE_KEY: bridge, ADMIN_AUTH_API_TARGET: "http://127.0.0.1:3000",
  });
  await ready("http://127.0.0.1:5173/health", admin);

  const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" });
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.name));
  await page.goto(adminOrigin + "/automotive/vehicles");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("button", { name: "Automotive", exact: true }).waitFor();
  await page.goto(adminOrigin + "/automotive/vehicles");
  const table = page.getByRole("table", { name: "Veículos do estoque" });
  await table.waitFor();
  const demoRows = table.getByRole("row").filter({ hasText: /DEMO\d{4}/ });
  await demoRows.first().waitFor();
  const visibleDemoRows = await demoRows.count();
  assert.ok(visibleDemoRows > 0, "A lista autenticada do Admin não mostrou veículos demo.");
  const detailPath = await demoRows.first().locator("a.stock-record").first().getAttribute("href");
  assert.ok(detailPath, "A linha demo não tem link para a ficha do veículo.");
  const isHistoryRequest = (url) => url.pathname.endsWith("/history");
  const historyResponsePromise = page.waitForResponse(response => isHistoryRequest(new URL(response.url())));
  await page.goto(adminOrigin + detailPath);
  const historyResponse = await historyResponsePromise;
  assert.equal(historyResponse.status(), 200, "A API não autorizou a consulta de histórico do usuário com vehicles.read.");
  const historyPayload = await historyResponse.json();
  const historyParsed = historyResponseSchema.safeParse(historyPayload);
  assert.ok(historyParsed.success, "A API retornou campos fora do contrato do Admin: " +
    JSON.stringify(historyParsed.error?.issues.map(issue => ({ path: issue.path, code: issue.code }))));
  assert.ok(historyPayload.items.length > 0, "A API não retornou o histórico seed do veículo demo.");
  assert.ok(historyPayload.items.every(item => Number.isInteger(item.current.revision) &&
    ["available", "reserved", "sold"].includes(item.current.status) &&
    ["draft", "published", "hidden"].includes(item.current.publication) &&
    typeof item.current.archived === "boolean"), "A API retornou snapshots de histórico inválidos.");
  const firstEventLabel = historyPayload.items[0].event === "created" ? "Rascunho criado"
    : historyPayload.items[0].event === "published" ? "Veículo publicado" : null;
  assert.ok(firstEventLabel, "A API retornou um tipo de evento demo inesperado.");
  await page.waitForTimeout(500);
  const historySection = page.locator("section.stock-section").filter({ has: page.getByRole("heading", { name: "Histórico", exact: true }) });
  const renderedHistory = await historySection.innerText();
  if (!renderedHistory.includes(firstEventLabel)) {
    throw new Error("A resposta de histórico HTTP 200 não foi renderizada como evento. Eventos API: " +
      historyPayload.items.map(item => item.event).join(",") + "; seção: " + renderedHistory);
  }

  await page.route(isHistoryRequest, route => route.fulfill({ status: 200, contentType: "application/json",
    body: JSON.stringify({ items: [], page: 1, pageSize: 25, hasMore: false }) }));
  await page.reload();
  await page.getByText("Nenhum histórico registrado para este veículo.", { exact: true }).waitFor();
  assert.equal(await historySection.getByRole("alert").count(), 0, "Resposta vazia foi exibida como erro no histórico.");
  await page.unroute(isHistoryRequest);

  await page.route(isHistoryRequest, route => route.fulfill({ status: 503, contentType: "application/json",
    body: JSON.stringify({ erro: "Estoque indisponível." }) }));
  await page.reload();
  await page.getByRole("alert").filter({ hasText: "Estoque indisponível." }).waitFor();
  assert.equal(await page.getByText("Nenhum histórico registrado para este veículo.", { exact: true }).count(), 0,
    "Falha real da API foi mascarada como histórico vazio.");
  await page.unroute(isHistoryRequest);
  assert.deepEqual(pageErrors, []);
  console.info(JSON.stringify({ status: "OK", cluster: "_test", adminList: 200, visibleDemoVehicles: visibleDemoRows,
    historyApi: historyResponse.status(), historySnapshots: historyPayload.items.length, emptyHistoryState: "OK", serviceErrorVisible: "OK" }));
} finally {
  await browser?.close();
  await stop(admin);
  await stop(api);
  let cleanupError;
  if (seedAttempted) {
    try {
      run(["--filter", "@platform/database", "demo-data", "cleanup", "automotive", "--confirm=delete-local-demo-data"], "ignore");
    } catch (error) {
      cleanupError = error;
    }
  }
  try {
    await withClient(connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD")), async db => {
      await verifyTarget(db, core.database);
      await db.query("DELETE FROM platform.sessions WHERE user_id=$1", [userId]);
      await db.query("DELETE FROM platform.memberships WHERE user_id=$1", [userId]);
      await db.query("DELETE FROM platform.role_permissions WHERE role_key=$1", [role]);
      await db.query("DELETE FROM platform.roles WHERE key=$1", [role]);
      await db.query("DELETE FROM platform.users WHERE id=$1", [userId]);
    });
  } finally {
    await unlink(credentialsPath).catch(error => {
      if (error?.code !== "ENOENT") throw error;
    });
  }
  if (cleanupError) throw cleanupError;
}
