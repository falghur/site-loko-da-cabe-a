import assert from "node:assert/strict";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import http from "node:http";
import { once } from "node:events";
import { networkInterfaces } from "node:os";
import { connect, domains, required, settings, verifyTarget } from "./config.mjs";

if (process.env.PLATFORM_DB_CLUSTER !== "development" || process.env.NODE_ENV === "production") {
  throw new Error("O smoke local exige PLATFORM_DB_CLUSTER=development e NODE_ENV diferente de production.");
}
if (process.env.RADAR_META_LIVE_DELIVERY === "true") {
  throw new Error("Envio real está habilitado; smoke local interrompido sem criar registro.");
}
const metaKeys = ["RADAR_META_ORGANIZATION_ID", "RADAR_META_ACCESS_TOKEN", "RADAR_META_APP_SECRET",
  "RADAR_META_WEBHOOK_TOKEN", "RADAR_META_WABA_ID", "RADAR_META_PHONE_NUMBER_ID", "RADAR_META_BUSINESS_PHONE",
  "RADAR_META_EXACT_TEMPLATE", "RADAR_META_SIMILAR_TEMPLATE"];
if (metaKeys.some(key => process.env[key]?.trim())) {
  throw new Error("A integração Meta está configurada; smoke local interrompido sem criar registro.");
}

const organizationId = required("AUTOMOTIVE_PUBLIC_ORGANIZATION_ID");
const testId = randomUUID();
const testName = `SMOKE Radar ${testId}`;
const phone = `+551199999${String(randomInt(0, 10_000)).padStart(4, "0")}`;
const brand = `Marca SMOKE ${testId}`;
const authSecret = Buffer.from(required("AUTH_SECRET"), "base64url");
if (authSecret.length !== 32 || authSecret.toString("base64url") !== required("AUTH_SECRET")) {
  throw new Error("AUTH_SECRET inválido para limpeza restrita dos contadores de teste.");
}
const radarHash = (purpose, value) => createHmac("sha256", authSecret)
  .update(JSON.stringify([purpose, organizationId, value])).digest("hex");
const clientAddressHashes = new Set(Object.values(networkInterfaces()).flat()
  .filter(value => value && value.family === "IPv4" && !value.internal)
  .flatMap(value => [value.address, `::ffff:${value.address}`])
  .map(value => radarHash("radar-address-limit", value)));
const phoneLimitHash = radarHash("radar-phone-limit", phone);
const core = settings(domains[0]);
const automotive = settings(domains[1]);
const coreDb = connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD"));
const autoDb = connect(automotive.database, automotive.migrator, required("PLATFORM_AUTOMOTIVE_MIGRATOR_PASSWORD"));
const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
let browser;
let astroProxy;
let createdInterestId;
let coreConnected = false;
let autoConnected = false;

function startProxy() {
  const server = http.createServer((request, response) => {
    const upstream = http.request({ hostname: "automotive-web", port: 4321, path: request.url,
      method: request.method, headers: request.headers }, result => {
      response.writeHead(result.statusCode ?? 502, result.headers);
      result.pipe(response);
    });
    upstream.on("error", () => {
      if (!response.headersSent) response.writeHead(502);
      response.end("Local Automotive proxy unavailable.");
    });
    request.pipe(upstream);
  });
  server.listen(4321, "0.0.0.0");
  return server;
}

