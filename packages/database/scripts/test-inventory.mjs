import { inventoryBrowser, verifyPublicCategory } from "./test-inventory-browser.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { chmod, mkdtemp, readdir, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest) throw Error("Use somente o cluster de testes.");
const [core, inventory] = domains.map(settings);
const useDatabase = (target, role, operation) =>
  withClient(connect(target.database, target[role.toLowerCase()], required(`PLATFORM_${target.env}_${role}_PASSWORD`)), async (client) => {
    await verifyTarget(client, target.database);
    return operation(client);
  });
const org = randomUUID(), secondOrg = randomUUID(), school = randomUUID();
const user = randomUUID(), reader = randomUUID(), platformAdmin = randomUUID();
const role = "fixture-stock-" + randomUUID(), readerRole = "fixture-read-" + randomUUID();
const origin = "http://admin.localhost:5173";
const bridge = randomBytes(32).toString("base64url");
const publicBridge = randomBytes(32).toString("base64url");
const password = randomBytes(24).toString("base64url");
const hashed = await hashAdminPassword(password);
const email = (id) => `${id}@example.test`;
const base = "http://localhost:3000";
const admin = (id = org) => `/admin/automotive/${id}`;
const publicPath = "/public/automotive/vehicles";
const vehicle = (entry, action = "") => admin() + "/vehicles/" + entry.id + action;

async function request(path, expected, options = {}) {
  const { session, method = "GET", body, originHeader = origin, csrf = true, cookie } = options;
  const headers = { "x-auth-bridge": bridge };
  if (session?.cookie) headers.Cookie = session.cookie;
  if (cookie) headers.Cookie = cookie;
  if (method !== "GET") {
    headers.Origin = originHeader;
    headers["Content-Type"] = "application/json";
    if (csrf && session) headers["x-csrf-token"] = session.csrf;
  }
  const response = await fetch(base + path, {
    method, headers, body: method === "GET" ? undefined : JSON.stringify(body ?? {}),
  });
  assert.equal(response.status, expected, `${method} ${path.replace(/\?.*/, "")} ${response.status !== expected ? await response.clone().text() : ""}`);
  return { response, data: response.status === 204 ? null : await response.json() };
}

async function login(id, organization = org) {
  const { response, data } = await request("/auth/challenge", 200);
  const cookie = response.headers.getSetCookie()[0].split(";")[0];
  const logged = await request("/auth/login", 200, {
    method: "POST", cookie, session: { csrf: data.csrf }, body: { email: email(id), password },
  });
  const session = { cookie: logged.response.headers.getSetCookie()[0].split(";")[0] };
  const identity = await request("/auth/me", 200, { session });
  session.csrf = identity.data.csrf;
  await request("/auth/organization/select", id === platformAdmin ? 403 : 204, {
    method: "POST", session, body: { organizationId: organization },
  });
  return session;
}
const sharp = createRequire(new URL("../../../apps/api/package.json", import.meta.url))("sharp");
const fixture = await sharp({ create: { width: 640, height: 480, channels: 3, background: "#718051" } }).png().toBuffer();
const mediaRoot = await mkdtemp(join(process.env.INVENTORY_MEDIA_TEST_PARENT ?? tmpdir(), "inventory-media-test-"));

async function upload(entry, session, expected = 201, { bytes = fixture, name = "fixture.png", mime = "image/png", originHeader = origin, csrf = true } = {}) {
  const form = new FormData();
  form.append("photo", new Blob([bytes], { type: mime }), name);
  const headers = { "x-auth-bridge": bridge, Origin: originHeader };
  if (session) {
    headers.Cookie = session.cookie;
    if (csrf) headers["x-csrf-token"] = session.csrf;
  }
  const response = await fetch(base + vehicle(entry, "/photos") + `?revision=${entry.revision}`, { method: "POST", headers, body: form });
  const data = await response.json();
  if (expected === "concurrent") return { status: response.status, data };
  assert.equal(response.status, expected, data.erro ?? "Envio de foto");
  return data;
}

async function uploadBranding(slot, session, { revision = 0, id, alt = "Imagem sintética de teste", authorized = "true", expected = 201 } = {}) {
  const query = new URLSearchParams({ revision: String(revision), alt, authorized });
  if (id) query.set("id", id);
  const form = new FormData();
  form.append("photo", new Blob([fixture], { type: "image/png" }), `${slot}.png`);
  const response = await fetch(base + admin() + `/settings/branding/${slot}?${query}`, { method: "POST", body: form,
    headers: { "x-auth-bridge": bridge, Origin: origin, Cookie: session.cookie, "x-csrf-token": session.csrf } });
  const data = await response.json();
  assert.equal(response.status, expected, data.erro ?? `Imagem ${slot}`);
  return { response, data };
}

const isSqlState = (code) => (error) => error?.code === code;
let api;
let storefront;
let sitemapSite;
const publicSite = "http://127.0.0.1:4321";
async function site(path, expected = 200) {
  const response = await fetch(publicSite + path);
  assert.equal(response.status, expected, path);
  return response;
}
const storefrontEnabled = process.env.INVENTORY_STOREFRONT === "1";

