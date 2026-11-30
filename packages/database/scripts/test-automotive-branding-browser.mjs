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
const organization = randomUUID();
const user = randomUUID();
const role = `branding-smoke-${randomUUID()}`;
const password = randomBytes(24).toString("base64url");
const adminOrigin = "http://admin.localhost:5173";
const publicOrigin = "http://automotive.localhost:4321";
const bridge = randomBytes(32).toString("base64url");
const adminBridge = randomBytes(32).toString("base64url");
const secret = randomBytes(32).toString("base64url");
const email = `${user}@example.test`;
const mediaRoot = await mkdtemp(join(tmpdir(), "branding-browser-media-test-"));
const screenshotDirectory = process.env.AUTOMOTIVE_BRANDING_SCREENSHOT_DIR;
if (screenshotDirectory) await mkdir(screenshotDirectory, { recursive: true });
let api;
let admin;
let storefront;

function start(file, cwd, env, stdio = "ignore") {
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
    await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Guara Branding Teste','automotive')", [organization]);
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,'Admin de teste',$2,$3)", [user, email, hash]);
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [role]);
    await db.query(`INSERT INTO platform.role_permissions(role_key,permission_key)
      SELECT $1,key FROM platform.permissions WHERE key IN ('automotive.admin.access','automotive.settings.manage')`, [role]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [user, organization, role]);
  });

  const apiCwd = new URL("../../../apps/api/", import.meta.url);
  const appCwd = new URL("../../../apps/automotive-web/", import.meta.url);
  const adminCwd = new URL("../../../apps/admin/", import.meta.url);
  api = start(new URL("dist/main.js", apiCwd), apiCwd, {
    HOST: "127.0.0.1", PORT: "3000", MEDIA_STORAGE_ROOT: mediaRoot,
    AUTH_ORIGIN: publicOrigin, AUTH_BRIDGE_KEY: bridge, AUTH_SECRET: secret,
    ADMIN_AUTH_ORIGIN: adminOrigin, ADMIN_AUTH_BRIDGE_KEY: adminBridge,
  });
  await ready("http://127.0.0.1:3000/health/ready", api);

  admin = spawn(process.execPath, ["node_modules/vite/bin/vite.js"], {
    cwd: fileURLToPath(adminCwd),
    env: { ...process.env, ADMIN_AUTH_ORIGIN: adminOrigin, ADMIN_AUTH_BRIDGE_KEY: adminBridge, ADMIN_AUTH_API_TARGET: "http://127.0.0.1:3000" },
    stdio: "ignore",
  });
  await ready("http://127.0.0.1:5173/health", admin);

  storefront = start(new URL("dist/server/entry.mjs", appCwd), appCwd, {
    HOST: "127.0.0.1", PORT: "4321", APP_ORIGIN: publicOrigin,
    AUTOMOTIVE_PUBLIC_API_ORIGIN: "http://127.0.0.1:3000",
    AUTOMOTIVE_PUBLIC_ORGANIZATION_ID: organization,
    AUTOMOTIVE_PUBLIC_INDEXING: "false",
  });
  await ready("http://127.0.0.1:4321/", storefront);

  const { chromium } = createRequire(process.env.PLAYWRIGHT_PACKAGE_PATH ?? "/opt/browser/package.json")("playwright-core");
  const sharp = createRequire(new URL("../../../apps/api/package.json", import.meta.url))("sharp");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (error) => pageErrors.push(error.name));
    await page.goto(adminOrigin + "/automotive/settings");
    await page.getByLabel("E-mail").fill(email);
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.getByRole("heading", { name: "Dados comerciais" }).waitFor();

    await page.getByLabel("Nome comercial").fill("Guara Motors de teste");
    await page.getByLabel("Título da página inicial").fill("Seu próximo caminho");
    await page.getByLabel("Texto de apoio").fill("Uma escolha com informação clara.");
    await page.getByLabel("Descrição institucional").fill("Apresentação temporária de teste.");
    await page.getByRole("button", { name: "Salvar configurações" }).click();
    await page.getByText("Dados comerciais salvos.").waitFor();

    const bytes = await sharp({ create: { width: 960, height: 540, channels: 3, background: "#41372f" } }).png().toBuffer();
    for (const [slot, title, alt] of [
      ["logo", "Logo", "Marca temporária de teste"],
      ["hero", "Imagem principal", "Imagem temporária da página inicial"],
      ["institutional", "Imagem institucional", "Imagem temporária institucional"],
    ]) {
      const group = page.getByRole("group", { name: title, exact: true });
      await group.getByLabel("Texto alternativo").fill(alt);
      await group.locator('input[type="file"]').setInputFiles({ name: `${slot}.png`, mimeType: "image/png", buffer: bytes });
      await group.getByLabel("Confirmo que esta imagem pode ser publicada neste site.").check();
      const result = page.waitForResponse((response) => response.request().method() === "POST" &&
        new URL(response.url()).pathname.endsWith(`/settings/branding/${slot}`));
      await group.getByRole("button", { name: "Publicar imagem" }).click();
      assert.equal((await result).status(), 201);
      await page.getByText("Imagem publicada. A versão otimizada já está disponível no site.").waitFor();
      const preview = group.locator(".branding-media-preview img");
      await preview.evaluate((image) => image.decode());
      assert.ok(await preview.evaluate((image) => image.naturalWidth > 0));
    }

    const home = await context.newPage();
    const response = await home.goto(publicOrigin + "/");
    assert.equal(response?.status(), 200);
    assert.match(await home.title(), /Guara Motors de teste/);
    assert.equal(await home.locator("h1").textContent(), "Seu próximo caminho");
    assert.equal(await home.locator(".hero-image").getAttribute("alt"), "Imagem temporária da página inicial");
    assert.equal(await home.locator(".about-section > img").getAttribute("alt"), "Imagem temporária institucional");
    for (const image of await home.locator(".brand-logo").all()) {
      await image.evaluate((node) => node.decode());
      assert.ok(await image.evaluate((node) => node.naturalWidth > 0));
    }
    assert.equal(await home.locator(".hero-image").evaluate((node) => node.naturalWidth > 0), true);
    assert.equal(await home.locator(".about-section > img").evaluate((node) => node.naturalWidth > 0), true);
    const icon = await home.locator('link[rel="icon"]').getAttribute("href");
    assert.match(icon ?? "", /^\/api\/public\/branding\/[0-9a-f-]+\/medium$/);
    assert.equal((await home.request.get(publicOrigin + icon)).status(), 200);

    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Admin ${width}px`);
      await page.screenshot({ path: join(screenshotDirectory ?? tmpdir(), `configuracoes-${width}.png`), fullPage: true });
      await home.setViewportSize({ width, height: 960 });
      assert.equal(await home.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Site ${width}px`);
      await home.screenshot({ path: join(screenshotDirectory ?? tmpdir(), `site-personalizado-${width}.png`), fullPage: true });
    }
    assert.deepEqual(pageErrors, []);
    console.info("Chromium branding: acesso do owner, configuração, três uploads, prévias e atualização pública sem rebuild verificados.");
  } finally {
    await browser.close();
  }
} finally {
  await stop(storefront);
  await stop(admin);
  await stop(api);
  await rm(mediaRoot, { recursive: true, force: true });
}
