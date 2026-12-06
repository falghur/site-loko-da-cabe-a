import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomBytes, randomUUID } from "node:crypto";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest || process.env.PLATFORM_DB_CLUSTER !== "test") throw new Error("Use exclusivamente o cluster `_test`.");
const core = settings(domains[0]);
const automotive = settings(domains[1]);
const navigationOnly = process.env.RADAR_NAVIGATION_ONLY === "1";
const organization = randomUUID();
const alternateOrganization = randomUUID();
const user = randomUUID();
const role = `radar-smoke-${randomUUID()}`;
const password = randomBytes(24).toString("base64url");
const adminOrigin = "http://admin.localhost:5173";
const publicOrigin = "http://automotive.localhost:4321";
const bridge = randomBytes(32).toString("base64url");
const adminBridge = randomBytes(32).toString("base64url");
const secret = randomBytes(32).toString("base64url");
const email = `${user}@example.test`;
const mediaRoot = await mkdtemp(join(tmpdir(), "radar-browser-media-test-"));
const screenshotDirectory = process.env.RADAR_SCREENSHOT_DIR;
if (screenshotDirectory) await mkdir(screenshotDirectory, { recursive: true });
let api;
let admin;
let storefront;

function start(file, cwd, env, stdio = "inherit") {
  return spawn(process.execPath, [fileURLToPath(file)], { cwd: fileURLToPath(cwd), env: { ...process.env, NODE_ENV: "test", ...env }, stdio });
}

async function ready(url, child) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if ((await fetch(url).catch(() => null))?.ok) return;
    if (child.exitCode !== null) throw new Error("Servidor de smoke encerrou antes de ficar pronto.");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Servidor de smoke não ficou pronto.");
}

async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, "exit");
  child.kill("SIGTERM");
  await exited;
}

