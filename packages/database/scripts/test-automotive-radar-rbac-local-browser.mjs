import assert from "node:assert/strict";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import http from "node:http";
import { once } from "node:events";
import { networkInterfaces } from "node:os";
import { connect, domains, required, settings, verifyTarget } from "./config.mjs";

if (process.env.PLATFORM_DB_CLUSTER !== "development" || process.env.NODE_ENV === "production") {
  throw new Error("A validação RBAC exige PostgreSQL local development.");
}
if (process.env.RADAR_META_LIVE_DELIVERY === "true") throw new Error("Entrega Meta habilitada; validação interrompida.");
const metaKeys = ["RADAR_META_ORGANIZATION_ID", "RADAR_META_ACCESS_TOKEN", "RADAR_META_APP_SECRET",
  "RADAR_META_WEBHOOK_TOKEN", "RADAR_META_WABA_ID", "RADAR_META_PHONE_NUMBER_ID", "RADAR_META_BUSINESS_PHONE",
  "RADAR_META_EXACT_TEMPLATE", "RADAR_META_SIMILAR_TEMPLATE"];
if (metaKeys.some(key => process.env[key]?.trim())) throw new Error("Integração Meta configurada; validação interrompida.");

const organizationId = required("AUTOMOTIVE_PUBLIC_ORGANIZATION_ID");
const adminEmail = required("ADMIN_SMOKE_EMAIL");
const adminPassword = required("ADMIN_SMOKE_PASSWORD");
const automotiveEmail = required("AUTOMOTIVE_SMOKE_EMAIL");
const automotivePassword = required("AUTOMOTIVE_SMOKE_PASSWORD");
const testId = randomUUID();
const customerName = `SMOKE RBAC Radar ${testId}`;
const phone = `+551199999${String(randomInt(0, 10_000)).padStart(4, "0")}`;
const brand = `Marca SMOKE ${testId}`;
const authSecret = Buffer.from(required("AUTH_SECRET"), "base64url");
assert.equal(authSecret.length, 32, "AUTH_SECRET local inválido.");
const radarHash = (purpose, value) => createHmac("sha256", authSecret)
  .update(JSON.stringify([purpose, organizationId, value])).digest("hex");
const addressHashes = new Set(Object.values(networkInterfaces()).flat()
  .filter(value => value && value.family === "IPv4" && !value.internal)
  .flatMap(value => [value.address, `::ffff:${value.address}`])
  .map(address => radarHash("radar-address-limit", address)));
const phoneHash = radarHash("radar-phone-limit", phone);
const core = settings(domains[0]);
const automotive = settings(domains[1]);
const coreDb = connect(core.database, core.migrator, required("PLATFORM_CORE_MIGRATOR_PASSWORD"));
const autoDb = connect(automotive.database, automotive.migrator, required("PLATFORM_AUTOMOTIVE_MIGRATOR_PASSWORD"));
const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
const adminOrigin = "http://admin.localhost:5173";
const automotiveOrigin = "http://automotive.localhost:4321";
const serverSnapshot = { coreConnected: false, autoConnected: false, interestId: null,
  syntheticSettingsCreated: false, priorLimitRows: new Map(), startedAt: null };
let browser;
const proxies = [];
const authenticatedPages = [];
let targetUserId;

async function startProxy(port, hostname) {
  const server = http.createServer((request, response) => {
    const upstream = http.request({ hostname, port, path: request.url, method: request.method, headers: request.headers }, result => {
      response.writeHead(result.statusCode ?? 502, result.headers);
      result.pipe(response);
    });
    upstream.on("error", () => {
      if (!response.headersSent) response.writeHead(502);
      response.end("Local Docker upstream unavailable.");
    });
    request.pipe(upstream);
  });
  server.listen(port, "0.0.0.0");
  await once(server, "listening");
  proxies.push(server);
}

async function login(page, email, password) {
  await page.goto(adminOrigin + "/login");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.getByRole("button", { name: "Trocar organização" }).waitFor();
  authenticatedPages.push(page);
}