async function cleanSyntheticInterest() {
  if (!autoConnected) return;
  if (!createdInterestId) {
    const candidates = await autoDb.query(`SELECT id FROM platform.vehicle_radar_interests
      WHERE organization_id=$1 AND customer_name=$2 AND phone=$3`, [organizationId, testName, phone]);
    assert.ok(candidates.rowCount <= 1, "Mais de um registro corresponde ao identificador sintético de teste.");
    createdInterestId = candidates.rows[0]?.id;
  }
  if (createdInterestId) {
    await autoDb.query("BEGIN");
    try {
      await autoDb.query("DELETE FROM platform.vehicle_radar_outbox WHERE organization_id=$1 AND interest_id=$2",
        [organizationId, createdInterestId]);
      await autoDb.query("DELETE FROM platform.vehicle_radar_matches WHERE organization_id=$1 AND interest_id=$2",
        [organizationId, createdInterestId]);
      await autoDb.query("DELETE FROM platform.vehicle_radar_phone_challenges WHERE organization_id=$1 AND interest_id=$2",
        [organizationId, createdInterestId]);
      const result = await autoDb.query("DELETE FROM platform.vehicle_radar_interests WHERE organization_id=$1 AND id=$2 AND customer_name=$3 AND phone=$4",
        [organizationId, createdInterestId, testName, phone]);
      assert.equal(result.rowCount, 1, "Cleanup não encontrou exatamente o registro sintético identificado.");
      await autoDb.query("COMMIT");
      createdInterestId = undefined;
    } catch (error) {
      await autoDb.query("ROLLBACK");
      throw error;
    }
  }
  const limiterKeys = [...clientAddressHashes, phoneLimitHash];
  const limits = await autoDb.query("DELETE FROM platform.vehicle_radar_limits WHERE organization_id=$1 AND key_hash=ANY($2::text[])",
    [organizationId, limiterKeys]);
  console.info(`Cleanup local: registro sintético removido; ${limits.rowCount} contador(es) de teste removido(s).`);
}