try {
  await withClient(connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD")), async (db) => {
    await verifyTarget(db, core.database);
    const hash = await hashAdminPassword(password);
    await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Guara Radar Teste','automotive')", [organization]);
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,'Admin de teste',$2,$3)", [user, email, hash]);
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [role]);
    await db.query(`INSERT INTO platform.role_permissions(role_key,permission_key)
      SELECT $1,key FROM platform.permissions WHERE key IN ('automotive.admin.access','automotive.leads.read','automotive.leads.manage','automotive.settings.manage','automotive.vehicles.update','automotive.vehicles.publish')`, [role]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [user, organization, role]);
    if (navigationOnly) {
      await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Automotive alternativo de teste','automotive')", [alternateOrganization]);
      await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [user, alternateOrganization, role]);
    }
  });

  const apiCwd = new URL("../../../apps/api/", import.meta.url);
  const appCwd = new URL("../../../apps/automotive-web/", import.meta.url);
  const adminCwd = new URL("../../../apps/admin/", import.meta.url);
  api = start(new URL("dist/main.js", apiCwd), apiCwd, {
    HOST: "127.0.0.1", PORT: "3000", MEDIA_STORAGE_ROOT: mediaRoot,
    RADAR_META_ORGANIZATION_ID: organization, RADAR_META_GRAPH_VERSION: "v27.0",
    RADAR_META_ACCESS_TOKEN: "synthetic-only", RADAR_META_APP_SECRET: secret,
    RADAR_META_WEBHOOK_TOKEN: "synthetic-verification-token", RADAR_META_WABA_ID: "123",
    RADAR_META_PHONE_NUMBER_ID: "456", RADAR_META_BUSINESS_PHONE: "+5511999990080",
    RADAR_META_EXACT_TEMPLATE: "radar_exato", RADAR_META_SIMILAR_TEMPLATE: "radar_similar",
    RADAR_PUBLIC_ORIGIN: "https://example.test", RADAR_META_LIVE_DELIVERY: "false",
    AUTH_ORIGIN: publicOrigin, AUTH_BRIDGE_KEY: bridge, AUTH_SECRET: secret,
    ADMIN_AUTH_ORIGIN: adminOrigin, ADMIN_AUTH_BRIDGE_KEY: adminBridge,
  });
  await ready("http://127.0.0.1:3000/health/ready", api);

  admin = spawn(process.execPath, ["node_modules/vite/bin/vite.js"], {
    cwd: fileURLToPath(adminCwd),
    env: { ...process.env, ADMIN_AUTH_ORIGIN: adminOrigin, ADMIN_AUTH_BRIDGE_KEY: adminBridge, ADMIN_AUTH_API_TARGET: "http://127.0.0.1:3000" },
    stdio: "inherit",
  });
  await ready("http://127.0.0.1:5173/health", admin);

  if (!navigationOnly) {
  storefront = start(new URL("dist/server/entry.mjs", appCwd), appCwd, {
    HOST: "127.0.0.1", PORT: "4321", APP_ORIGIN: publicOrigin, AUTH_ORIGIN: publicOrigin, AUTH_BRIDGE_KEY: bridge, AUTH_INTERNAL_URL: "http://127.0.0.1:3000",
    AUTOMOTIVE_PUBLIC_API_ORIGIN: "http://127.0.0.1:3000",
    AUTOMOTIVE_PUBLIC_ORGANIZATION_ID: organization,
    AUTOMOTIVE_PUBLIC_INDEXING: "false",
  });
  await ready("http://127.0.0.1:4321/", storefront);
  }

  const { chromium } = createRequire(process.env.PLAYWRIGHT_PACKAGE_PATH ?? "/opt/browser/package.json")("playwright-core");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
  try {
    const adminPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await adminPage.goto(adminOrigin + "/login");
    await adminPage.getByLabel("E-mail").fill(email);
    await adminPage.getByLabel("Senha", { exact: true }).fill(password);
    await adminPage.getByRole("button", { name: "Entrar", exact: true }).click();
    await adminPage.getByRole("navigation", { name: "Navegação principal" }).waitFor();
    if (navigationOnly) {
      async function openRadar(page) {
        await page.getByRole("button", { name: "Trocar organização" }).click();
        await page.getByRole("menuitem", { name: "Guara Radar Teste", exact: true }).click();
        const group = page.getByRole("button", { name: "Comercial", exact: true });
        await group.waitFor();
        if (await group.getAttribute("aria-expanded") === "false") await group.click();
        const dataResponse = page.waitForResponse(response => response.url().endsWith("/radar/whatsapp") && response.request().method() === "GET");
        await page.getByRole("link", { name: "Radar de demanda", exact: true }).click();
        await page.getByRole("heading", { name: "Radar de demanda", exact: true }).waitFor();
        await page.getByRole("heading", { name: "WhatsApp", exact: true }).waitFor();
        const response = await dataResponse;
        assert.equal(response.status(), 200);
        assert.equal((await response.json()).runtimeEnabled, false);
        await page.getByText(/Envio desligado no servidor/).waitFor();
      }
      await openRadar(adminPage);
      const save = adminPage.waitForResponse(response => response.url().endsWith("/radar/whatsapp/settings") && response.request().method() === "PUT");
      await adminPage.getByRole("button", { name: "Salvar controles de WhatsApp" }).click();
      assert.equal((await save).status(), 200);
      await adminPage.getByText("Controles salvos.", { exact: true }).waitFor();
      const config = await adminPage.evaluate(async org => (await (await fetch("/admin/automotive/" + org + "/radar/whatsapp")).json()), organization);
      assert.equal(config.settings.enabled, false);
      assert.equal(config.settings.emergency_stop, true);
      await withClient(connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD")), async db => {
        await verifyTarget(db, core.database);
        await db.query("DELETE FROM platform.role_permissions WHERE role_key=$1 AND permission_key NOT IN ('automotive.admin.access','automotive.leads.read')", [role]);
      });
      const reader = await browser.newPage();
      await reader.goto(adminOrigin + "/login");
      await reader.getByLabel("E-mail").fill(email);
      await reader.getByLabel("Senha", { exact: true }).fill(password);
      await reader.getByRole("button", { name: "Entrar", exact: true }).click();
      await openRadar(reader);
      assert.equal(await reader.getByRole("button", { name: "Salvar controles de WhatsApp" }).count(), 0);
      const denied = await reader.evaluate(async org => {
        const { csrf } = await (await fetch("/auth/me")).json();
        return (await fetch("/admin/automotive/" + org + "/radar/whatsapp/settings", {
          method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: "{}",
        })).status;
      }, organization);
      assert.equal(denied, 403);
      console.info("17A.2 Chromium: Automotive → Comercial → Radar; WhatsApp GET 200, gestão PUT 200, leitor PUT 403, envio desativado.");
    } else {
    const publicPage = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    assert.equal((await publicPage.goto(publicOrigin + "/radar/"))?.status(), 200);
    const submit = async (path, payload) => publicPage.evaluate(async ({path, payload}) => {
      const result = await fetch("/api/public/automotive/radar/" + path, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      return { status: result.status, body: await result.json() };
    }, { path, payload });
    const payload = {
      name: "Contato sintético Radar", phone: "(11) 99999-0031", criteria: { category: "car", brand: "Marca sintética" },
      allowSimilar: false, consent: true,
    };
    assert.equal((await submit("register", { ...payload, consent: false })).status, 400);
    await publicPage.getByLabel("Nome", { exact: true }).fill(payload.name);
    await publicPage.getByLabel("WhatsApp com DDD").fill(payload.phone);
    await publicPage.getByLabel("Tipo de veículo").selectOption("car");
    await publicPage.getByLabel("Marca", { exact: true }).fill(payload.criteria.brand);
    await publicPage.getByRole("checkbox").check();
    await publicPage.getByRole("button", { name: "Cadastrar interesse" }).click();
    await publicPage.getByText("Interesse cadastrado.", { exact: false }).waitFor();
    const verification = publicPage.getByRole("link", { name: "Confirmar meu número pelo WhatsApp" });
    await verification.waitFor();
    const verificationUrl = new URL(await verification.getAttribute("href"));
    assert.equal(verificationUrl.hostname, "wa.me");
    assert.match(verificationUrl.searchParams.get("text"), /^CONFIRMAR RADAR [A-Za-z0-9_-]{32}$/);
    const cancelLink = publicPage.getByRole("link", { name: "Guardar link privado para cancelar" });
    const firstToken = (await cancelLink.getAttribute("href")).split("=")[1];
    const repeat = await submit("register", payload);
    assert.equal(repeat.status, 201);
    assert.equal(repeat.body.state, "pending_verification");
    assert.equal("phone" in repeat.body, false);
    assert.equal((await submit("cancel", { token: randomBytes(32).toString("base64url") })).status, 404);

    const vehicleId = randomUUID(), brandId = randomUUID(), modelId = randomUUID();
    await withClient(connect(automotive.database, automotive.migrator, required("PLATFORM_AUTOMOTIVE_MIGRATOR_PASSWORD")), async db => {
      await verifyTarget(db, automotive.database);
      await db.query("INSERT INTO platform.vehicle_brands (organization_id,id,name,normalized_name) VALUES ($1,$2,'Marca sintética','marca sintetica')", [organization,brandId]);
      await db.query("INSERT INTO platform.vehicle_models (organization_id,id,brand_id,name,normalized_name) VALUES ($1,$2,$3,'Modelo sintético','modelo sintetico')", [organization,modelId,brandId]);
      await db.query("INSERT INTO platform.vehicle_model_categories VALUES ($1,$2,'car')", [organization,modelId]);
      await db.query(`INSERT INTO platform.vehicles (organization_id,id,stock_code,slug,category_key,brand_id,model_id,manufacture_year,model_year,mileage,price_cents,color,fuel,transmission,description,body_type)
        VALUES ($1,$2,'RADAR-HTTP','radar-http','car',$3,$4,2024,2024,100,1000000,'Preto','flex','manual','Veículo sintético','sedan')`, [organization,vehicleId,brandId,modelId]);
    });
    const priceInterest = await submit("register", { ...payload, phone: "(11) 99999-0032", name: "Busca sintética de preço",
      criteria: { ...payload.criteria, maxPrice: 800000 } });
    assert.equal(priceInterest.status, 201);
    const path = "/admin/automotive/" + organization + "/vehicles/" + vehicleId;
    const sharp = createRequire(new URL("../../../apps/api/package.json", import.meta.url))("sharp");
    const image = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#164655" } }).png().toBuffer();
    const stockAction = (suffix, method, body, isPhoto = false) => adminPage.evaluate(async ({ url, method, body, isPhoto }) => {
      const { csrf } = await (await fetch("/auth/me")).json();
      const headers = { "X-CSRF-Token": csrf };
      let data;
      if (isPhoto) {
        data = new FormData();
        data.append("photo", new Blob([new Uint8Array(body)], { type: "image/png" }), "synthetic.png");
      } else {
        headers["Content-Type"] = "application/json";
        data = JSON.stringify(body);
      }
      const result = await fetch(url, { method, headers, body: data });
      return { status: result.status, body: await result.json() };
    }, { url: path + suffix, method, body, isPhoto });
    const upload = await stockAction("/photos?revision=1", "POST", [...image], true);
    assert.equal(upload.status, 201, JSON.stringify(upload.body));
    const published = await stockAction("/publish", "POST", { revision: upload.body.revision });
    assert.equal(published.status, 200, JSON.stringify(published.body));
    const inspectRadar = () => adminPage.evaluate(async org => (await (await fetch("/admin/automotive/" + org + "/radar")).json()), organization);
    let radar = await inspectRadar();
    assert.equal(radar.summary.exact, 2);
    assert.equal(radar.outbox.length, 0);
    const reduced = await stockAction("", "PATCH", { revision: published.body.revision, price: 800000 });
    assert.equal(reduced.status, 200, JSON.stringify(reduced.body));
    radar = await inspectRadar();
    assert.equal(radar.summary.exact, 3);
    assert.equal(radar.items.find(item => item.name === "Busca sintética de preço").matches[0].stockCode, "RADAR-HTTP");
    assert.equal(radar.outbox.length, 0);
    await adminPage.goto(adminOrigin + "/automotive/radar");
    await adminPage.getByRole("heading", { name: "Radar de demanda" }).waitFor();
    await adminPage.getByText(/Configuração Meta presente.*Envio desligado no servidor/).waitFor();
    await adminPage.getByLabel("Limite diário", { exact: true }).fill("6");
    await adminPage.getByRole("button", { name: "Salvar controles de WhatsApp" }).click();
    await adminPage.getByText("Controles salvos.", { exact: true }).waitFor();
    await adminPage.reload();
    await adminPage.getByText(/Configuração Meta presente/).waitFor();
    assert.equal(await adminPage.getByLabel("Limite diário", { exact: true }).inputValue(), "6");
    await adminPage.getByText(payload.name, { exact: false }).first().waitFor();
    assert.equal(await adminPage.getByText(payload.name, { exact: false }).count(), 2);
    await adminPage.getByText(payload.name, { exact: false }).first().click();
    await adminPage.getByText("+5511999990031", { exact: false }).first().waitFor();
    assert.equal(await adminPage.getByRole("link", { name: "Abrir WhatsApp" }).count(), 0);
    const otherStatus = await adminPage.evaluate(async org =>
      (await fetch("/admin/automotive/" + org + "/radar")).status, randomUUID());
    assert.equal(otherStatus, 403);

    for (const [page, prefix] of [[publicPage, "radar-publico"], [adminPage, "radar-admin"]]) {
      for (const width of [1440, 375]) {
        await page.setViewportSize({ width, height: 1000 });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, prefix + " " + width);
        if (screenshotDirectory) await page.screenshot({ path: join(screenshotDirectory, prefix + "-" + width + ".png"), fullPage: true });
      }
    }

    const priceRow = adminPage.locator("details").filter({ hasText: "Busca sintética de preço" });
    await priceRow.locator("summary").click();
    await priceRow.getByRole("button", { name: "Pausar", exact: true }).click();
    await priceRow.locator("summary").filter({ hasText: "Pausado" }).waitFor();
    assert.equal((await inspectRadar()).summary.exact, 2);

    await publicPage.goto(publicOrigin + "/radar/#cancel=" + firstToken);
    await publicPage.getByRole("button", { name: "Cancelar este interesse" }).click();
    await publicPage.getByText("Interesse cancelado e dados de contato removidos.").waitFor();
    assert.equal((await submit("cancel", { token: firstToken })).status, 404);
    for (let index = 0; index < 4; index++) assert.equal((await submit("register", payload)).status, 201);
    assert.equal((await submit("register", payload)).status, 429);
    await withClient(connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD")), async db => {
      await verifyTarget(db, core.database);
      await db.query("DELETE FROM platform.role_permissions WHERE role_key=$1 AND permission_key NOT IN ('automotive.admin.access','automotive.leads.read')", [role]);
    });
    const readerPage = await browser.newPage();
    await readerPage.goto(adminOrigin + "/login");
    await readerPage.getByLabel("E-mail").fill(email);
    await readerPage.getByLabel("Senha", { exact: true }).fill(password);
    await readerPage.getByRole("button", { name: "Entrar", exact: true }).click();
    await readerPage.getByRole("navigation", { name: "Navegação principal" }).waitFor();
    await readerPage.goto(adminOrigin + "/automotive/radar");
    await readerPage.getByText(/Configuração Meta presente/).waitFor();
    assert.equal(await readerPage.getByRole("button", { name: "Salvar controles de WhatsApp" }).count(), 0);
    const forbidden = await readerPage.evaluate(async org => {
      const { csrf } = await (await fetch("/auth/me")).json();
      const root = "/admin/automotive/" + org + "/radar/whatsapp/";
      return Promise.all([(await fetch(root.slice(0, -1))).status, ...["settings", "approve"].map(async action => (await fetch(root + action, {
        method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
        body: JSON.stringify({}),
      })).status)]);
    }, organization);
    assert.deepEqual(forbidden, [200, 403, 403]);
    console.info("Radar Chromium: cadastro, consentimento, telefone, duplicidade permitida, autorização, cancelamento e limites passaram.");
    }
  } finally {
    await browser.close();
  }
} finally {
  await stop(storefront);
  await stop(admin);
  await stop(api);
  await rm(mediaRoot, { recursive: true, force: true });
  await withClient(connect(automotive.database, automotive.migrator, required("PLATFORM_AUTOMOTIVE_MIGRATOR_PASSWORD")), async db => {
    await verifyTarget(db, automotive.database);
    for (const table of ["vehicle_radar_dispatch_reservations","vehicle_radar_phone_challenges","vehicle_radar_delivery_settings","vehicle_radar_outbox", "vehicle_radar_matches", "vehicle_radar_interests", "vehicle_radar_limits"]) {
      await db.query("DELETE FROM platform." + table + " WHERE organization_id=$1", [organization]);
    }
    await db.query("UPDATE platform.vehicles SET publication_status='draft',cover_id=NULL WHERE organization_id=$1", [organization]);
    for (const table of ["vehicle_events","vehicle_photo_variants","vehicle_photographs","vehicle_verified_covers","vehicles","vehicle_model_categories","vehicle_models","vehicle_brands"]) {
      await db.query("DELETE FROM platform." + table + " WHERE organization_id=$1", [organization]);
    }
  });
  await withClient(connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD")), async db => {
    await verifyTarget(db, core.database);
    await db.query("DELETE FROM platform.sessions WHERE user_id=$1", [user]);
    await db.query("DELETE FROM platform.memberships WHERE user_id=$1", [user]);
    await db.query("DELETE FROM platform.role_permissions WHERE role_key=$1", [role]);
    await db.query("DELETE FROM platform.roles WHERE key=$1", [role]);
    await db.query("DELETE FROM platform.users WHERE id=$1", [user]);
    await db.query("DELETE FROM platform.organizations WHERE id IN ($1,$2)", [organization, alternateOrganization]);
  });
}
if (navigationOnly) console.info("17A.2: fixtures isoladas removidas.");
