import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

const origin = "http://localhost:4322";
const server = spawn("pnpm", ["--filter", "@platform/martial-arts-web", "dev"], {
  cwd: "/workspace", stdio: "inherit",
});
const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
let browser;
try {
  for (let attempt = 0; ; attempt++) {
    if ((await fetch(origin + "/portal/login/").catch(() => null))?.ok) break;
    assert.ok(attempt < 60, "Portal did not start");
    await delay(250);
  }
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const context = await browser.newContext();
  const page = await context.newPage();
  const shell = await page.goto(origin + "/portal/login/");
  assert.match(shell.headers()["cache-control"], /no-store/);
  const manifestLink = await page.locator('link[rel="manifest"]').getAttribute("href");
  const manifest = await (await context.request.get(origin + manifestLink)).json();
  assert.equal(manifest.scope, "/portal/");
  assert.equal(manifest.start_url, "/portal/");
  assert.equal(manifest.display, "standalone");
  assert.ok(manifest.icons.some(icon => icon.purpose === "maskable"));
  for (const icon of manifest.icons) {
    const response = await context.request.get(origin + icon.src);
    assert.equal(response.status(), 200);
    const png = await response.body();
    const size = Number(icon.sizes.split("x")[0]);
    assert.equal(png.readUInt32BE(16), size);
    assert.equal(png.readUInt32BE(20), size);
  }
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  assert.equal(scope, origin + "/portal/");
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    return (await Promise.all(keys.map(async key => (await (await caches.open(key)).keys())
      .map(request => new URL(request.url).pathname)))).flat().sort();
  });
  assert.deepEqual(cached, ["/portal/icon-192.png", "/portal/icon-512-maskable.png", "/portal/icon-512.png", "/portal/offline.html"]);
  await context.setOffline(true);
  await page.goto(origin + "/portal/financeiro/");
  await page.getByRole("heading", { name: "Portal sem conexão" }).waitFor();
  const offlineAPI = await page.evaluate(async () =>
    fetch("/api/portal/financial").then(() => true, () => false));
  assert.equal(offlineAPI, false);
  await context.setOffline(false);
  // The school now has a separate public PWA. Neither manifest nor worker may leak across scopes.
  const home = await page.goto(origin + "/");
  assert.equal(home.status(), 200);
  const publicManifest = await page.locator('link[rel="manifest"]').getAttribute("href");
  assert.equal(publicManifest, "/escola.webmanifest");
  assert.notEqual(publicManifest, manifestLink);
  await page.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL === location.origin + "/escola-sw.js");
  await page.goto(origin + "/portal/login/");
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), scope);
  assert.equal(await page.evaluate(() => new URL(navigator.serviceWorker.controller.scriptURL).pathname.startsWith("/portal/")), true);
  console.log("PWA Chromium: manifest, icon dimensions, portal scope, allowlisted cache and generic offline fallback passed.");
} finally {
  await browser?.close();
  server.kill("SIGTERM");
}