try {
  await coreDb.connect();
  coreConnected = true;
  await verifyTarget(coreDb, core.database);
  const organization = await coreDb.query("SELECT 1 FROM platform.organizations WHERE id=$1 AND kind='automotive'", [organizationId]);
  assert.equal(organization.rowCount, 1, "A organização pública não existe como Automotive no core local.");
  const memberships = await coreDb.query(`SELECT m.role_key,
      EXISTS(SELECT 1 FROM platform.role_permissions p WHERE p.role_key=m.role_key AND p.permission_key='automotive.leads.read') AS can_read
    FROM platform.memberships m WHERE m.organization_id=$1 AND m.is_active`, [organizationId]);
  const readMemberships = memberships.rows.filter(row => row.can_read).length;

  await autoDb.connect();
  autoConnected = true;
  await verifyTarget(autoDb, automotive.database);
  const runtime = await autoDb.query(`SELECT
      has_table_privilege('platform_automotive_runtime','platform.vehicle_radar_interests','SELECT,INSERT,UPDATE') AS interests,
      has_table_privilege('platform_automotive_runtime','platform.vehicle_radar_limits','SELECT,INSERT,UPDATE,DELETE') AS limits,
      has_table_privilege('platform_automotive_runtime','platform.vehicle_radar_delivery_settings','SELECT,INSERT,UPDATE') AS settings,
      has_table_privilege('platform_automotive_runtime','platform.vehicle_radar_phone_challenges','SELECT,INSERT,UPDATE') AS challenges,
      has_table_privilege('platform_automotive_runtime','platform.vehicle_radar_suppressions','SELECT,INSERT,UPDATE,DELETE') AS suppressions`);
  assert.ok(Object.values(runtime.rows[0]).every(Boolean), "Faltam privilégios runtime das migrations 016/017.");

  astroProxy = startProxy();
  await once(astroProxy, "listening");
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
  const browserErrors = [];
  page.on("pageerror", error => browserErrors.push(error.name));
  const origin = "http://automotive.localhost:4321";
  assert.equal((await page.goto("http://localhost:4321/radar/"))?.status(), 200);
  assert.equal(page.url(), origin + "/radar/", "Host local legado não redirecionou para a origem Automotive protegida.");
  await page.setViewportSize({ width: 390, height: 844 });
  const mobileLayout = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    page: document.documentElement.scrollWidth,
    controls: [...document.querySelectorAll("#radar-form input:not([type=checkbox]):not([type=radio]), #radar-form select, #radar-form textarea")]
      .map(element => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, width: rect.width };
      }),
  }));
  assert.ok(mobileLayout.page <= mobileLayout.viewport, "Formulário tem overflow horizontal em 390px.");
  assert.ok(mobileLayout.controls.every(control => control.left >= 0 && control.right <= mobileLayout.viewport && control.width >= 200),
    "Um campo do formulário não pode ser usado confortavelmente na largura móvel.");
  await page.setViewportSize({ width: 1365, height: 900 });
  await page.getByLabel("Nome", { exact: true }).fill(testName);
  await page.getByLabel("WhatsApp com DDD").fill(`(11) 99999-${phone.slice(-4)}`);
  await page.getByLabel("Tipo de veículo").selectOption("car");
  await page.getByLabel("Marca", { exact: true }).fill(brand);
  await page.getByRole("checkbox").check();

  const responsePromise = page.waitForResponse(response => response.url().includes("/api/public/automotive/radar/register") &&
    response.request().method() === "POST");
  await page.getByRole("button", { name: "Cadastrar interesse" }).click();
  const response = await responsePromise;
  const result = await response.json();
  assert.equal(response.status(), 201, JSON.stringify(result));
  assert.equal(result.state, "pending_verification");
  assert.equal(result.verificationAvailable, false);
  assert.equal("verificationUrl" in result, false);
  assert.equal(result.matches.length, 0, "O critério sintético inesperadamente encontrou veículos.");
  await page.getByText(/integração com WhatsApp está indisponível/i).waitFor();
  await page.getByText(/continua aguardando verificação/i).waitFor();
  await page.getByText(/nenhum aviso será enviado/i).waitFor();
  const cancelLink = page.getByRole("link", { name: "Guardar link privado para cancelar" });
  const cancelHref = await cancelLink.getAttribute("href");
  assert.match(cancelHref ?? "", /^#cancel=[A-Za-z0-9_-]{43}$/);
  await cancelLink.click();
  await page.getByRole("button", { name: "Cancelar este interesse" }).waitFor();
  assert.equal(await page.getByRole("link", { name: "Confirmar meu número pelo WhatsApp" }).count(), 0);

  const persisted = await autoDb.query(`SELECT id,customer_name,phone,criteria,state,consent_version,consent_source,
      consented_at,phone_verified_at,ownership_hash
    FROM platform.vehicle_radar_interests WHERE organization_id=$1 AND customer_name=$2 AND phone=$3`,
  [organizationId, testName, phone]);
  assert.equal(persisted.rowCount, 1, "O cadastro sintético não foi persistido uma única vez.");
  createdInterestId = persisted.rows[0].id;
  const interest = persisted.rows[0];
  assert.equal(interest.state, "pending_verification");
  assert.equal(interest.phone, phone, "Telefone foi normalizado incorretamente.");
  assert.equal(interest.consent_version, "whatsapp-radar-v1");
  assert.equal(interest.consent_source, "public-radar");
  assert.ok(interest.consented_at);
  assert.equal(interest.phone_verified_at, null, "O telefone foi verificado sem o fluxo Meta.");
  assert.ok(interest.ownership_hash, "O token privado de cancelamento não foi persistido como hash.");
  assert.deepEqual(interest.criteria, { category: "car", brand });
  assert.deepEqual(browserErrors, []);

  console.info(JSON.stringify({
    status: "PASS", environment: "Docker local development", publicPage: 200, registration: response.status(),
    state: interest.state, phoneNormalized: true, consentStored: true, phoneUnverified: true,
    metaUnavailable: result.verificationAvailable === false, realMessages: 0, privateCancellationLink: true, mobileControlsUsable: true,
    runtimePrivileges: runtime.rows[0], adminEligibleMemberships: readMemberships,
    adminRadar: readMemberships ? "authorization exists; browser view needs authorized credentials" : "blocked: no active membership has automotive.leads.read",
  }));
} finally {
  await browser?.close();
  if (astroProxy?.listening) {
    astroProxy.close();
    await once(astroProxy, "close");
  }
  try {
    await cleanSyntheticInterest();
  } finally {
    if (autoConnected) await autoDb.end();
    if (coreConnected) await coreDb.end();
  }
  if (createdInterestId) throw new Error("Synthetic Radar interest remains in the local database.");
}
