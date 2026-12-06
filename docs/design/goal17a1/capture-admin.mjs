import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";

const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
const origin = "http://admin.localhost:5173";
const output = "/previews/current";
const routes = [
  ["overview", "/", "Visão geral"],
  ["automotive-inventory", "/automotive/vehicles", "Estoque de veículos"],
  ["martial-students", "/martial-arts/students", "Alunos e responsáveis"],
  ["martial-finance", "/martial-arts/finance", "Financeiro"],
  ["martial-library", "/martial-arts/training-library", "Biblioteca de graduação"],
  ["martial-routines", "/martial-arts/training-routines", "Rotinas de treino"],
  ["automotive-vehicle-form", "/automotive/vehicles/new", "Novo veículo"],
];
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  await mkdir(output, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  await page.goto(`${origin}/login`, { waitUntil: "domcontentloaded" });
  await page.getByLabel("E-mail", { exact: true }).fill(process.env.SMOKE_EMAIL ?? "");
  await page.getByLabel("Senha", { exact: true }).fill(process.env.SMOKE_PASSWORD ?? "");
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("navigation", { name: "Navegação principal" }).waitFor({ timeout: 15000 });

  for (const [id, path, heading] of routes) {
    if (path.startsWith("/automotive/") && !page.url().includes("/automotive")) {
      await page.setViewportSize({ width: 1440, height: 1000 });
      const automotive = page.getByRole("button", { name: /Automotive/ }).first();
      await automotive.click();
      await page.getByRole("heading", { name: "Automotive", exact: true }).waitFor({ timeout: 10000 }).catch(() => undefined);
    }
    if (path.startsWith("/martial-arts/") && !page.url().includes("/martial-arts")) {
      await page.setViewportSize({ width: 1440, height: 1000 });
      await page.getByRole("button", { name: /Martial Arts/ }).first().click();
      await page.getByRole("heading", { name: "Artes marciais", exact: true }).waitFor({ timeout: 10000 }).catch(() => undefined);
    }
    for (const theme of ["light", "dark"]) {
      await page.evaluate(value => localStorage.setItem("admin-theme", value), theme);
      await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded" });
      await page.getByRole("heading", { name: heading, exact: false }).first().waitFor({ timeout: 15000 });
      await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => undefined);
      for (const [viewport, size] of [["desktop", { width: 1440, height: 1000 }], ["mobile", { width: 390, height: 844 }]]) {
        await page.setViewportSize(size);
        await page.waitForTimeout(180);
        await page.screenshot({ path: resolve(output, `${id}-${theme}-${viewport}.png`), fullPage: true });
      }
    }
  }

  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: /Martial Arts/ }).first().click();
  await page.getByRole("heading", { name: "Artes marciais", exact: true }).waitFor({ timeout: 10000 }).catch(() => undefined);
  await page.evaluate(value => localStorage.setItem("admin-theme", value), "light");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/martial-arts/students`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Abrir navegação", exact: true }).click();
  await page.getByRole("dialog", { name: "Navegação" }).waitFor();
  await page.screenshot({ path: resolve(output, "navigation-mobile-drawer.png"), fullPage: true });
  console.info(`Captured ${routes.length} authenticated Admin screens at desktop/mobile and light/dark. Output: ${output}`);
} finally {
  await browser.close();
}
