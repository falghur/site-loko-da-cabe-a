import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
const out = "/previews/a-plus/screenshots";
try {
  await mkdir(out, { recursive: true });
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const [screen, business] of [["dashboard", "martial"], ["routine", "martial"], ["inventory", "auto"]]) {
    for (const theme of ["light", "dark"]) {
      for (const [viewport, size] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]]) {
        await page.setViewportSize(size);
        await page.goto(`file:///previews/a-plus.html?screen=${screen}&business=${business}&theme=${theme}`, { waitUntil: "load" });
        await page.evaluate(() => document.fonts.ready);
        const metrics = await page.evaluate(() => ({
          width: innerWidth,
          documentWidth: document.documentElement.scrollWidth,
          fontLoaded: document.fonts.check("400 14px PreviewSans"),
          font: getComputedStyle(document.body).fontFamily,
          business: document.documentElement.dataset.business,
          brand: document.querySelector(".brand").innerText,
          navGroups: document.querySelectorAll(".nav-group").length,
          pageHasMartialBrand: document.querySelector("#page").innerText.includes("Shen Zhen"),
          visibleOrg: document.querySelector("#org-label").innerText,
          actionOverflow: [...document.querySelectorAll(".page-head .button, .form-actions .button")].some(button => {
            const r = button.getBoundingClientRect(); return r.width > 0 && (r.left < 0 || r.right > innerWidth);
          }),
        }));
        if (metrics.documentWidth > metrics.width) throw new Error(`${screen}/${theme}/${viewport}: horizontal page overflow ${metrics.documentWidth}px > ${metrics.width}px`);
        if (!metrics.fontLoaded) throw new Error(`${screen}/${theme}/${viewport}: PreviewSans font failed to load`);
        if (business === "auto" && /Shen Zhen/i.test(metrics.brand)) throw new Error("Martial Arts brand leaked into Guara Motors shell");
        if (business === "auto" && metrics.pageHasMartialBrand) throw new Error("Martial Arts name leaked into Guara Motors page");
        if (business === "auto" && metrics.visibleOrg !== "Guara Motors") throw new Error("Guara Motors organization selector is incorrect");
        if (metrics.actionOverflow) throw new Error(`${screen}/${theme}/${viewport}: a primary action is clipped`);
        console.info(`${screen}/${theme}/${viewport}: ${JSON.stringify(metrics)}`);
        await page.screenshot({ path: resolve(out, `${business}-${screen}-${theme}-${viewport}.png`), fullPage: true, style: screen === "routine" ? ".form-actions{position:static!important}" : undefined });
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("file:///previews/a-plus.html?business=auto&screen=inventory&theme=dark", { waitUntil: "load" });
  await page.locator("#mobile-menu").click();
  await page.waitForTimeout(220);
  const drawerWidth = await page.locator("#sidebar").evaluate(el => el.getBoundingClientRect().width);
  if (drawerWidth < 250) throw new Error(`Mobile navigation drawer is unexpectedly narrow: ${drawerWidth}px`);
  await page.screenshot({ path: resolve(out, "guara-navigation-dark-mobile.png"), fullPage: false });

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto("file:///previews/a-plus.html?business=martial&screen=dashboard&theme=light", { waitUntil: "load" });
  await page.locator("#org-button").click();
  await page.locator('#org-popover [data-business="auto"]').click();
  const switched = await page.evaluate(() => ({
    organization: document.querySelector("#org-label").innerText,
    visibleModules: [...document.querySelectorAll(".nav-group summary span:nth-child(2)")].map(el => el.innerText),
    pageText: document.querySelector("#page").innerText,
  }));
  if (switched.organization !== "Guara Motors" || switched.visibleModules.some(item => /Acadêmico|Financeiro|Treinamento|Eventos|Loja|Comunicação|Portal/.test(item)) || switched.pageText.includes("Shen Zhen")) {
    throw new Error(`Organization switch leaked modules or branding: ${JSON.stringify(switched)}`);
  }
  const stockGroup = page.locator(".nav-group summary").filter({ hasText: "Estoque" }).first();
  await stockGroup.click();
  if (await page.locator(".nav-group").first().evaluate(el => el.open)) throw new Error("Navigation group did not collapse");
  await page.locator("#theme-button").click();
  if (await page.locator("html").getAttribute("data-theme") !== "dark") throw new Error("Theme switch failed");
  console.info(`Captured 12 A+ screen previews plus mobile navigation. Output: ${out}`);
  console.info("Interaction check passed: organization isolation, collapsible navigation, and theme switch.");
} finally {
  await browser.close();
}
