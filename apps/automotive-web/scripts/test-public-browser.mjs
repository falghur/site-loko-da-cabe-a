import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile, writeFile } from "node:fs/promises";

const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
const phase = process.env.SCREENSHOT_PHASE ?? "depois";
const directory = process.env.SCREENSHOT_DIR;
const configuredOrigin = process.env.AUTOMOTIVE_PUBLIC_ORIGIN;
const app = spawn(process.execPath, ["dist/server/entry.mjs"], {
  cwd: "/workspace/apps/automotive-web",
  env: { ...process.env, NODE_ENV:"test", HOST:"127.0.0.1", PORT:"4321" },
  stdio: "ignore",
});
try {
  const origin = "http://localhost:4321";
  for (let retry = 0; retry < 80; retry++) {
    if ((await fetch(origin).catch(() => null))?.ok) break;
    if (retry === 79) throw Error("Automotive did not start.");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const routes = [["homepage","/"], ["catalogo","/veiculos/"]];
    if (phase === "depois") routes.push(["detalhe","/veiculos/sedan-urbano-demo-01/"]);
    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const [name, path] of routes) {
        const response = await page.goto(origin + path);
        assert.equal(response?.status(), 200);
        await page.evaluate(async () => {
          await document.fonts.ready;
          await Promise.all([...document.images].map((image) => { image.loading = "eager"; return image.decode(); }));
        });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, path);
        assert.equal(await page.locator("main h1").count(), 1);
        const data = await page.screenshot({ fullPage: true, animations: "disabled", type: "jpeg", quality: 85 });
        if (directory && phase === "depois" && name !== "detalhe") {
          const previous = await readFile(`${directory}/${name}-${width}-antes.jpg`);
          console.log(`${name} ${width}: imagem ${data.equals(previous) ? "indistinguível por comparação binária" : "diferente"}`);
        }
        if (directory) await writeFile(`${directory}/${name}-${width}-${phase}.jpg`, data);
      }
    }
    if (phase === "depois") {
      await page.goto(origin + "/veiculos/");
      assert.equal(await page.locator("main article h3 a").count(), 12);
      const links = await page.locator("main article h3 a").evaluateAll((anchors) => anchors.map((anchor) => anchor.href));
      assert.equal(new Set(links).size, 12);
      const titles = [];
      for (const link of links) {
        const response = await page.request.get(link);
        assert.equal(response.status(), 200);
        const html = await response.text();
        titles.push(html.match(/<title>(.*?)<\/title>/)?.[1]);
      }
      assert.equal(new Set(titles).size, 12);
      const vehicle = page.locator("main article h3 a").first();
      await vehicle.focus();
      assert.equal(await vehicle.evaluate((element) => getComputedStyle(element).outlineStyle !== "none"), true);
      await page.keyboard.press("Enter");
      await page.waitForURL("**/veiculos/sedan-urbano-demo-01/");
      assert.equal(await page.locator("h1").innerText(), "Sedã Urbano");
      assert.equal(await page.locator('meta[name="robots"]').getAttribute("content"), "noindex, nofollow");
      if (configuredOrigin) {
        const canonical = new URL("/veiculos/sedan-urbano-demo-01/", configuredOrigin).href;
        assert.equal(await page.locator('link[rel="canonical"]').getAttribute("href"), canonical);
        assert.equal(await page.locator('meta[property="og:url"]').getAttribute("content"), canonical);
        const schema = JSON.parse(await page.locator('script[type="application/ld+json"]').innerText());
        assert.equal(schema["@type"], "BreadcrumbList");
        assert.equal(schema.itemListElement.at(-1).item, canonical);
      } else {
        assert.equal(await page.locator('link[rel="canonical"]').count(), 0);
      }
      assert.equal(await page.locator('article a[href*="instagram.com"]').count(), 0);
      assert.equal(await page.locator(".detail-copy").evaluate((element) => getComputedStyle(element).minWidth), "0px");
      const contrast = await page.evaluate(() => {
        const styles = getComputedStyle(document.documentElement);
        const luminance = (token) => {
          const value = styles.getPropertyValue(token).trim().slice(1);
          const [r, g, b] = value.match(/../g).map((hex) => {
            const channel = parseInt(hex, 16) / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126*r + 0.7152*g + 0.0722*b;
        };
        return [
          ["--color-page", "--color-ink"], ["--color-page", "--color-muted"],
          ["--color-status-available-soft", "--color-status-available"],
          ["--color-status-reserved-soft", "--color-status-reserved"],
          ["--color-status-sold-soft", "--color-status-sold"],
        ].map(([a, b]) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05));
      });
      assert.ok(contrast.every((ratio) => ratio >= 4.5));
      console.log("Metadados, 12 detalhes publicados para demonstração e contraste de texto medido.");
      assert.equal((await page.goto(origin + "/veiculos/nao-existe"))?.status(), 404);
      const context = await browser.newContext({ viewport: { width: 375, height: 900 }, reducedMotion: "reduce" });
      const mobile = await context.newPage();
      await mobile.goto(origin + "/veiculos/sedan-urbano-demo-01/");
      const menu = mobile.locator(".menu-toggle");
      await menu.focus();
      await mobile.keyboard.press("Enter");
      assert.equal(await menu.getAttribute("aria-expanded"), "true");
      await mobile.keyboard.press("Escape");
      assert.equal(await menu.getAttribute("aria-expanded"), "false");
      assert.equal(await menu.evaluate((element) => document.activeElement === element), true);
      await context.close();
    }
    assert.deepEqual(errors, []);
    console.log(`Chromium: capturas de ${phase} e validação responsiva concluídas.`);
  } finally {
    await browser.close();
  }
} finally {
  if (app.exitCode === null && app.signalCode === null) {
    const exited = once(app, "exit");
    app.kill("SIGTERM");
    await exited;
  }
}
