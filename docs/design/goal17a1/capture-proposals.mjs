import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  await page.goto("file:///previews/proposals.html");
  await mkdir("/previews/proposals", { recursive: true });
  for (const direction of ["a", "b", "c"]) {
    await page.selectOption("#direction", direction);
    for (const screen of ["dashboard", "routine", "inventory"]) {
      await page.selectOption("#screen", screen);
      await page.waitForTimeout(80);
      await page.screenshot({ path: resolve("/previews/proposals", `${direction}-${screen}-light-desktop.png`), fullPage: true, style: ".toolbar{display:none!important}" });
    }
    await page.selectOption("#screen", "dashboard");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: "Tema: claro" }).click();
    await page.screenshot({ path: resolve("/previews/proposals", `${direction}-dashboard-dark-mobile.png`), fullPage: true, style: ".toolbar{display:none!important}" });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole("button", { name: "Tema: escuro" }).click();
  }
  console.info("Captured 9 desktop light prototypes and 3 dark mobile dashboard previews.");
} finally { await browser.close(); }
