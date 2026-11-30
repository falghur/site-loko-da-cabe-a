import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const { chromium } = createRequire(process.env.PLAYWRIGHT_PACKAGE_PATH ?? "/opt/browser/package.json")("playwright-core");
const origin = process.env.AUTOMOTIVE_SMOKE_ORIGIN ?? "http://automotive.localhost:4321";
const directory = process.env.AUTOMOTIVE_SCREENSHOT_DIR ?? "/screenshots";
await mkdir(directory, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE ?? "/usr/bin/chromium", args: ["--no-sandbox"] });
const pageErrors = [];

try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.on("pageerror", (error) => pageErrors.push(error.name));
  let vehiclePath;
  for (const width of [375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 960 });
    const home = await page.goto(origin + "/");
    assert.equal(home?.status(), 200);
    await page.getByRole("link", { name: "Guara Motors, início" }).first().waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Home ${width}px`);
    const social = page.locator('a[href="https://www.instagram.com/guaramotors/"]').first();
    assert.ok(await social.count(), "O Instagram oficial deve aparecer como link.");
    assert.equal(await social.getAttribute("target"), "_blank");
    if (width === 375) {
      const menu = page.locator(".menu-toggle");
      assert.equal(await menu.getAttribute("aria-label"), "Abrir menu de navegação");
      await menu.click();
      assert.equal(await menu.getAttribute("aria-expanded"), "true");
      await page.keyboard.press("Escape");
      assert.equal(await menu.getAttribute("aria-expanded"), "false");
    }
    await page.screenshot({ path: join(directory, `depois-${width}.png`), fullPage: true, animations: "disabled" });

    const catalog = await page.goto(origin + "/veiculos/");
    assert.equal(catalog?.status(), 200);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Catálogo ${width}px`);
    vehiclePath ??= await page.locator(".vehicle-title-link").first().getAttribute("href");
    assert.ok(vehiclePath, "A listagem deve refletir o estoque publicado sem criar veículos de demonstração.");
    await page.screenshot({ path: join(directory, `catalogo-${width}.png`), fullPage: true, animations: "disabled" });

    const detail = await page.goto(origin + vehiclePath);
    assert.equal(detail?.status(), 200);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Detalhe ${width}px`);
    assert.equal(await page.locator('a[href^="https://wa.me/"]').count(), 0, "WhatsApp fica oculto quando não há número configurado.");
    await page.screenshot({ path: join(directory, `detalhe-${width}.png`), fullPage: true, animations: "disabled" });

    const contact = await page.goto(origin + "/contato/");
    assert.equal(contact?.status(), 200);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Contato ${width}px`);
  }
  assert.deepEqual(pageErrors, []);
  console.info("Chromium local: homepage, catálogo, detalhe e contato em 375, 768, 1024 e 1440 px; menu móvel, links sociais e inventário ativo verificados.");
} finally {
  await browser.close();
}
