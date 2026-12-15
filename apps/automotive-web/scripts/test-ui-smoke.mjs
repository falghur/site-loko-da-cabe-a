import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createServer } from "node:net";
import { spawn } from "node:child_process";

const origin = await findOrigin();
const csrfSecret = randomBytes(32).toString("base64url");
let serverProcess;

async function findOrigin() {
  const probe = createServer();
  await new Promise((resolve, reject) => {
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", resolve);
  });
  const address = probe.address();
  if (!address || typeof address === "string") throw new Error("Porta local indisponível.");
  await new Promise((resolve) => probe.close(resolve));
  return `http://127.0.0.1:${address.port}`;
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

async function main() {
  serverProcess = spawn(process.execPath, ["./dist/server/entry.mjs"], {
    cwd: process.cwd(),
    env: {
      ...process.env, AUTOMOTIVE_PUBLIC_ORGANIZATION_ID: "", AUTOMOTIVE_PUBLIC_INDEXING: "false",
      NODE_ENV: "test",
      DATABASE_URL: "",
      APP_ORIGIN: origin,
      APP_SECRET: csrfSecret,
      HOST: "127.0.0.1",
      PORT: new URL(origin).port,
    },
    stdio: "ignore",
  });

  const deadline = Date.now() + 12_000;
  let homepage;
  while (Date.now() < deadline) {
    try {
      homepage = await fetch(origin);
      break;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  assert.ok(homepage, "Servidor Node não iniciou.");
  assert.equal(homepage.status, 200);
  const homepageHtml = await homepage.text();
  assert.match(homepageHtml, /Encontre o veículo que combina com você/);
  assert.match(homepageHtml, /class="market stitch"/);
  assert.match(homepageHtml, /href="\/sobre\/"/);
  assert.doesNotMatch(homepageHtml, /\/laboratorio\/|stitch-notice/);
  const about = await fetch(origin + "/sobre/");
  assert.equal(about.status, 200);
  assert.match(await about.text(), /class="about-intro"/);
  for (const path of ["/laboratorio/", "/laboratorio/carbono/", "/laboratorio/stitch/", "/laboratorio/stitch/sobre/", "/laboratorio/stitch/veiculos/"]) {
    assert.equal((await fetch(origin + path, { redirect: "manual" })).status, 404, path);
  }

  const catalog = await fetch(`${origin}/veiculos/`);
  assert.equal(catalog.status, 200);
  const catalogHtml = await catalog.text();
  assert.match(catalogHtml, /O estoque público ainda não foi configurado/);
  assert.doesNotMatch(catalogHtml, /sedan-urbano-demo-01/);
  assert.match(catalogHtml, /property="og:title"/);
  assert.match(catalogHtml, /noindex, nofollow/);

  const detail = await fetch(`${origin}/veiculos/sedan-urbano-demo-01/`);
  assert.equal(detail.status, 503);
  const detailHtml = await detail.text();
  assert.match(detailHtml, /O estoque público ainda não foi configurado/);
  assert.match(detailHtml, /noindex, nofollow/);
  assert.doesNotMatch(detailHtml, /Preço demonstrativo|schema.org\/Offer/);
  assert.equal((await fetch(`${origin}/veiculos/INVALIDO/`)).status, 404);

  const robots = await fetch(`${origin}/robots.txt`);
  assert.equal(robots.status, 200);
  const robotsText = await robots.text();
  assert.match(robotsText, /Disallow: \/admin/);
  assert.doesNotMatch(robotsText, /Sitemap:/);
  assert.equal((await fetch(`${origin}/sitemap.xml`)).status, 404);

  const login = await fetch(`${origin}/admin/login`, { redirect: "manual" });
  assert.equal(login.status, 200);
  assert.match(login.headers.get("cache-control") ?? "", /no-store/);
  const loginHtml = await login.text();
  assert.match(loginHtml, /noindex, nofollow/);
  assert.doesNotMatch(loginHtml, /class="market stitch"|stitch-notice/);
  assert.match(loginHtml, /Mostrar/);
  assert.match(loginHtml, /Retornar ao site/);
  const csrfCookie = login.headers.getSetCookie().find((cookie) => cookie.startsWith("prime_admin_login_csrf="));
  assert.ok(csrfCookie);
  assert.match(csrfCookie, /HttpOnly/);
  assert.match(csrfCookie, /SameSite=Strict/);

  const anonymousDashboard = await fetch(`${origin}/admin`, { redirect: "manual" });
  assert.equal(anonymousDashboard.status, 303);
  assert.equal(new URL(anonymousDashboard.headers.get("location"), origin).pathname, "/admin/login");

  const csrfDenied = await fetch(`${origin}/api/admin/login`, {
    method: "POST",
    redirect: "manual",
    headers: {
      Origin: origin,
      Cookie: csrfCookie.split(";", 1)[0],
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "email=valid%40example.test&password=wrong-password&csrf=invalid",
  });
  assert.equal(csrfDenied.status, 403);

  assert.equal(existsSync("./dist/client/index.html"), false);
  assert.equal(existsSync("./dist/client/veiculos/index.html"), false);

  console.info("Smoke HTTP: homepage, catálogo, login SSR, proteção de rota e CSRF inicial.");
}

try {
  await main();
} finally {
  await stopServer();
}