async function logout(page) {
  return page.evaluate(async () => {
    const current = await fetch("/auth/me", { cache: "no-store" });
    if (current.status === 401) return "already-ended";
    if (!current.ok) return `session-${current.status}`;
    const identity = await current.json();
    const response = await fetch("/auth/logout", { method: "POST", cache: "no-store",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": identity.csrf }, body: "{}" });
    return response.status;
  });
}

async function cleanSyntheticRecords() {
  if (serverSnapshot.autoConnected) {
    if (!serverSnapshot.interestId) {
      const matches = await autoDb.query(`SELECT id FROM platform.vehicle_radar_interests
        WHERE organization_id=$1 AND customer_name=$2 AND phone=$3`, [organizationId, customerName, phone]);
      assert.ok(matches.rowCount <= 1, "Mais de um registro corresponde aos identificadores sintéticos.");
      serverSnapshot.interestId = matches.rows[0]?.id ?? null;
    }
    if (serverSnapshot.interestId) {
      await autoDb.query("BEGIN");
      try {
        await autoDb.query("DELETE FROM platform.vehicle_radar_outbox WHERE organization_id=$1 AND interest_id=$2",
          [organizationId, serverSnapshot.interestId]);
        await autoDb.query("DELETE FROM platform.vehicle_radar_matches WHERE organization_id=$1 AND interest_id=$2",
          [organizationId, serverSnapshot.interestId]);
        await autoDb.query("DELETE FROM platform.vehicle_radar_phone_challenges WHERE organization_id=$1 AND interest_id=$2",
          [organizationId, serverSnapshot.interestId]);
        const deleted = await autoDb.query(`DELETE FROM platform.vehicle_radar_interests
          WHERE organization_id=$1 AND id=$2 AND customer_name=$3 AND phone=$4`,
        [organizationId, serverSnapshot.interestId, customerName, phone]);
        assert.equal(deleted.rowCount, 1, "Cleanup não encontrou exatamente o interesse sintético.");
        await autoDb.query("COMMIT");
        serverSnapshot.interestId = null;
      } catch (error) {
        await autoDb.query("ROLLBACK");
        throw error;
      }
    }

    if (serverSnapshot.syntheticSettingsCreated && targetUserId) {
      const removed = await autoDb.query(`DELETE FROM platform.vehicle_radar_delivery_settings
        WHERE organization_id=$1 AND updated_by=$2 AND enabled=false AND emergency_stop=true
          AND approval_mode='manual' AND exact_enabled=true AND similar_enabled=false
          AND daily_limit=5 AND monthly_limit=30 AND budget_cents=0 AND estimated_cost_cents=0
          AND cooldown_hours=72 AND interest_days=90`, [organizationId, targetUserId]);
      assert.equal(removed.rowCount, 1, "A configuração criada pelo smoke não pôde ser removida de forma precisa.");
      serverSnapshot.syntheticSettingsCreated = false;
    }

    const hashes = [...addressHashes, phoneHash];
    for (const hash of hashes) {
      const previous = serverSnapshot.priorLimitRows.get(hash);
      if (previous) {
        await autoDb.query(`UPDATE platform.vehicle_radar_limits SET window_started_at=$3,attempts=$4
          WHERE organization_id=$1 AND key_hash=$2 AND attempts=$5`,
        [organizationId, hash, previous.window_started_at, previous.attempts, previous.attempts + 1]);
      } else {
        await autoDb.query(`DELETE FROM platform.vehicle_radar_limits WHERE organization_id=$1 AND key_hash=$2
          AND attempts=1 AND window_started_at >= $3`, [organizationId, hash, serverSnapshot.startedAt]);
      }
    }
  }
}

try {
  await coreDb.connect();
  serverSnapshot.coreConnected = true;
  await verifyTarget(coreDb, core.database);
  const organizations = await coreDb.query("SELECT id,name,kind FROM platform.organizations WHERE id=$1", [organizationId]);
  assert.equal(organizations.rowCount, 1, "Organização pública ausente no Core local.");
  assert.equal(organizations.rows[0].kind, "automotive");
  const organizationName = organizations.rows[0].name;

  const accountRows = await coreDb.query(`
    SELECT u.id,u.email,EXISTS(SELECT 1 FROM platform.platform_administrators a WHERE a.user_id=u.id) AS platform_admin,
      m.role_key,m.is_active,
      (SELECT array_agg(rp.permission_key ORDER BY rp.permission_key) FROM platform.role_permissions rp
        WHERE rp.role_key=m.role_key) AS permissions
    FROM platform.users u JOIN platform.memberships m ON m.user_id=u.id AND m.organization_id=$3
    WHERE u.email IN ($1,$2) AND u.is_active AND m.is_active`, [adminEmail, automotiveEmail, organizationId]);
  const admin = accountRows.rows.find(row => row.email === adminEmail);
  const target = accountRows.rows.find(row => row.email === automotiveEmail);
  assert.ok(admin && admin.platform_admin && admin.role_key === "member", "Conta restrita de homologação não corresponde ao estado esperado.");
  assert.ok(target && !target.platform_admin && ["automotive_inventory_manager", "automotive_owner"].includes(target.role_key),
    "Conta Automotive de homologação não corresponde ao perfil esperado.");
  assert.deepEqual(admin.permissions ?? [], [], "O papel member local tem permissões inesperadas.");
  const inventoryManagerPermissions = await coreDb.query(`SELECT permission_key FROM platform.role_permissions
    WHERE role_key='automotive_inventory_manager' ORDER BY permission_key`);
  assert.ok(!inventoryManagerPermissions.rows.some(row => ["automotive.leads.read", "automotive.settings.manage"].includes(row.permission_key)),
    "O perfil de estoque recebeu permissões comerciais que deveriam permanecer fora dele.");
  targetUserId = target.id;

  const priorSchoolMembership = await coreDb.query(`SELECT m.role_key FROM platform.memberships m
    JOIN platform.organizations o ON o.id=m.organization_id
    WHERE m.user_id=$1 AND o.kind='martial_arts'`, [targetUserId]);
  const [initialSettings, managerAssignments] = await Promise.all([
    autoDb.connect().then(() => { serverSnapshot.autoConnected = true; return verifyTarget(autoDb, automotive.database); })
      .then(() => autoDb.query("SELECT 1 FROM platform.vehicle_radar_delivery_settings WHERE organization_id=$1", [organizationId])),
    coreDb.query("SELECT count(*)::int AS n FROM platform.memberships WHERE role_key='automotive_inventory_manager' AND is_active"),
  ]);
  assert.equal(initialSettings.rowCount, 0, "Já existe configuração de WhatsApp local; o smoke não a alterará.");
  assert.ok(managerAssignments.rows[0].n >= (target.role_key === "automotive_inventory_manager" ? 1 : 0));

  const ownerTemplate = await coreDb.query(`SELECT p.key FROM platform.role_permissions rp
    JOIN platform.permissions p ON p.key=rp.permission_key WHERE rp.role_key='automotive_owner' ORDER BY p.key`);
  const expectedOwnerPermissions = [
    "automotive.admin.access", "automotive.arrivals.manage", "automotive.arrivals.read", "automotive.catalog.manage",
    "automotive.catalog.read", "automotive.leads.manage", "automotive.leads.read", "automotive.settings.manage",
    "automotive.settings.read", "automotive.social_links.manage", "automotive.testimonials.manage",
    "automotive.testimonials.read", "automotive.vehicles.archive", "automotive.vehicles.create",
    "automotive.vehicles.publish", "automotive.vehicles.read", "automotive.vehicles.status.correct",
    "automotive.vehicles.status.manage", "automotive.vehicles.update", "automotive.videos.manage",
    "automotive.videos.read", "automotive.visits.manage", "automotive.visits.read",
  ];
  assert.deepEqual(ownerTemplate.rows.map(row => row.key), expectedOwnerPermissions, "Template automotivo não corresponde ao escopo esperado.");
  assert.ok(ownerTemplate.rows.every(row => row.key.startsWith("automotive.")), "Template contém permissão de outra área.");

  await startProxy(5173, "admin");
  await startProxy(4321, "automotive-web");
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const pageErrors = [];
  const managerContext = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const managerPage = await managerContext.newPage();
  managerPage.on("pageerror", error => pageErrors.push(error.name));
  await login(managerPage, adminEmail, adminPassword);
  const platformSession = await managerPage.evaluate(async () => {
    const response = await fetch("/auth/me", { cache: "no-store" });
    const body = response.ok ? await response.json() : null;
    return { status: response.status, platformAdmin: body?.platformAdmin === true };
  });
  assert.equal(platformSession.status, 200, "Sessão administrativa não permaneceu autenticada.");
  assert.equal(platformSession.platformAdmin, true, "Fixture de homologação não é administradora da plataforma.");
  await managerPage.getByRole("link", { name: "Usuários e acessos" }).click();
  await managerPage.getByRole("heading", { name: "Usuários e acessos" }).waitFor();
  await managerPage.getByLabel("Empresa").selectOption(organizationId);
  const targetRow = managerPage.locator("li").filter({ hasText: automotiveEmail });
  await targetRow.waitFor();
  await targetRow.getByRole("button", {name:"Editar acesso"}).click();
  const roleSelect = targetRow.locator('select[name="role"]');
  assert.equal(await roleSelect.locator('option[value="automotive_owner"]').count(), 1,
    "O perfil owner não foi publicado no catálogo de perfis Automotive.");
  let assignmentHttp = "already-assigned";
  if (target.role_key === "automotive_inventory_manager") {
    await roleSelect.selectOption("automotive_owner");
    const roleChange = managerPage.waitForResponse(response => response.url().includes("/auth/managed-users/change") &&
      response.request().method() === "POST");
    await targetRow.getByRole("button", { name: "Salvar acesso" }).click();
    const changedResponse = await roleChange;
    assert.equal(changedResponse.status(), 204, "A troca de papel foi rejeitada pelo provisionador autorizado.");
    await managerPage.getByText("Acesso atualizado.", { exact: true }).waitFor();
    assignmentHttp = changedResponse.status();
  } else {
    assert.equal(await roleSelect.inputValue(), "automotive_owner", "A conta vinculada tem papel inesperado.");
  }

  const assignment = await coreDb.query(`SELECT m.role_key,u.id,EXISTS(
      SELECT 1 FROM platform.platform_administrators a WHERE a.user_id=u.id) AS platform_admin
    FROM platform.memberships m JOIN platform.users u ON u.id=m.user_id
    WHERE m.organization_id=$1 AND u.email=$2 AND m.is_active AND u.is_active`, [organizationId, automotiveEmail]);
  assert.equal(assignment.rowCount, 1);
  assert.equal(assignment.rows[0].role_key, "automotive_owner");
  assert.equal(assignment.rows[0].platform_admin, false);
  assert.equal(assignment.rows[0].id, targetUserId);
  const schoolMembershipAfter = await coreDb.query(`SELECT m.role_key FROM platform.memberships m
    JOIN platform.organizations o ON o.id=m.organization_id
    WHERE m.user_id=$1 AND o.kind='martial_arts'`, [targetUserId]);
  assert.deepEqual(schoolMembershipAfter.rows, priorSchoolMembership.rows, "A associação Martial Arts sofreu alteração.");
  const audit = await coreDb.query(`SELECT event,previous_role,new_role FROM platform.panel_access_events
    WHERE user_id=$1 AND organization_id=$2 AND event='changed' ORDER BY created_at DESC,id DESC LIMIT 1`,
  [targetUserId, organizationId]);
  assert.equal(audit.rowCount, 1);
  assert.equal(audit.rows[0].previous_role, "automotive_inventory_manager");
  assert.equal(audit.rows[0].new_role, "automotive_owner");

  await verifyTarget(autoDb, automotive.database);
  const knownHashes = [...addressHashes, phoneHash];
  const previousLimits = await autoDb.query(`SELECT key_hash,window_started_at,attempts FROM platform.vehicle_radar_limits
    WHERE organization_id=$1 AND key_hash=ANY($2::text[])`, [organizationId, knownHashes]);
  for (const row of previousLimits.rows) serverSnapshot.priorLimitRows.set(row.key_hash, row);
  serverSnapshot.startedAt = new Date();
  const runtimePermissions = await autoDb.query(`SELECT
      has_table_privilege('platform_automotive_runtime','platform.vehicle_radar_interests','SELECT,INSERT,UPDATE') AS interests,
      has_table_privilege('platform_automotive_runtime','platform.vehicle_radar_limits','SELECT,INSERT,UPDATE,DELETE') AS limits`);
  assert.ok(Object.values(runtimePermissions.rows[0]).every(Boolean), "Privilégios runtime do Radar ausentes.");

  const publicContext = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const publicPage = await publicContext.newPage();
  publicPage.on("pageerror", error => pageErrors.push(error.name));
  assert.equal((await publicPage.goto(automotiveOrigin + "/radar/"))?.status(), 200);
  await publicPage.getByLabel("Nome", { exact: true }).fill(customerName);
  await publicPage.getByLabel("WhatsApp com DDD").fill(`(11) 99999-${phone.slice(-4)}`);
  await publicPage.getByLabel("Tipo de veículo").selectOption("car");
  await publicPage.getByLabel("Marca", { exact: true }).fill(brand);
  await publicPage.getByRole("checkbox").check();
  const registrationWait = publicPage.waitForResponse(response => response.url().includes("/api/public/automotive/radar/register") &&
    response.request().method() === "POST");
  await publicPage.getByRole("button", { name: "Cadastrar interesse" }).click();
  const registration = await registrationWait;
  const registrationBody = await registration.json();
  assert.equal(registration.status(), 201, JSON.stringify(registrationBody));
  assert.equal(registrationBody.state, "pending_verification");
  assert.equal(registrationBody.verificationAvailable, false);
  assert.equal("verificationUrl" in registrationBody, false);
  await publicPage.getByText(/integração com WhatsApp está indisponível/i).waitFor();
  await publicPage.getByText(/continua aguardando verificação/i).waitFor();
  await publicPage.getByText(/nenhum aviso será enviado/i).waitFor();
  const persisted = await autoDb.query(`SELECT id,customer_name,phone,state,consent_version,consent_source,
      consented_at,phone_verified_at,ownership_hash FROM platform.vehicle_radar_interests
    WHERE organization_id=$1 AND customer_name=$2 AND phone=$3`, [organizationId, customerName, phone]);
  assert.equal(persisted.rowCount, 1);
  const interest = persisted.rows[0];
  serverSnapshot.interestId = interest.id;
  assert.equal(interest.state, "pending_verification");
  assert.equal(interest.consent_version, "whatsapp-radar-v1");
  assert.equal(interest.consent_source, "public-radar");
  assert.ok(interest.consented_at && interest.ownership_hash);
  assert.equal(interest.phone_verified_at, null);

  const ownerContext = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const ownerPage = await ownerContext.newPage();
  ownerPage.on("pageerror", error => pageErrors.push(error.name));
  await login(ownerPage, automotiveEmail, automotivePassword);
  const selector = ownerPage.getByRole("button", { name: "Trocar organização" });
  await selector.click();
  const option = ownerPage.getByRole("menuitem", {name: organizationName, exact: true});
  if (await option.isEnabled()) await option.click();
  else await ownerPage.keyboard.press("Escape");
  await ownerPage.waitForURL("**/automotive");
  for (const group of ["Estoque", "Comercial", "Próximas chegadas", "Mídia", "Site institucional", "Configurações"]) {
    assert.equal(await ownerPage.getByRole("button", { name: group, exact: true }).count(), 1,
      `A navegação do módulo ${group} não ficou disponível para o papel Automotive owner.`);
  }
  const commercial = ownerPage.getByRole("button", { name: "Comercial" });
  if (await commercial.getAttribute("aria-expanded") !== "true") await commercial.click();
  assert.equal(await commercial.getAttribute("aria-expanded"), "true", "Grupo Comercial não expandiu.");
  const radarLink = ownerPage.locator(".sidebar").getByRole("link", { name: "Radar de demanda", exact: true });
  await radarLink.waitFor();
  const radarResponse = ownerPage.waitForResponse(response => response.url().includes(`/admin/automotive/${organizationId}/radar?`) &&
    response.request().method() === "GET");
  const whatsappResponse = ownerPage.waitForResponse(response => response.url().endsWith(`/admin/automotive/${organizationId}/radar/whatsapp`) &&
    response.request().method() === "GET");
  await radarLink.click();
  await ownerPage.getByRole("heading", { name: "Radar de demanda" }).waitFor();
  const [radarHttp, whatsappHttp] = await Promise.all([radarResponse, whatsappResponse]);
  assert.equal(radarHttp.status(), 200);
  assert.equal(whatsappHttp.status(), 200);
  const radarData = await radarHttp.json();
  const whatsappData = await whatsappHttp.json();
  assert.ok(radarData.items.some(item => item.id === interest.id && item.name === customerName),
    "Interesse sintético não apareceu na API real do Admin Radar.");
  assert.equal(whatsappData.configured, false);
  assert.equal(whatsappData.runtimeEnabled, false);
  assert.equal(whatsappData.settings, null);
  await ownerPage.getByRole("heading", { name: "WhatsApp", exact: true }).waitFor();
  assert.equal(await ownerPage.getByRole("button", { name: "Salvar controles de WhatsApp" }).count(), 1,
    "O perfil owner não recebeu a interface de gestão do WhatsApp.");
  const interestSummary = ownerPage.locator("details summary").filter({ hasText: customerName });
  await interestSummary.waitFor();
  await interestSummary.click();
  await ownerPage.getByText(/Consentimento.*whatsapp-radar-v1.*public-radar/).waitFor();
  assert.ok(await ownerPage.getByRole("button", { name: "Pausar" }).count() >= 1,
    "A gestão de notificações/interesses não foi disponibilizada ao papel owner.");

  // Exercise the server-side write permission with only a disabled, emergency-stopped local configuration.
  const saveWait = ownerPage.waitForResponse(response => response.url().endsWith(`/admin/automotive/${organizationId}/radar/whatsapp/settings`) &&
    response.request().method() === "PUT");
  await ownerPage.getByRole("button", { name: "Salvar controles de WhatsApp" }).click();
  const saveResponse = await saveWait;
  assert.equal(saveResponse.status(), 200, "A autorização de gravação das configurações foi rejeitada.");
  serverSnapshot.syntheticSettingsCreated = true;
  await ownerPage.getByRole("status").filter({ hasText: "Controles salvos." }).waitFor();
  const savedSettings = await autoDb.query(`SELECT enabled,emergency_stop,updated_by FROM platform.vehicle_radar_delivery_settings
    WHERE organization_id=$1`, [organizationId]);
  assert.equal(savedSettings.rowCount, 1);
  assert.equal(savedSettings.rows[0].enabled, false);
  assert.equal(savedSettings.rows[0].emergency_stop, true);
  assert.equal(savedSettings.rows[0].updated_by, targetUserId);

  // A platform access administrator remains a restricted Automotive member.
  const restrictedPage = managerPage;
  const restrictedNavCount = await restrictedPage.getByRole("button", { name: "Comercial" }).count();
  assert.equal(restrictedNavCount, 0, "Conta restrita passou a ver a navegação Comercial.");
  const restrictedRequest = await restrictedPage.evaluate(async path => {
    const response = await fetch(path, { cache: "no-store" });
    return { status: response.status };
  }, `/admin/automotive/${organizationId}/radar`);
  assert.equal(restrictedRequest.status, 403, "RBAC não rejeitou a conta member no endpoint do Radar.");
  const restrictedWhatsAppRead = await restrictedPage.evaluate(async path => {
    const response = await fetch(path, { cache: "no-store" });
    return { status: response.status };
  }, `/admin/automotive/${organizationId}/radar/whatsapp`);
  assert.equal(restrictedWhatsAppRead.status, 403, "RBAC não rejeitou leitura das configurações para a conta member.");
  const restrictedWhatsAppWrite = await restrictedPage.evaluate(async ({ path, organizationId }) => {
    const me = await (await fetch("/auth/me", { cache: "no-store" })).json();
    const response = await fetch(path, { method: "PUT", cache: "no-store",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": me.csrf },
      body: JSON.stringify({ enabled: false, emergency_stop: true, approval_mode: "manual", exact_enabled: true,
        similar_enabled: false, daily_limit: 5, monthly_limit: 30, budget_cents: 0, estimated_cost_cents: 0,
        cooldown_hours: 72, interest_days: 90, organizationId }) });
    return { status: response.status };
  }, { path: `/admin/automotive/${organizationId}/radar/whatsapp/settings`, organizationId });
  assert.equal(restrictedWhatsAppWrite.status, 403, "RBAC não rejeitou alteração de configurações para a conta member.");
  const memberAfter = await coreDb.query(`SELECT m.role_key,EXISTS(
      SELECT 1 FROM platform.role_permissions p WHERE p.role_key=m.role_key AND p.permission_key='automotive.leads.read') AS can_read,
      EXISTS(SELECT 1 FROM platform.role_permissions p WHERE p.role_key=m.role_key AND p.permission_key='automotive.settings.manage') AS can_manage
    FROM platform.memberships m JOIN platform.users u ON u.id=m.user_id
    WHERE m.organization_id=$1 AND u.email=$2 AND m.is_active`, [organizationId, adminEmail]);
  assert.deepEqual(memberAfter.rows, [{ role_key: "member", can_read: false, can_manage: false }]);
  const managerAfter = await coreDb.query(`SELECT count(*)::int AS n FROM platform.memberships
    WHERE role_key='automotive_inventory_manager' AND is_active`);
  const unchangedManager = await coreDb.query(`SELECT count(*)::int AS n FROM platform.role_permissions
    WHERE role_key='automotive_inventory_manager' AND permission_key IN ('automotive.leads.read','automotive.leads.manage',
      'automotive.settings.read','automotive.settings.manage')`);
  assert.equal(managerAfter.rows[0].n, managerAssignments.rows[0].n -
    (target.role_key === "automotive_inventory_manager" ? 1 : 0));
  assert.equal(unchangedManager.rows[0].n, 0);
  assert.deepEqual(pageErrors, []);

  console.info(JSON.stringify({
    status: "PASS", organization: organizationName, assignedRole: "automotive_owner",
    grants: expectedOwnerPermissions, auditedChange: `${audit.rows[0].previous_role} -> ${audit.rows[0].new_role}`,
    automotiveMembershipOnly: true, publicRegistration: registration.status(), adminRadar: radarHttp.status(),
    interestVisibleInAdmin: true, whatsappRead: whatsappHttp.status(), whatsappSettingsWrite: saveResponse.status(),
    whatsappConfigured: false, runtimeDeliveryEnabled: false, emergencyStop: true,
    restrictedMemberNavigation: "hidden", restrictedRadarApi: restrictedRequest.status,
    restrictedWhatsAppRead: restrictedWhatsAppRead.status, restrictedWhatsAppWrite: restrictedWhatsAppWrite.status,
    inventoryManagerPermissionsExpanded: false,
  }));

  console.info(`Atribuição via painel: ${assignmentHttp}.`);
} finally {
  const logoutResults = [];
  for (const page of authenticatedPages) {
    try { logoutResults.push(await logout(page)); } catch { logoutResults.push("unreachable"); }
  }
  await browser?.close();
  for (const server of proxies) {
    server.close();
    await once(server, "close");
  }
  try {
    await cleanSyntheticRecords();
  } finally {
    if (serverSnapshot.autoConnected) await autoDb.end();
    if (serverSnapshot.coreConnected) await coreDb.end();
  }
  if (serverSnapshot.interestId || serverSnapshot.syntheticSettingsCreated) {
    throw new Error("Registro sintético do Radar ou configuração temporária ainda existe.");
  }
  if (logoutResults.some(result => result !== 204 && result !== "already-ended")) {
    throw new Error(`Logout de sessões Chromium não confirmado: ${logoutResults.join(", ")}.`);
  }
  if (logoutResults.length) console.info(`Sessões Chromium encerradas: ${logoutResults.length}.`);
}