try {
  await useDatabase(core, "MIGRATOR", async (db) => {
    await db.query(`INSERT INTO platform.organizations (id,name,kind) VALUES
      ($1,'Estoque A de teste','automotive'),($2,'Estoque B de teste','automotive'),($3,'Escola de teste','martial_arts')`, [org, secondOrg, school]);
    for (const id of [user, reader, platformAdmin]) {
      await db.query("INSERT INTO platform.users (id,name,email,password_hash) VALUES ($1,'Conta de teste',$2,$3)", [id,email(id),hashed]);
    }
    await db.query("INSERT INTO platform.platform_administrators (user_id) VALUES ($1)", [platformAdmin]);
    await db.query("INSERT INTO platform.roles (key) VALUES ($1),($2)", [role, readerRole]);
    await db.query("INSERT INTO platform.role_permissions SELECT $1,key FROM platform.permissions WHERE key LIKE 'automotive.%'", [role]);
    await db.query("INSERT INTO platform.role_permissions SELECT $1,key FROM platform.permissions WHERE key IN ('automotive.admin.access','automotive.vehicles.read','automotive.catalog.read')", [readerRole]);
    await db.query(`INSERT INTO platform.memberships (user_id,organization_id,role_key)
      VALUES ($1,$2,$3),($1,$4,$3),($1,$5,$3),($6,$2,$7)`, [user,org,role,secondOrg,school,reader,readerRole]);
  });
  api = spawn(process.execPath, ["apps/api/dist/main.js"], {
    cwd: new URL("../../..", import.meta.url),
    env: { ...process.env, NODE_ENV: "test", MEDIA_STORAGE_ROOT: mediaRoot, ADMIN_AUTH_ORIGIN: origin, ADMIN_AUTH_BRIDGE_KEY: bridge,
      AUTH_ORIGIN: "http://automotive.localhost:4321", AUTH_BRIDGE_KEY: publicBridge,
      AUTH_SECRET: randomBytes(32).toString("base64url") },
    stdio: "inherit",
  });
  for (let retries = 0; ; retries++) {
    if ((await fetch(base + "/health/ready").catch(() => null))?.ok) break;
    if (retries === 100 || api.exitCode !== null) throw Error("API de estoque indisponível.");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  await request("/health", 200);
  const { data: spec } = await request("/openapi.json", 200);
  assert.ok(spec.paths[publicPath].get.responses["200"].content["application/json"].schema.properties.items);
  assert.equal(spec.paths["/admin/automotive/{organizationId}/vehicles/{id}/publish"].post["x-permission"], "automotive.vehicles.publish");
  assert.deepEqual(spec.paths["/admin/automotive/{organizationId}/vehicles/{id}/social-links"].post["x-permissions"], [
    "automotive.social_links.manage", "automotive.vehicles.update",
  ]);
  assert.deepEqual(spec.paths["/admin/automotive/{organizationId}/vehicles/{id}/social-links/{linkId}"].delete["x-permissions"], [
    "automotive.social_links.manage", "automotive.vehicles.update",
  ]);
  assert.equal(spec.paths["/public/automotive/vehicles/{slug}"].get.responses["200"].content["application/json"].schema.properties.socialLinks.maxItems, 20);
  assert.ok(spec.paths["/admin/automotive/{organizationId}/vehicles/{id}/photos"].post.requestBody.content["multipart/form-data"]);
  assert.ok(spec.paths["/public/automotive/vehicles/{id}/photos/{photo}/{variant}"].get.responses["200"].content["image/webp"]);
  await request(admin() + "/vehicles", 401);
  await request(publicPath, 400);
  await request(publicPath + "?organization=" + school, 404);
  const session = await login(user);
  const limited = await login(reader);
  const caps = await request("/auth/me", 200, { session: limited });
  assert.deepEqual(caps.data.organization.permissions, ["automotive.admin.access", "automotive.catalog.read", "automotive.vehicles.read"]);
  const unrelated = await login(platformAdmin);
  const write = (path, expected, body, method = "POST", identity = session) =>
    request(path, expected, { method, body, session: identity }).then(({ data }) => data);
  const get = (path, expected = 200, identity = session) =>
    request(path, expected, { session: identity }).then(({ data }) => data);
  const submitPublicLead = async (body, expected = 201, key = publicBridge, externalOrigin = "http://automotive.localhost:4321") => {
    const headers = { "Content-Type": "application/json" };
    if (key) headers["x-auth-bridge"] = key;
    if (externalOrigin) headers.Origin = externalOrigin;
    const response = await fetch(base + "/public/automotive/leads", { method: "POST", headers, body: JSON.stringify(body) });
    const data = await response.json();
    assert.equal(response.status, expected, data.erro ?? "Submissão pública");
    return data;
  };
  const published = (suffix = "", organization = org, extra = "") =>
    get(publicPath + suffix + "?organization=" + organization + extra);
  const catalog = (resource) => admin() + "/catalog/" + resource;
  const create = (data, expected = 201) => write(admin() + "/vehicles", expected, data);
  const transition = (entry, target, body = {}, expected = 200, identity = session) =>
    write(vehicle(entry, "/" + target), expected, { revision: entry.revision, ...body }, "POST", identity);

  await get(admin() + "/vehicles", 403, unrelated);
  await get(admin(secondOrg) + "/vehicles", 403);
  await get(admin() + "/settings", 403, limited);
  await get(admin() + "/leads", 403, limited);
  await write(admin() + "/leads/" + randomUUID(), 403, { revision: 1, status: "new", internalObservations: null }, "PUT", limited);
  await get(admin() + "/vehicles?pageSize=101", 400);
  await get(admin() + "/vehicles?sort=random", 400);
  await write(admin() + "/catalog/brands", 403, { name: "Bloqueado" }, "POST", limited);
  assert.deepEqual((await get(catalog("categories"))).map(({ key }) => key).sort(), ["car","motorcycle","other"]);
  assert.equal((await write(catalog("starter"), 200)).modelsCreated, 2);
  assert.equal((await write(catalog("starter"), 200)).modelsCreated, 0);
  const brand = await write(catalog("brands"), 201, { name: "Márca de teste" });
  await write(catalog("brands"), 409, { name: "  Marca   de teste  " });
  const spare = await write(catalog("brands"), 201, { name: "Segunda marca de teste" });
  const renamed = await write(catalog("brands/" + spare.id), 200, { name: "Marca atualizada de teste" }, "PUT");
  assert.equal(renamed.id, spare.id);
  assert.equal((await get(catalog("brands?search=atualizada"))).items[0].name, renamed.name);
  const car = await write(catalog("models"), 201, { name: "Modelo de teste", brandId: brand.id, categories: ["car","other"] });
  const brandModels = await get(catalog("models?brandId=" + brand.id));
  assert.deepEqual(brandModels.items.map(({ id }) => id), [car.id]);
  const moto = await write(catalog("models"), 201, { name: "Moto de teste", brandId: brand.id, categories: ["motorcycle"] });
  await write(catalog("models"), 400, { name: "Inválido", brandId: brand.id, categories: ["invalid"] });
  const feature = await write(catalog("features"), 201, { name: "ABS de teste", category: "car" });

  const incomplete = await create({ stockCode: "FIXTURE-INCOMPLETE" });
  assert.equal(incomplete.publication, "draft");
  await create({ stockCode: "fixture-incomplete" }, 409);
  await create({ mileage: -1 }, 400);
  await create({ price: -1 }, 400);
  await create({ manufactureYear: 2020, modelYear: 2025 }, 400);
  await create({ coverId: randomUUID() }, 400);
  const precise = await create({ price: Number.MAX_SAFE_INTEGER });
  assert.equal((await get(vehicle(precise))).price, Number.MAX_SAFE_INTEGER);
  await create({ category: "car", brandId: spare.id, modelId: car.id }, 400);
  await create({ category: "motorcycle", brandId: brand.id, modelId: car.id }, 400);
  await request(admin() + "/vehicles", 403, { method: "POST", session, csrf: false });
  await request(admin() + "/vehicles", 403, { method: "POST", session, originHeader: "http://automotive.localhost:4321" });

  const fields = { category: "car", brandId: brand.id, modelId: car.id, manufactureYear: 2025,
    modelYear: 2027, mileage: 0, price: 123456789, color: "Cor de teste", fuel: "gasoline",
    transmission: "manual", description: "Registro isolado de teste.", bodyType: "sedan" };
  for (const [slug, overrides] of [
    ["missing-price", { price: null }], ["zero-price", { price: 0 }], ["missing-body", { bodyType: null }],
    ["moto-missing-cc", { category: "motorcycle", modelId: moto.id, bodyType: null }],
  ]) {
    const entry = await create({ ...fields, ...overrides, slug });
    await transition(entry, "publish", {}, 400);
  }
  if (storefrontEnabled) {
    storefront = spawn(process.execPath, ["dist/server/entry.mjs"], {
      cwd: new URL("../../../apps/automotive-web", import.meta.url),
      env: { ...process.env, NODE_ENV: "test", HOST: "127.0.0.1", PORT: "4321", APP_ORIGIN: publicSite,
        AUTH_ORIGIN: "http://automotive.localhost:4321", AUTH_BRIDGE_KEY: publicBridge, AUTH_INTERNAL_URL: base,
        AUTOMOTIVE_PUBLIC_API_ORIGIN: base, AUTOMOTIVE_PUBLIC_ORGANIZATION_ID: org,
        AUTOMOTIVE_PUBLIC_ORIGIN: "https://automotive.example.test", AUTOMOTIVE_PUBLIC_INDEXING: "false" },
      stdio: "inherit",
    });
    for (let attempt = 0; ; attempt++) {
      if ((await fetch(publicSite).catch(() => null))?.ok) break;
      if (attempt === 100 || storefront.exitCode !== null) throw Error("Site público de teste indisponível.");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.match(await (await site("/veiculos/")).text(), /Nenhum veículo publicado/);
    assert.match(await (await site("/")).text(), /<title>Guara Motors/);
    await site("/sitemap.xml", 404);
  }
  const settingsPath = admin() + "/settings";
  assert.equal(await get(settingsPath), null);
  const settingsBase = { commercialName: "Concessionária de teste", whatsappNumber: "+55 (11) 99999-0000",
    branding: { headline: "Atendimento de teste", supportingText: "Texto de apoio", institutionalDescription: "Descrição sintética." },
    telephone: "+55 11 3333-4444", email: "CONTATO@EXAMPLE.TEST", address: "Endereço sintético de teste",
    businessHours: "Segunda a sexta, horário de teste", instagramProfile: "https://instagram.com/teste.oficial",
    whatsappTemplate: "Referência {vehicle}; situação: {status}; link {url}", interestEnabled: false };
  await write(settingsPath, 400, { ...settingsBase, whatsappNumber: "11999900", revision: 0 }, "PUT");
  await write(settingsPath, 400, { ...settingsBase, whatsappTemplate: "Use {unsupported}", revision: 0 }, "PUT");
  let settings = await write(settingsPath, 200, { ...settingsBase, revision: 0 }, "PUT");
  assert.equal(settings.interestEnabled, false);
  assert.equal(settings.whatsappNumber, "+5511999990000");
  assert.equal(settings.email, "contato@example.test");
  assert.equal(settings.revision, 1);
  const publicSettings = await get("/public/automotive/settings?organization=" + org);
  assert.equal(publicSettings.settings.commercialName, settings.commercialName);
  assert.equal(publicSettings.settings.revision, undefined);
  assert.equal(publicSettings.settings.updatedBy, undefined);
  assert.equal(publicSettings.settings.whatsappTemplate, settingsBase.whatsappTemplate);
  assert.equal(publicSettings.settings.branding.headline, "Atendimento de teste");
  assert.deepEqual(publicSettings.images, []);
  assert.equal((await get("/public/automotive/settings?organization=" + secondOrg)).settings, null);
  assert.deepEqual(await get(admin() + "/settings/branding"), []);
  await request(admin() + "/settings/branding", 403, { session: limited });
  const unauthorizedImage = await uploadBranding("hero", session, { authorized: "false", expected: 400 });
  assert.ok(unauthorizedImage.data.erro);
  const { data: firstBranding } = await uploadBranding("hero", session, { alt: "Hero sintético do teste" });
  assert.equal(firstBranding.length, 1);
  assert.equal(firstBranding[0].slot, "hero");
  assert.equal(firstBranding[0].revision, 1);
  const publicBranding = await get("/public/automotive/settings?organization=" + org);
  assert.equal(publicBranding.images[0].alt, "Hero sintético do teste");
  const publicBrandingImage = await fetch(base + `/public/automotive/branding/${firstBranding[0].id}/medium?organization=${org}`);
  assert.equal(publicBrandingImage.status, 200);
  assert.equal(publicBrandingImage.headers.get("content-type"), "image/webp");
  await publicBrandingImage.arrayBuffer();
  assert.equal((await fetch(base + `/public/automotive/branding/${firstBranding[0].id}/medium?organization=${secondOrg}`)).status, 404);
  const previewPath = admin() + `/settings/branding/hero/medium?id=${firstBranding[0].id}`;
  const privatePreview = await fetch(base + previewPath, { headers: { "x-auth-bridge": bridge, Cookie: session.cookie } });
  assert.equal(privatePreview.status, 200);
  assert.equal(privatePreview.headers.get("content-type"), "image/webp");
  await privatePreview.arrayBuffer();
  const deniedPreview = await fetch(base + previewPath, { headers: { "x-auth-bridge": bridge, Cookie: limited.cookie } });
  assert.equal(deniedPreview.status, 403, await deniedPreview.text());
  const staleBranding = await uploadBranding("hero", session, { id: firstBranding[0].id, revision: 0, expected: 409 });
  assert.match(staleBranding.data.erro, /alterada|atualize/i);
  await request(admin() + `/settings/branding/hero?id=${firstBranding[0].id}&revision=99`, 409,
    { method: "DELETE", session });
  await request(admin() + `/settings/branding/hero?id=${firstBranding[0].id}&revision=1`, 200,
    { method: "DELETE", session });
  assert.deepEqual(await get(admin() + "/settings/branding"), []);
  if (storefrontEnabled) {
    assert.match(await (await site("/")).text(), /Concessionária de teste/);
    assert.match(await (await site("/")).text(), /wa\.me\/5511999990000/);
  }
  const publicPayload = { organizationId: org, submissionKey: randomUUID(), vehicleSlug: null, name: "Contato de teste",
    phone: "(11) 98888-0000", email: "LEAD@EXAMPLE.TEST", message: "Mensagem descartável", privacyAccepted: true };
  await submitPublicLead(publicPayload, 403, null);
  await submitPublicLead(publicPayload, 403, publicBridge, "http://invalid.example.test");
  await submitPublicLead({ ...publicPayload, privacyAccepted: false }, 400);
  await submitPublicLead({ ...publicPayload, phone: "988880000" }, 400);
  await submitPublicLead({ ...publicPayload, honeypot: "robot" }, 201);
  assert.equal((await get(admin() + "/leads")).total, 0);
  await submitPublicLead(publicPayload, 409);
  settings = await write(settingsPath, 200, { ...settingsBase, whatsappNumber: "+5511999990000", telephone: "+551133334444",
    email: "contato@example.test", address: "Endereço sintético de teste", businessHours: settingsBase.businessHours,
    instagramProfile: settingsBase.instagramProfile, whatsappTemplate: settingsBase.whatsappTemplate, interestEnabled: true, revision: settings.revision }, "PUT");
  await submitPublicLead({ ...publicPayload, submissionKey: randomUUID(), vehicleSlug: "draft-only" }, 404);
  const firstSubmissionKey = randomUUID();
  const firstLeadResult = await submitPublicLead({ ...publicPayload, submissionKey: firstSubmissionKey });
  assert.deepEqual(firstLeadResult, { accepted: true });
  await submitPublicLead({ ...publicPayload, submissionKey: firstSubmissionKey }, 409);
  const firstLeadPage = await get(admin() + "/leads?search=Contato%20de%20teste&status=new");
  assert.equal(firstLeadPage.total, 1);
  const firstLead = firstLeadPage.items[0];
  assert.equal(firstLead.phone, "+5511988880000");
  assert.equal(firstLead.email, "lead@example.test");
  assert.equal(firstLead.message, "Mensagem descartável");
  const leadPath = admin() + "/leads/" + firstLead.id;
  await get(leadPath, 403, limited);
  const archivedLead = await write(leadPath, 200, { revision: firstLead.revision, status: "archived", internalObservations: "Registro de retenção" }, "PUT");
  await write(leadPath, 409, { revision: firstLead.revision, status: "new", internalObservations: null }, "PUT");
  assert.equal((await get(leadPath)).status, "archived");
  assert.equal((await get(leadPath)).events.length, 2);
  assert.equal((await get(admin() + "/leads?status=archived")).total, 1);
  await write(leadPath, 200, { revision: archivedLead.revision, status: "new", internalObservations: null }, "PUT");
  const limitedPhone = "+5511888877777";
  for (let attempt = 0; attempt < 5; attempt++) await submitPublicLead({ ...publicPayload, submissionKey: randomUUID(), phone: limitedPhone, email: null, message: null });
  await submitPublicLead({ ...publicPayload, submissionKey: randomUUID(), phone: limitedPhone, email: null, message: null }, 429);
  if (storefrontEnabled) {
    const contactHtml = await (await site("/contato/")).text();
    assert.match(contactHtml, /data-interest-form/);
    assert.match(contactHtml, /aviso de privacidade/);
  }
  let available = await create({ ...fields, slug: "available-test", licensePlate: "TEST123", featureIds: [feature.id] });
  await create({ slug: available.slug }, 409);
  assert.equal(available.price, fields.price);
  assert.deepEqual(available.featureIds, [feature.id]);
  const originalSlug = available.slug;
  available = await write(vehicle(available), 200, { revision: available.revision, version: "Versão de teste" }, "PATCH");
  assert.equal(available.slug, originalSlug);
  assert.equal(available.version, "Versão de teste");
  await transition(available, "publish", {}, 403, limited);
  await transition(available, "status", { status: "reserved" }, 403, limited);
  await transition(available, "publish", {}, 409);
  await request(publicPath + "/available-test?organization=" + org, 404);
  await useDatabase(inventory, "RUNTIME", async (db) => {
    await assert.rejects(db.query(`UPDATE platform.vehicles SET publication_status='published',published_at=now()
      WHERE organization_id=$1 AND id=$2`, [org,available.id]), isSqlState("23514"));
  });
  await upload(available, undefined, 401);
  await upload(available, limited, 403);
  await upload(available, session, 403, { csrf: false });
  await upload(available, session, 403, { originHeader: "http://invalid.example.test" });
  await upload(available, session, 400, { bytes: Buffer.from("imagem inválida") });
  await upload(available, session, 413, { bytes: Buffer.alloc(12 * 1024 * 1024 + 1) });
  await upload(available, session, 400, {
    bytes: await sharp(fixture).gif().toBuffer(), name: "spoofed.jpeg", mime: "image/jpeg",
  });
  const frames = Buffer.concat([Buffer.alloc(4 * 4 * 3, 32), Buffer.alloc(4 * 4 * 3, 192)]);
  const animation = await sharp(frames, { raw: { width: 4, height: 8, channels: 3, pageHeight: 4 } })
    .webp({ delay: [100, 100] }).toBuffer();
  assert.equal((await sharp(animation, { animated: true }).metadata()).pages, 2);
  await upload(available, session, 400, { bytes: animation, name: "animated.webp", mime: "image/webp" });
  const beforeDiskFailure = await readdir(mediaRoot);
  assert.notEqual(process.getuid(), 0, "O ensaio de arquivos deve rodar sem root.");
  await chmod(mediaRoot, 0o500);
  try {
    await upload(available, session, 503);
    const afterFailure = await get(vehicle(available, "/photos"));
    assert.deepEqual(afterFailure, { revision: available.revision, items: [] });
    assert.deepEqual(await readdir(mediaRoot), beforeDiskFailure);
  } finally {
    await chmod(mediaRoot, 0o700);
  }
  const fault = "fixture_media_" + randomUUID().replaceAll("-", "");
  assert.match(available.id, /^[a-f0-9-]{36}$/);
  await useDatabase(inventory, "MIGRATOR", (db) => db.query(`
    CREATE FUNCTION platform.${fault}() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'Falha de gravação simulada em teste'; END $$;
    CREATE TRIGGER ${fault} BEFORE INSERT ON platform.vehicle_photo_variants
    FOR EACH ROW WHEN (NEW.vehicle_id = '${available.id}'::uuid)
    EXECUTE FUNCTION platform.${fault}()
  `));
  try {
    await upload(available, session, 503);
    assert.deepEqual(await get(vehicle(available, "/photos")), { revision: available.revision, items: [] });
    assert.deepEqual(await readdir(mediaRoot), beforeDiskFailure);
  } finally {
    await useDatabase(inventory, "MIGRATOR", (db) => db.query(`
      DROP TRIGGER ${fault} ON platform.vehicle_photo_variants;
      DROP FUNCTION platform.${fault}()
    `));
  }
  const firstGallery = await upload(available, session);
  const firstPhoto = firstGallery.items[0];
  assert.equal(firstPhoto.cover, true);
  await upload(available, session, 409);
  available = await get(vehicle(available));
  const secondGallery = await upload(available, session, 201, {
    bytes: await sharp(fixture).jpeg().toBuffer(), name: "fixture.txt", mime: "application/octet-stream",
  });
  const secondPhoto = secondGallery.items[1];
  available = await get(vehicle(available));
  const galleryPath = vehicle(available, "/photos");
  const ordered = [firstPhoto.id, secondPhoto.id];
  const reversed = ordered.toReversed();
  const galleryPatch = (ids) => fetch(base + galleryPath, {
    method: "PATCH",
    headers: {
      "x-auth-bridge": bridge, "x-csrf-token": session.csrf, Origin: origin,
      Cookie: session.cookie, "Content-Type": "application/json",
    },
    body: JSON.stringify({ operation: "reorder", revision: available.revision, ids }),
  });
  const orderResults = await Promise.all([galleryPatch(ordered), galleryPatch(reversed)]);
  assert.deepEqual(orderResults.map(({ status }) => status).sort(), [200, 409]);
  const persisted = await get(galleryPath);
  assert.equal(persisted.revision, available.revision + 1);
  assert.deepEqual(persisted.items.map(({ id }) => id), orderResults[0].ok ? ordered : reversed);
  assert.deepEqual(persisted.items.map(({ order }) => order), [0, 1]);
  available = await get(vehicle(available));
  await write(galleryPath, 409, { operation: "reorder", revision: available.revision, ids: [firstPhoto.id, firstPhoto.id] }, "PATCH");
  await write(galleryPath, 404, { operation: "cover", revision: available.revision, photo: randomUUID() }, "PATCH");
  const quotaVehicle = await create({ slug: "limite-fotos-teste" });
  let quotaRevision = quotaVehicle.revision;
  for (let count = 1; count <= 19; count++) {
    const gallery = await upload({ ...quotaVehicle, revision: quotaRevision }, session);
    assert.equal(gallery.items.length, count);
    quotaRevision = gallery.revision;
  }
  const beforeQuota = await readdir(mediaRoot);
  const atQuota = { ...quotaVehicle, revision: quotaRevision };
  const concurrentUploads = await Promise.all([
    upload(atQuota, session, "concurrent"),
    upload(atQuota, session, "concurrent"),
  ]);
  assert.deepEqual(concurrentUploads.map(({ status }) => status).sort(), [201, 409]);
  const full = await get(vehicle(quotaVehicle, "/photos"));
  assert.equal(full.items.length, 20);
  assert.equal(full.revision, quotaRevision + 1);
  const overQuota = await upload({ ...quotaVehicle, revision: full.revision }, session, 409);
  assert.match(overQuota.erro, /Limite de 20 fotos/);
  const addedFiles = (await readdir(mediaRoot)).filter((name) => !beforeQuota.includes(name));
  assert.equal(addedFiles.length, 3, "Somente as variantes do upload confirmado devem permanecer.");
  const privatePhoto = vehicle(available, `/photos/${firstPhoto.id}/thumb`);
  assert.equal((await fetch(base + privatePhoto, { headers: { "x-auth-bridge": bridge } })).status, 401);
  const privateImage = await fetch(base + privatePhoto, { headers: { "x-auth-bridge": bridge, Cookie: session.cookie } });
  assert.equal(privateImage.status, 200);
  assert.equal(privateImage.headers.get("content-type"), "image/webp");
  await privateImage.arrayBuffer();
  const publicPhoto = `${publicPath}/${available.id}/photos/${firstPhoto.id}/main?organization=${org}`;
  assert.equal((await fetch(base + publicPhoto)).status, 404);
  const coverFile = join(mediaRoot, firstPhoto.id.replaceAll("-", "") + "-medium.webp");
  const orphan = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb-thumb.webp";
  const interrupted = ".stage-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  await rename(coverFile, coverFile + ".missing");
  try {
    await transition(available, "publish", {}, 409);
    await writeFile(join(mediaRoot, orphan), fixture, { flag: "wx" });
    await writeFile(join(mediaRoot, interrupted), fixture, { flag: "wx" });
    const report = spawn(process.execPath, ["apps/api/dist/modules/automotive/media/reconcile.js"], {
      cwd: new URL("../../..", import.meta.url),
      env: { ...process.env, NODE_ENV: "test", MEDIA_STORAGE_ROOT: mediaRoot },
      stdio: ["ignore", "pipe", "inherit"],
    });
    const output = [];
    report.stdout.on("data", (chunk) => output.push(chunk));
    const [code] = await once(report, "close");
    assert.equal(code, 0);
    const result = JSON.parse(Buffer.concat(output).toString());
    assert.ok(result.missing.includes(coverFile.split("/").at(-1)));
    assert.ok(result.incomplete.includes(firstPhoto.id));
    assert.ok(result.orphans.includes(orphan));
    assert.ok(result.staged.includes(interrupted));
  } finally {
    await rename(coverFile + ".missing", coverFile);
  }
  available = await transition(available, "publish");
  const vehicleLead = await submitPublicLead({ ...publicPayload, submissionKey: randomUUID(), vehicleSlug: available.slug });
  assert.deepEqual(vehicleLead, { accepted: true });
  const linkedLead = (await get(admin() + "/leads?vehicleId=" + available.id)).items[0];
  assert.equal(linkedLead.vehicleId, available.id);
  assert.equal(linkedLead.vehicleSnapshot.slug, available.slug);
  assert.equal(linkedLead.vehicleSnapshot.status, "available");
  assert.equal((await fetch(base + "/public/automotive/leads")).status, 404);
  await write(admin(secondOrg) + "/leads/" + linkedLead.id, 403, { revision: 1, status: "new", internalObservations: null }, "PUT");
  const publicVehicle = await published("/available-test");
  const sitePhoto = `/media/veiculos/${available.id}/${firstPhoto.id}/main`;
  if (storefrontEnabled) {
    const detailHtml = await (await site("/veiculos/available-test/")).text();
    assert.match(detailHtml, /Versão de teste/);
    assert.match(detailHtml, /noindex, nofollow/);
    assert.ok(detailHtml.includes(`<title>${brand.name} Modelo de teste Versão de teste | Concessionária de teste</title>`));
    assert.match(detailHtml, /<link rel="canonical" href="https:\/\/automotive\.example\.test\/veiculos\/available-test\/"/);
    assert.match(detailHtml, /property="og:image" content="https:\/\/automotive\.example\.test\/media\/veiculos\//);
    assert.equal((await site(sitePhoto + "/")).headers.get("content-type"), "image/webp");
    assert.match(await (await site("/veiculos/?search=Vers%C3%A3o")).text(), /available-test/);
    assert.match(await (await site("/veiculos/?search=sem-resultado-fixture")).text(), /Nenhum veículo encontrado/);
    assert.match(await (await site(`/veiculos/?organization=${secondOrg}&category=car&status=available`)).text(), /available-test/);
    assert.doesNotMatch(await (await site("/veiculos/?category=motorcycle&status=available")).text(), /available-test/);
    assert.match(await (await site(`/veiculos/?brand=${encodeURIComponent(brand.name)}&model=Modelo&min=1234567,89`)).text(), /available-test/);
    assert.doesNotMatch(await (await site("/veiculos/?max=100")).text(), /available-test/);
    await site("/veiculos/?min=120&max=100", 400);
    await site("/veiculos/inexistente/", 404);
    assert.doesNotMatch(await (await site("/")).text(), /available-test/);
    available = await write(vehicle(available), 200, {
      revision: available.revision, featured: true, price: 123456790, description: "Descrição atualizada em teste.",
    }, "PATCH");
    assert.match(await (await site("/")).text(), /available-test/);
    const updated = await (await site("/veiculos/available-test/")).text();
    assert.match(updated, /1\.234\.567,90/);
    assert.match(updated, /Descrição atualizada em teste/);
    for (const path of ["/", "/veiculos/", "/veiculos/available-test/"]) {
      const html = await (await site(path)).text();
      const inlineBytes = (pattern) => [...html.matchAll(pattern)].reduce(
        (bytes, match) => bytes + Buffer.byteLength(match[1]), 0);
      console.info(`Build público ${path}: ${inlineBytes(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g)} bytes JS inline, ${inlineBytes(/<style[^>]*>([\s\S]*?)<\/style>/g)} bytes CSS inline.`);
    }
    for (const path of ["/veiculos/", "/veiculos/available-test/"]) {
      const samples = [];
      for (let attempt = 0; attempt < 7; attempt++) {
        const start = performance.now();
        await (await site(path)).arrayBuffer();
        samples.push(performance.now() - start);
      }
      samples.sort((a, b) => a - b);
      console.info(`HTTP local ${path}: mediana ${samples[3].toFixed(1)} ms, faixa ${samples[0].toFixed(1)}–${samples[6].toFixed(1)} ms (7 requisições sequenciais).`);
    }
  }
  assert.equal(publicVehicle.price, fields.price);
  assert.deepEqual(Object.keys(publicVehicle).sort(), ["visit","transparency","reduction","demonstration","slug","category","brand","model","version","manufactureYear","modelYear",
    "mileage","color","fuel","transmission","engine","bodyType","doors","displacementCc","price","description","status","featured","cover","images","features","socialLinks","videos"].sort());
  assert.deepEqual(publicVehicle.videos, []);
  assert.equal(publicVehicle.cover.id, firstPhoto.id);
  assert.equal(publicVehicle.images.length, 2);
  const publicImage = await fetch(base + publicPhoto);
  assert.equal(publicImage.status, 200);
  assert.equal(publicImage.headers.get("cache-control"), "no-store");
  await publicImage.arrayBuffer();
  available = await get(vehicle(available));
  const socialPath = vehicle(available, "/social-links");
  let social = await get(socialPath);
  assert.deepEqual(social.items, []);
  await get(socialPath, 200, limited);
  await get(admin(secondOrg) + "/vehicles/" + available.id + "/social-links", 403);
  await write(socialPath, 403, { revision: available.revision, url: "https://instagram.com/p/Denied/" }, "POST", limited);
  await request(socialPath, 403, { method: "POST", session, csrf: false,
    body: { revision: available.revision, url: "https://instagram.com/p/No-Csrf/" } });
  let socialMutation = await write(socialPath, 201, { revision: available.revision,
    url: "https://instagram.com/p/Post-01?utm_source=test#caption", title: "Publicação de teste" });
  assert.equal(socialMutation.items[0].url, "https://www.instagram.com/p/Post-01/");
  await write(socialPath, 409, { revision: socialMutation.revision, url: "https://www.instagram.com/p/Post-01/" });
  socialMutation = await write(socialPath, 201, { revision: socialMutation.revision,
    url: "https://www.instagram.com/reel/Reel-02/", title: null });
  const firstSocialId = socialMutation.items[0].id;
  const secondSocialId = socialMutation.items[1].id;
  socialMutation = await write(socialPath + "/reorder", 200,
    { revision: socialMutation.revision, ids: [secondSocialId, firstSocialId] }, "PUT");
  assert.equal(socialMutation.items[0].contentType, "reel");
  assert.equal((await get(socialPath)).items[0].id, secondSocialId);
  socialMutation = await write(socialPath + "/" + firstSocialId, 200,
    { revision: socialMutation.revision, title: "Título atualizado" }, "PATCH");
  const socialDetail = await published("/available-test");
  assert.deepEqual(socialDetail.socialLinks.map(({ type }) => type), ["instagram-reel", "instagram-post"]);
  assert.equal(socialDetail.socialLinks[1].title, "Título atualizado");
  socialMutation = await write(socialPath + "/" + secondSocialId, 200,
    { revision: socialMutation.revision }, "DELETE");
  assert.equal(socialMutation.items.length, 1);
  const socialHistory = await get(vehicle(available, "/history") + "?pageSize=20");
  assert.ok(socialHistory.items.some(({ event, current }) => event === "social_links_changed" && current.socialLinks?.length === 2));
  await write(socialPath, 400, { revision: socialMutation.revision, url: "https://instagram.com/accounts/login/" });
  available.revision = socialMutation.revision;
  await write(vehicle(available, "/photos"), 409, { operation: "remove", revision: available.revision, photo: firstPhoto.id }, "PATCH");
  const replaced = await write(vehicle(available, "/photos"), 200, {
    operation: "remove", revision: available.revision, photo: firstPhoto.id, replacement: secondPhoto.id,
  }, "PATCH");
  assert.equal(replaced.items[0].id, secondPhoto.id);
  assert.equal(replaced.items[0].cover, true);
  assert.equal((await fetch(base + publicPhoto)).status, 404);
  if (storefrontEnabled) await site(sitePhoto + "/", 404);
  available = await get(vehicle(available));
  assert.deepEqual(publicVehicle.features, [feature.name]);
  await write(vehicle(available), 409, { revision: available.revision, slug: "new-slug" }, "PATCH");

  let bike = await create({ ...fields, slug: "moto-test", category: "motorcycle", modelId: moto.id, bodyType: null, displacementCc: 160 });
  await upload(bike, session, 201, { bytes: await sharp(fixture).webp().toBuffer(), name: "fixture.webp", mime: "image/webp" });
  bike = await get(vehicle(bike));
  bike = await transition(bike, "publish");
  bike = await transition(bike, "status", { status: "reserved" });
  assert.equal((await published("/moto-test")).status, "reserved");
  bike = await transition(bike, "status", { status: "available" });
  bike = await transition(bike, "status", { status: "reserved" });
  bike = await transition(bike, "status", { status: "sold" });
  assert.ok(bike.soldAt);
  const history = await get(vehicle(bike, "/history") + "?pageSize=1");
  assert.ok(history.hasMore);
  assert.equal(history.items[0].current.status, "sold");
  assert.equal(Object.hasOwn(history.items[0], "actorId"), false);
  const soldBike = await published("/moto-test");
  assert.equal(soldBike.status, "sold");
  if (storefrontEnabled) {
    const html = await (await site("/veiculos/moto-test/")).text();
    assert.match(html, /Vendido/);
    assert.match(html, /Cilindrada/);
    assert.doesNotMatch(html, /<dt>Portas<\/dt>/);
    if (process.env.INVENTORY_CHROMIUM === "1") await verifyPublicCategory(publicSite, "moto-test", "Moto", true);
  }
  assert.equal((await fetch(base + soldBike.cover.src)).status, 200);
  await transition(bike, "status", { status: "available" }, 409);
  assert.deepEqual((await published("", org, "&pageSize=1")).items.map(({ slug }) => slug), [available.slug]);
  assert.equal((await published("", org, "&pageSize=1")).hasMore, true);
  assert.equal((await published("", org, "&page=2&pageSize=1")).items[0].slug, bike.slug);
  assert.deepEqual((await published("", org, "&category=motorcycle&status=sold&search=Moto&minPrice=100&sort=price-desc")).items.map(({ slug }) => slug), [bike.slug]);
  assert.deepEqual((await published("", secondOrg)).items, []);
  await request(publicPath + "/moto-test?organization=" + secondOrg, 404);
  await transition(bike, "correct-status", { status: "available", reason: "Correção negada em teste" }, 403, limited);
  const corrected = await transition(bike, "correct-status", { status: "available", reason: "Correção em teste" });
  assert.equal(corrected.soldAt, null);
  await transition(corrected, "archive");
  if (storefrontEnabled) await site("/veiculos/moto-test/", 404);
  assert.equal((await fetch(base + soldBike.cover.src)).status, 404);
  await request(publicPath + "/moto-test?organization=" + org, 404);

  let other = await create({ ...fields, slug: "other-test", category: "other", bodyType: null });
  await upload(other, session);
  other = await get(vehicle(other));
  other = await transition(other, "publish");
  other = await transition(other, "status", { status: "sold" });
  assert.equal((await published("/other-test")).status, "sold");
  if (storefrontEnabled && process.env.INVENTORY_CHROMIUM === "1") {
    await verifyPublicCategory(publicSite, "other-test", "Veículo", false);
  }
  other = await transition(other, "hide");
  await request(publicPath + "/other-test?organization=" + org, 404);
  if (storefrontEnabled) await site("/veiculos/other-test/", 404);
  other = await transition(other, "archive");
  assert.ok(other.archivedAt);
  await transition(other, "publish", {}, 409);
  await write(catalog("models/" + car.id), 409, { brandId: brand.id, name: car.name, categories: ["other"] }, "PUT");
  await write(catalog("features/" + feature.id), 409, { name: feature.name, category: "other" }, "PUT");
  await write(catalog("features/" + feature.id + "/deactivate"), 200);
  await create({ ...fields, slug: "unavailable-feature", featureIds: [feature.id] }, 400);
  if (storefrontEnabled) {
    const paginationFixtures = [];
    for (let index = 1; index <= 13; index++) {
      const slug = `pagina-fixture-${index}`;
      let item = await create({ ...fields, version: "Paginação fixture", slug, price: 8_000_000 + index });
      const gallery = await upload(item, session);
      item = await transition({ ...item, revision: gallery.revision }, "publish");
      paginationFixtures.push(item);
    }
    try {
      const search = "search=Pagina%C3%A7%C3%A3o+fixture&sort=price-asc";
      const firstPage = await (await site("/veiculos/?" + search)).text();
      const matches = (html) => [...html.matchAll(/class="vehicle-title-link" href="\/veiculos\/pagina-fixture-(\d+)\/"/g)].map((match) => Number(match[1]));
      assert.deepEqual(matches(firstPage), Array.from({ length: 12 }, (_, index) => index + 1));
      const next = /href="([^"]*page=2[^"]*)"[^>]*>Próxima página/.exec(firstPage)?.[1]?.replaceAll("&amp;", "&");
      assert.ok(next);
      assert.match(next, /sort=price-asc/);
      assert.deepEqual(matches(await (await site(next)).text()), [13]);
      assert.deepEqual(matches(await (await site("/veiculos/?" + search.replace("price-asc", "price-desc"))).text()),
        Array.from({ length: 12 }, (_, index) => 13 - index));
    } finally {
      for (const item of paginationFixtures) await transition(item, "hide");
    }
  }
  if(process.env.GM_TEST==="1"){
    const {commercial}=await import("./test-guara.mjs");
    await commercial({available,linkedLead,admin,vehicle,published,write,get,org,limited,user,base,publicBridge,publicPayload,submitPublicLead,publicSite,origin,bridge,email:email(user),password,fixture,transition,create,fields,upload,session,useDatabase,inventory});
  }
  await write(catalog("models/" + car.id + "/deactivate"), 200);
  await write(catalog("brands/" + brand.id + "/deactivate"), 200);
  assert.equal((await published("/available-test")).brand, brand.name);
  assert.deepEqual((await published("/available-test")).features, [feature.name]);
  await create({ ...fields, slug: "deactivated-test" }, 400);
  assert.equal((await get(admin() + "/vehicles?publication=hidden&archived=true&search=Modelo")).items[0].id, other.id);
  assert.equal((await get(admin() + "/vehicles?brandId=" + brand.id + "&modelId=" + car.id + "&minPrice=123456789")).items.length, 3);

  const competing = await create({});
  const changes = await Promise.all(["reserved","sold"].map((status) => fetch(base + vehicle(competing, "/status"), {
    method: "POST", headers: { "x-auth-bridge": bridge, Cookie: session.cookie, Origin: origin,
      "Content-Type": "application/json", "x-csrf-token": session.csrf },
    body: JSON.stringify({ revision: competing.revision, status }),
  })));
  assert.deepEqual(changes.map(({ status }) => status).sort(), [200,409]);
  await useDatabase(inventory, "MIGRATOR", async (db) => {
    const { rows } = await db.query(`SELECT event_type,actor_id,previous_state,new_state,reason
      FROM platform.vehicle_events WHERE organization_id=$1 AND vehicle_id=$2 ORDER BY (new_state->>'revision')::int`, [org, competing.id]);
    assert.deepEqual(rows.map(({ event_type }) => event_type), ["created","status_changed"]);
    assert.equal(rows[1].actor_id, user);
    assert.equal(rows[1].previous_state.status, "available");
    assert.equal(rows[1].new_state.revision, 2);
    const { rows: [audit] } = await db.query("SELECT reason FROM platform.vehicle_events WHERE organization_id=$1 AND event_type='status_corrected'", [org]);
    assert.equal(audit.reason, "Correção em teste");
  });

  await write("/auth/organization/select", 204, { organizationId: secondOrg });
  assert.deepEqual((await get(admin(secondOrg) + "/catalog/brands")).items, []);
  await get(admin(secondOrg) + "/vehicles/" + available.id, 404);
  const foreignGalleryPath = admin(secondOrg) + "/vehicles/" + available.id + "/photos";
  await get(foreignGalleryPath, 404);
  await write(foreignGalleryPath, 404, { revision: available.revision, operation: "cover", photo: secondPhoto.id }, "PATCH");
  await write(foreignGalleryPath, 404, { revision: available.revision, operation: "remove", photo: secondPhoto.id }, "PATCH");
  const publicWrongOrganization = `${publicPath}/${available.id}/photos/${secondPhoto.id}/main?organization=${secondOrg}`;
  assert.equal((await fetch(base + publicWrongOrganization)).status, 404);

  await get(admin(secondOrg) + "/vehicles/" + available.id + "/history", 404);
  await write(admin(secondOrg) + "/vehicles/" + available.id, 404, { revision: available.revision }, "PATCH");
  await get(admin() + "/vehicles", 403);
  await write("/auth/organization/select", 204, { organizationId: school });
  await get(admin(school) + "/vehicles", 403);
  if (process.env.INVENTORY_CHROMIUM === "1") {
    await write("/auth/organization/select", 204, { organizationId: org });
    await create({ stockCode: "PAGINATION-FIXTURE-1" });
    await create({ stockCode: "PAGINATION-FIXTURE-2" });
  }
  const revoke = () => useDatabase(core, "MIGRATOR", (db) => db.query(
    "UPDATE platform.memberships SET is_active=false WHERE user_id=$1 AND organization_id=$2", [reader, org]));
  if (process.env.INVENTORY_CHROMIUM === "1") {
    await inventoryBrowser({ origin, bridge, org, secondOrg, userEmail: email(user), readerEmail: email(reader), password,
      revoke: () => useDatabase(core, "MIGRATOR", (db) => db.query(
        "DELETE FROM platform.role_permissions WHERE role_key=$1 AND permission_key='automotive.vehicles.read'", [readerRole])),
      expire: (token) => useDatabase(core, "MIGRATOR", (db) => db.query(
        "UPDATE platform.sessions SET created_at=now()-interval '2 hours', expires_at=now()-interval '1 hour' WHERE token_hash=$1",
        [createHash("sha256").update(token).digest("hex")])) });
  } else await revoke();
  await write("/auth/organization/select", 204, { organizationId: secondOrg });
  const ownDraft = await write(admin(secondOrg) + "/vehicles", 201, { slug: "midia-isolamento-teste" });
  const ownGalleryPath = admin(secondOrg) + "/vehicles/" + ownDraft.id + "/photos";
  await write(ownGalleryPath, 404, { revision: ownDraft.revision, operation: "cover", photo: secondPhoto.id }, "PATCH");
  await write(ownGalleryPath, 404, { revision: ownDraft.revision, operation: "remove", photo: secondPhoto.id }, "PATCH");
  assert.deepEqual(await get(ownGalleryPath), { revision: ownDraft.revision, items: [] });
  await get(admin() + "/vehicles", 401, limited);
  await get(vehicle(available, "/photos"), 401, limited);
  if (storefrontEnabled) {
    sitemapSite = spawn(process.execPath, ["dist/server/entry.mjs"], {
      cwd: new URL("../../../apps/automotive-web", import.meta.url),
      env: { ...process.env, NODE_ENV: "test", HOST: "127.0.0.1", PORT: "4323",
        AUTOMOTIVE_PUBLIC_API_ORIGIN: base, AUTOMOTIVE_PUBLIC_ORGANIZATION_ID: org,
        AUTOMOTIVE_PUBLIC_ORIGIN: "https://automotive.example.test", AUTOMOTIVE_PUBLIC_INDEXING: "true" },
      stdio: "ignore",
    });
    const sitemapOrigin = "http://127.0.0.1:4323";
    for (let attempt = 0; ; attempt++) {
      if ((await fetch(sitemapOrigin + "/sitemap.xml").catch(() => null))?.ok) break;
      if (attempt === 100 || sitemapSite.exitCode !== null) throw Error("Sitemap de teste indisponível.");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const sitemap = await (await fetch(sitemapOrigin + "/sitemap.xml")).text();
    assert.match(sitemap, /https:\/\/automotive\.example\.test\//);
    assert.match(sitemap, /available-test/);
    assert.doesNotMatch(sitemap, /moto-test|other-test|ui-car/);
    const endedSitemap = once(sitemapSite, "exit");
    sitemapSite.kill("SIGTERM");
    await endedSitemap;

    const ended = once(api, "exit");
    api.kill("SIGTERM");
    await ended;
    const unavailable = await site("/veiculos/", 503);
    const unavailableHtml = await unavailable.text();
    assert.match(unavailableHtml, /catálogo está temporariamente indisponível/);
    assert.doesNotMatch(unavailableHtml, /Nenhum veículo publicado|localhost:3000/);
    assert.match(await (await site("/veiculos/available-test/", 503)).text(), /Detalhes temporariamente indisponíveis/);
  }
  console.info("Estoque HTTP e PostgreSQL: catálogo, rascunhos, publicação, auditoria, concorrência e isolamento verificados.");
} finally {
  if (sitemapSite && sitemapSite.exitCode === null && sitemapSite.signalCode === null) {
    const ended = once(sitemapSite, "exit");
    sitemapSite.kill("SIGTERM");
    await ended;
  }
  if (storefront && storefront.exitCode === null && storefront.signalCode === null) {
    const ended = once(storefront, "exit");
    storefront.kill("SIGTERM");
    await ended;
  }
  if (api && api.exitCode === null && api.signalCode === null) {
    const ended = once(api, "exit");
    api.kill("SIGTERM");
    await ended;
  }
}
