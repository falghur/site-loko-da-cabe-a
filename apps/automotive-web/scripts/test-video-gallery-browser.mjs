import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";

const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
const output = process.env.VIDEO_GALLERY_SCREENSHOT_DIR ?? "/workspace/docs/screenshots/goal14b2";
const businesses = [
  { name: "automotive", origin: "http://automotive-web:4321", heading: "Conheça de perto", categories: ["Depoimentos", "Veículos", "O que vem por aí", "Institucional"] },
  { name: "martial", origin: "http://martial-arts-web:4322", heading: "Conheça nossa jornada", categories: ["Depoimentos", "Krav Maga Bukan", "Shen Zhen Tao", "Eventos", "Institucional"] },
];

await mkdir(output, { recursive: true });
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  for (const business of businesses) {
    for (const width of [375, 768, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      const errors = [];
      let externalPlayerRequests = 0;
      page.on("pageerror", error => errors.push(error.message));
      await page.route("https://www.youtube-nocookie.com/**", route => { externalPlayerRequests++; return route.abort(); });

      const home = await page.goto(`${business.origin}/`, { waitUntil: "domcontentloaded" });
      assert.equal(home?.status(), 200, `${business.name} home ${width}px`);
      await page.addStyleTag({ content: "astro-dev-toolbar{display:none!important}" });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${business.name} home overflow ${width}px`);
      assert.ok(await page.locator(".video-card").count() <= 3, `${business.name} homepage is capped at three videos`);
      const homeIds = await page.locator(".video-card").evaluateAll(cards => cards.map(card => card.getAttribute("data-video-id")));
      assert.equal(new Set(homeIds).size, homeIds.length, `${business.name} homepage has duplicate videos`);
      await writeFile(`${output}/${business.name}-home-${width}.png`, await page.screenshot({ fullPage: true, animations: "disabled" }));

      const gallery = await page.goto(`${business.origin}/videos/`, { waitUntil: "domcontentloaded" });
      assert.equal(gallery?.status(), 200, `${business.name} gallery ${width}px`);
      await page.addStyleTag({ content: "astro-dev-toolbar{display:none!important}" });
      assert.equal(await page.locator("h1").innerText(), business.heading);
      for (const category of business.categories) assert.equal(await page.locator('nav[aria-label="Filtrar vídeos por categoria"]').getByRole("link", { name: category, exact: true }).count(), 1, `${business.name}: ${category}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `${business.name} gallery overflow ${width}px`);
      assert.equal(await page.locator("iframe").count(), 0, `${business.name} does not load external players before interaction`);
      const mediaSources = page.locator(".video-card video source");
      const mediaSource = await mediaSources.count() ? await mediaSources.first().getAttribute("src") : null;
      if (mediaSource) {
        const range = await page.request.get(new URL(mediaSource, business.origin).href, { headers: { Range: "bytes=0-1" } });
        assert.equal(range.status(), 206, `${business.name} MP4 preserves HTTP range playback`);
        assert.match(range.headers()["content-range"] ?? "", /^bytes 0-1\//);
      }
      await writeFile(`${output}/${business.name}-videos-${width}.png`, await page.screenshot({ fullPage: true, animations: "disabled" }));

      if (width === 375 && business.name === "automotive") {
        const toggle = page.locator(".menu-toggle");
        await toggle.click();
        assert.equal(await page.locator(".site-nav").isVisible(), true, "mobile site navigation opens");
        assert.notEqual(await page.locator(".site-nav a").first().evaluate(link => getComputedStyle(link).color), "rgb(255, 255, 255)", "mobile nav remains legible on the light gallery header");
        await toggle.click();
      }

      const playButton = page.locator("[data-video-player]").first();
      if (await playButton.count()) {
        assert.equal(externalPlayerRequests, 0, "YouTube is not requested before interaction");
        await playButton.click();
        assert.equal(await page.locator("iframe[src^='https://www.youtube-nocookie.com/embed/']").count(), 1);
        assert.equal(externalPlayerRequests, 1, "YouTube player is requested only after a click");
        assert.ok(await page.locator(".video-fallback").count(), "external fallback remains available");
      }
      await page.locator('nav[aria-label="Filtrar vídeos por categoria"]').getByRole("link", { name: "Depoimentos", exact: true }).click();
      await page.waitForURL(/category=testimonials/);
      assert.equal(await page.locator("#published-videos-title").innerText(), "Depoimentos", `${business.name} category filter`);
      assert.deepEqual(errors, [], `${business.name} browser errors`);
      await page.close();
    }
  }
  console.log("Chromium: Automotive/Martial galleries, category links, home limit/deduplication, click-to-load, no overflow and screenshots at 375/768/1440.");
} finally { await browser.close(); }
