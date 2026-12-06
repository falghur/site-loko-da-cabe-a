import assert from "node:assert/strict";
import { createRequire } from "node:module";

const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
const origin = "http://admin.localhost:5173";
const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, reducedMotion: "reduce" });
  await page.goto(origin + "/login");
  await page.getByLabel("E-mail", { exact: true }).fill(process.env.SMOKE_EMAIL);
  await page.getByLabel("Senha", { exact: true }).fill(process.env.SMOKE_PASSWORD);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  await page.getByRole("navigation", { name: "Navegação principal" }).waitFor();
  if (process.env.SMOKE_RESTRICTED === "1") {
    const nav = page.getByRole("navigation", { name: "Navegação principal" });
    for (const name of ["Estoque", "Comercial", "Treinamento", "Radar de demanda"]) {
      assert.equal(await nav.getByText(name, { exact: true }).count(), 0);
    }
    for (const path of ["/automotive/vehicles", "/automotive/radar", "/martial-arts/training-routines"]) {
      await page.goto(origin + path);
      await page.getByText("Acesso negado", { exact: true }).first().waitFor();
    }
    console.info("Chromium: conta restrita sem atalhos e três rotas diretas negadas.");
  } else {
  const entries = [
    ["school-dashboard", "/martial-arts", "Visão geral da escola", "martial_arts"],
    ["school-routines", "/martial-arts/training-routines", "Rotinas de treino", "martial_arts"],
    ["automotive-inventory", "/automotive/vehicles", "Estoque de veículos", "automotive"],
  ];
  for (const [name, path, heading, business] of entries) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    if (await page.locator("html").getAttribute("data-admin-business") !== business) {
      await page.getByRole("button", { name: "Trocar organização" }).click();
      await page.getByRole("menuitem", { name: business === "automotive" ? /guara|prime|automotive/i : /shen|martial arts/i }).click();
      await page.waitForFunction(kind => document.documentElement.dataset.adminBusiness === kind, business);
    }
    for (const theme of ["light", "dark"]) {
      await page.evaluate(value => localStorage.setItem("admin-theme", value), theme);
      await page.goto(origin + path);
      await page.getByRole("heading", { name: heading, exact: true }).first().waitFor();
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      assert.equal(await page.locator("html").getAttribute("data-admin-business"), business);
      await page.evaluate(() => document.fonts.ready);
      for (const [width, height] of [[1440,1000],[768,1024],[390,844]]) {
        await page.setViewportSize({ width, height });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name + " " + theme + " " + width);
        await page.screenshot({ path: `/evidence/${name}-${theme}-${width}.png`, fullPage: true });
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole("button", { name: "Usar tema claro" }).click();
  await page.reload();
  assert.equal(await page.locator("html").getAttribute("data-theme"), "light");
  const estoque = page.getByRole("button", { name: "Estoque", exact: true });
  await estoque.click();
  assert.equal(await estoque.getAttribute("aria-expanded"), "false");
  await page.reload();
  await estoque.waitFor();
  assert.equal(await estoque.getAttribute("aria-expanded"), "false");
  await estoque.click();
  await page.getByRole("textbox", { name: "Buscar veículo" }).fill("radar-no-results-17a2");
  await page.getByRole("button", { name: "Aplicar", exact: true }).click();
  await page.getByText(/Nenhum veículo/).first().waitFor();
  await page.getByRole("link", { name: "Novo veículo", exact: true }).first().click();
  await page.getByRole("heading", { name: "Novo veículo", exact: true }).waitFor();
  await page.getByRole("button", { name: "Trocar organização" }).click();
  await page.getByRole("menuitem", { name: /shen|martial arts/i }).click();
  await page.waitForFunction(() => document.documentElement.dataset.adminBusiness === "martial_arts");
  await page.goto(origin + "/martial-arts/training-routines");
  await page.getByRole("button", { name: "Adicionar exercício", exact: true }).click();
  await page.getByText("Exercício 2", { exact: true }).waitFor();
  await page.getByRole("button", { name: "Remover exercício", exact: true }).last().click();
  assert.equal(await page.getByText("Exercício 2", { exact: true }).count(), 0);
  await page.getByRole("button", { name: "Trocar organização" }).click();
  await page.getByRole("menuitem", { name: /guara|prime|automotive/i }).click();
  await page.waitForFunction(() => document.documentElement.dataset.adminBusiness === "automotive");
  await page.goto(origin + "/automotive/vehicles");
  await page.getByRole("heading", { name: "Estoque de veículos", exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Abrir navegação" }).click();
  const drawer = page.getByRole("dialog", { name: "Navegação" });
  const commercial = drawer.getByRole("button", { name: "Comercial", exact: true });
  if (await commercial.count()) {
    await commercial.click();
  }
  const radar = drawer.getByRole("link", { name: "Radar de demanda" });
  if (await radar.count()) {
    await radar.click();
    await page.getByRole("heading", { name: "Radar de demanda" }).waitFor();
    await page.getByRole("heading", { name: "WhatsApp", exact: true }).waitFor();
  } else {
    await drawer.getByRole("link", { name: "Visão do módulo", exact: true }).click();
    await page.goto(origin + "/automotive/radar");
    await page.getByText("Acesso negado", { exact: true }).first().waitFor();
  }
  assert.equal(await drawer.count(), 0);
  console.info("Chromium: 18 capturas, troca de organização, temas, drawer e proteção do Radar.");

  }
} finally {
  await browser.close();
}
