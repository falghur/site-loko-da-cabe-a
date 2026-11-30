import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

export async function inventoryBrowser({ origin, bridge, org, secondOrg, userEmail, readerEmail, password, revoke, expire }) {
  const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
  const sharp = createRequire(new URL("../../../apps/api/package.json", import.meta.url))("sharp");
  const brandingImage = await sharp({ create: { width: 960, height: 540, channels: 3, background: "#3d352f" } }).png().toBuffer();
  const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const vite = spawn(process.execPath, ["node_modules/vite/bin/vite.js"], {
    cwd: new URL("../../../apps/admin/", import.meta.url),
    env: { ...process.env, ADMIN_AUTH_ORIGIN: origin, ADMIN_AUTH_BRIDGE_KEY: bridge, ADMIN_AUTH_API_TARGET: "http://localhost:3000" },
    stdio: "ignore",
  });
  const directory = process.env.INVENTORY_SCREENSHOT_DIR;
  if (directory) await mkdir(directory, { recursive: true });
  const stock = origin + "/automotive/vehicles";
  const create = stock + "/new";
  const errorMessages = [];
  async function newSession(email, selectedOrg = org, automatic = false) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    await page.clock.install();
    page.on("pageerror", (error) => errorMessages.push(error.name));
    await page.goto(stock);
    await page.getByLabel("E-mail").fill(email);
    try { await page.getByLabel("Senha", { exact: true }).fill(password); }
    catch { throw Error("Falha ao preencher a senha descartável."); }
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.waitForURL(stock);
    const organization = page.getByLabel("Organização ativa");
    if (!automatic && await organization.inputValue() !== selectedOrg) await organization.selectOption(selectedOrg);
    await page.getByRole("heading", { name: "Estoque de veículos" }).waitFor();
    return page;
  }
  async function screenshot(page, name) {
    if (directory) await page.screenshot({ path: join(directory, name + ".png"), animations: "disabled", fullPage: name.startsWith("formulario") });
  }
  const activate = (page, name) => page.getByRole("button", { name, exact: true }).click();
  const label = (page, name) => page.getByLabel(name, { exact: true });
  const text = (page, value) => page.getByText(value, { exact: true }).first().waitFor();
  const heading = (page, value) => page.getByRole("heading", { name: value, exact: true }).waitFor();
  async function confirm(page, action) {
    await activate(page, action);
    await page.getByRole("dialog", { name: action }).getByRole("button", { name: "Confirmar" }).click();
    await text(page, "Alteração salva.");
  }
  const emailSelector = (page) => page.getByLabel("E-mail");
  try {
    for (let attempt = 0; ; attempt++) {
      const ready = await fetch(origin + "/login").catch(() => null);
      if (ready?.ok) break;
      if (attempt === 100 || vite.exitCode !== null) throw Error("Painel Vite indisponível.");
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const page = await newSession(userEmail, secondOrg);
    await heading(page, "Nenhum veículo nesta página");
    await screenshot(page, "estoque-vazio");
    await page.getByLabel("Organização ativa").selectOption(org);
    await page.getByRole("table", { name: "Veículos do estoque" }).waitFor();
    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 960 });
      await heading(page, "Estoque de veículos");
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Largura ${width}`);
      await screenshot(page, `estoque-${width}`);
      if (width === 375) {
        const trigger = await page.getByRole("button", { name: "Abrir navegação" });
        await trigger.focus();
        await page.keyboard.press("Enter");
        await page.getByRole("dialog", { name: "Navegação" }).getByRole("link", { name: "Estoque" }).waitFor();
        await page.keyboard.press("Escape");
        assert.ok(await trigger.evaluate((node) => document.activeElement === node));
      }
    }
    await activate(page, "Usar tema escuro");
    await screenshot(page, "estoque-escuro");
    assert.ok(await page.evaluate(() => {
      const luminance = (color) => {
        const channels = color.match(/\d+/g).slice(0, 3).map((value) => Number(value) / 255);
        return channels.map((n) => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)
          .reduce((sum, n, index) => sum + n * [0.2126, 0.7152, 0.0722][index], 0);
      };
      const style = getComputedStyle(document.querySelector(".stock-header .primary"));
      const [first, second] = [luminance(style.color), luminance(style.backgroundColor)].sort((a, b) => b - a);
      return matchMedia("(prefers-reduced-motion: reduce)").matches && (first + .05) / (second + .05) >= 4.5;
    }));
    await activate(page, "Usar tema claro");

    await page.goto(origin + "/automotive/settings");
    await heading(page, "Dados comerciais");
    await label(page, "Nome comercial").fill("Concessionária de teste UI");
    await label(page, "WhatsApp (formato internacional)").fill("+55 11 99999-0000");
    await label(page, "Telefone opcional").fill("+55 11 3333-4444");
    await label(page, "E-mail").fill("contato@example.test");
    await label(page, "Endereço").fill("Endereço sintético de teste");
    await page.getByLabel(/Horário/).fill("Segunda a sexta, horário de teste");
    await label(page, "Perfil oficial do Instagram").fill("https://instagram.com/teste.oficial");
    await page.getByLabel(/Complemento da mensagem do WhatsApp/).fill("Referência {vehicle}; situação {status}; {url}");
    await label(page, "Habilitar formulário público de interesse").check();
    await activate(page, "Salvar configurações");
    await text(page, "Dados comerciais salvos.");
    await heading(page, "Imagens da marca");
    for (const [slot, title, alt] of [
      ["logo", "Logo", "Imagem sintética da marca"],
      ["hero", "Imagem principal", "Foto sintética de capa"],
      ["institutional", "Imagem institucional", "Foto sintética institucional"],
    ]) {
      const group = page.getByRole("group", { name: title, exact: true });
      await group.getByLabel("Texto alternativo").fill(alt);
      await group.locator('input[type="file"]').setInputFiles({ name: `${slot}.png`, mimeType: "image/png", buffer: brandingImage });
      await group.getByLabel("Confirmo que esta imagem pode ser publicada neste site.").check();
      const responsePromise = page.waitForResponse((response) => response.request().method() === "POST" &&
        new URL(response.url()).pathname.endsWith(`/settings/branding/${slot}`));
      await group.getByRole("button", { name: "Publicar imagem" }).click();
      assert.equal((await responsePromise).status(), 201);
      await text(page, "Imagem publicada. A versão otimizada já está disponível no site.");
      const preview = group.locator(".branding-media-preview img");
      await preview.waitFor();
      await preview.evaluate((image) => image.decode());
      assert.ok(await preview.evaluate((image) => image.naturalWidth > 0));
    }
    await screenshot(page, "configuracoes-comerciais");
    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Configurações ${width}px`);
      await screenshot(page, `configuracoes-${width}`);
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    if (process.env.INVENTORY_STOREFRONT === "1") {
      const publicHome = await page.context().newPage();
      const homeResponse = await publicHome.goto("http://127.0.0.1:4321/");
      assert.equal(homeResponse?.status(), 200);
      await publicHome.getByRole("link", { name: /Concessionária de teste UI/ }).first().waitFor();
      assert.equal(await publicHome.locator(".hero-image").getAttribute("alt"), "Foto sintética de capa");
      assert.equal(await publicHome.locator(".about-section > img").getAttribute("alt"), "Foto sintética institucional");
      for (const image of await publicHome.locator(".brand-logo").all()) {
        await image.evaluate((node) => node.decode());
        assert.ok(await image.evaluate((node) => node.naturalWidth > 0));
      }
      const logoPath = await publicHome.locator('link[rel="icon"]').getAttribute("href");
      assert.match(logoPath ?? "", /^\/api\/public\/branding\/[0-9a-f-]+\/medium$/);
      assert.equal((await publicHome.request.get("http://127.0.0.1:4321" + logoPath)).status(), 200);
      assert.ok(await publicHome.locator(".hero-image").evaluate((node) => node.naturalWidth > 0));
      assert.ok(await publicHome.locator(".about-section > img").evaluate((node) => node.naturalWidth > 0));
      const genericLink = await publicHome.locator('a[href^="https://wa.me/"]').first().getAttribute("href");
      assert.match(genericLink ?? "", /^https:\/\/wa\.me\/5511999990000\?text=/);
      assert.match(new URL(genericLink).searchParams.get("text") ?? "", /atendimento/);
      await publicHome.close();
    }
    await page.goto(stock);

    let resume;
    const gate = new Promise((resolve) => { resume = resolve; });
    await page.route("**/admin/automotive/*/vehicles?*", async (route) => { await gate; await route.continue(); }, { times: 1 });
    await label(page, "Buscar veículo").fill("FIXTURE-INCOMPLETE");
    await activate(page, "Aplicar");
    await text(page, "Carregando estoque…");
    resume();
    await text(page, "FIXTURE-INCOMPLETE");
    await page.getByText("Mais filtros", { exact: true }).click();
    await label(page, "Publicação").selectOption("published");
    await activate(page, "Aplicar");
    await heading(page, "Nenhum veículo para estes filtros");
    await activate(page, "Limpar filtros");
    await page.waitForURL(stock);
    await text(page, "Página 1");
    await label(page, "Por página").selectOption("10");
    await label(page, "Ordenar por").selectOption("price-desc");
    const selectedFilters = await page.locator("form.stock-filters").evaluate((form) => {
      const data = new FormData(form);
      return { sort: data.get("sort"), pageSize: data.get("pageSize") };
    });
    assert.deepEqual(selectedFilters, { sort: "price-desc", pageSize: "10" });
    await activate(page, "Aplicar");
    try {
      await page.waitForURL((url) => url.searchParams.get("pageSize") === "10" && url.searchParams.get("sort") === "price-desc", { timeout: 6000 });
    } catch {
      throw Error("Filtros selecionados não chegaram à URL: " + new URL(page.url()).search);
    }
    await page.getByRole("button", { name: "Próxima", exact: true }).click();
    await text(page, "Página 2");
    await page.goBack();
    await text(page, "Página 1");

    await page.route("**/admin/automotive/*/vehicles?*", (route) => route.abort(), { times: 1 });
    await label(page, "Buscar veículo").fill("sem resultado");
    await activate(page, "Aplicar");
    await page.getByRole("alert").waitFor();
    await screenshot(page, "erro-api");
    await activate(page, "Tentar novamente");
    await heading(page, "Nenhum veículo para estes filtros");
    console.info("Chromium estoque: listagem, filtros, paginação e recuperação de erro verificados.");

    await page.goto(create);
    await activate(page, "Salvar rascunho");
    await heading(page, "Veículo sem identificação");
    await text(page, "Veículo salvo.");
    await page.goto(create);
    await label(page, "Versão").fill("Versão preservada no diálogo");
    await label(page, "Categoria").selectOption("car");
    await activate(page, "Cadastrar marca");
    const brand = page.getByRole("dialog", { name: "Cadastrar marca" });
    await brand.getByLabel("Nome").fill("Marca UI teste");
    await screenshot(page, "marca-inline");
    await brand.getByRole("button", { name: "Salvar" }).click();
    await brand.waitFor({ state: "hidden" });
    assert.equal(await label(page, "Versão").inputValue(), "Versão preservada no diálogo");
    assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Cadastrar marca");
    await activate(page, "Cadastrar modelo");
    const model = page.getByRole("dialog", { name: "Cadastrar modelo" });
    await model.getByLabel("Nome").fill("Modelo UI teste");
    await model.getByRole("button", { name: "Salvar" }).click();
    await model.waitFor({ state: "hidden" });

    await activate(page, "Cadastrar equipamento");
    const feature = page.getByRole("dialog", { name: "Cadastrar equipamento" });
    await feature.getByLabel("Nome").fill("Equipamento UI teste");
    await feature.getByRole("button", { name: "Salvar" }).click();
    await feature.waitFor({ state: "hidden" });
    await text(page, "1 de 50 equipamentos selecionados.");
    await activate(page, "Remover Equipamento UI teste");
    await label(page, "Buscar equipamento").fill("Equipamento UI teste");
    await label(page, "Equipamento").selectOption({ label: "Equipamento UI teste" });
    await text(page, "1 de 50 equipamentos selecionados.");
    await label(page, "Preço (R$)").fill("12,345");
    await activate(page, "Salvar rascunho");
    await page.getByText("Revise os campos destacados.").waitFor();
    assert.ok(await label(page, "Preço (R$)").evaluate((node) => document.activeElement === node));
    await label(page, "Preço (R$)").fill("89.900,50");
    await label(page, "Carroceria").fill("Sedã");
    await label(page, "Portas").fill("4");
    page.once("dialog", (warning) => warning.dismiss());
    await label(page, "Categoria").selectOption("motorcycle");
    assert.equal(await label(page, "Categoria").inputValue(), "car");
    assert.equal(await label(page, "Portas").inputValue(), "4");
    await label(page, "Código de estoque").fill("UI-CAR");
    await label(page, "Slug público").fill("ui-car");
    await label(page, "Placa").fill("TEST061");
    await label(page, "Ano de fabricação").fill("2025");
    await label(page, "Ano-modelo").fill("2026");
    await label(page, "Quilometragem").fill("0");
    await label(page, "Cor").fill("Cor de teste");
    await label(page, "Combustível").selectOption("gasoline");
    await label(page, "Câmbio").selectOption("manual");
    await label(page, "Descrição comercial").fill("Somente registro automatizado de teste.");
    await screenshot(page, "formulario-carro");
    await page.getByRole("link", { name: "Cancelar" }).click();
    const unsaved = page.getByRole("dialog", { name: "Alterações em aberto" });
    await unsaved.getByRole("button", { name: "Continuar editando" }).click();
    await unsaved.waitFor({ state: "hidden" });
    assert.equal(await label(page, "Preço (R$)").inputValue(), "89.900,50");
    await label(page, "Código de estoque").fill("FIXTURE-INCOMPLETE");
    await label(page, "Código de estoque").blur();
    assert.equal(await label(page, "Código de estoque").inputValue(), "FIXTURE-INCOMPLETE");
    const [duplicate] = await Promise.all([
      page.waitForResponse((response) => response.request().method() === "POST" &&
        /\/admin\/automotive\/[^/]+\/vehicles$/.test(response.url()), { timeout: 8000 }),
      activate(page, "Salvar rascunho"),
    ]).catch(async () => {
      throw Error("Cadastro duplicado sem resposta HTTP: " + await page.locator("main [role=alert]").allTextContents());
    });
    assert.equal(duplicate.request().postDataJSON()?.stockCode, "FIXTURE-INCOMPLETE", "Código de estoque deve acompanhar a alteração do campo");
    assert.equal(duplicate.status(), 409, "Cadastro duplicado deve retornar conflito");
    await page.getByRole("alert").waitFor();
    assert.equal(await label(page, "Preço (R$)").inputValue(), "89.900,50");
    await label(page, "Código de estoque").fill("UI-CAR");
    await activate(page, "Salvar rascunho");
    await heading(page, "Marca UI teste Modelo UI teste Versão preservada no diálogo");
    const car = page.url();
    console.info("Chromium estoque: rascunho, diálogo de catálogo e formulário de carro verificados.");
    await text(page, "Equipamento UI teste");
    await text(page, "Foto de capa verificada");
    assert.ok(await page.getByRole("button", { name: "Publicar veículo" }).isDisabled());
    await screenshot(page, "ficha-publicacao");
    await page.goto(car + "/edit");
    await label(page, "Preço (R$)").fill("125.500,50");
    const collaborator = await newSession(userEmail);
    await collaborator.goto(car + "/edit");
    await label(collaborator, "Cor").fill("Outra cor de teste");
    await activate(collaborator, "Salvar alterações");
    await collaborator.waitForURL(car);
    await activate(page, "Salvar alterações");
    await heading(page, "Outra operação alterou este veículo");
    assert.equal(await label(page, "Preço (R$)").inputValue(), "125.500,50");
    if (directory) await page.locator(".stock-conflict").screenshot({ path: join(directory, "conflito.png"), animations: "disabled" });
    await activate(page, "Manter minhas alterações para revisar");
    assert.equal(await label(page, "Cor").inputValue(), "Outra cor de teste");
    await activate(page, "Salvar alterações");
    await page.waitForURL(car);
    await page.getByText(/125\.500,50/).first().waitFor();

    const sharp = createRequire(new URL("../../../apps/api/package.json", import.meta.url))("sharp");
    const images = await Promise.all(["#718051", "#394d68", "#9d7145"].map(async (background, index) => ({
      name: `foto-teste-${index + 1}.png`, mimeType: "image/png",
      buffer: await sharp({ create: { width: 640, height: 480, channels: 3, background } }).png().toBuffer(),
    })));
    const gallery = page.getByRole("region", { name: "Fotos do veículo" });
    const cards = gallery.locator(".stock-photo-grid > li");
    await gallery.getByLabel("Selecionar fotos do veículo").setInputFiles(images);
    await gallery.getByText("3 de 20 fotos", { exact: true }).waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll(".stock-photo-grid img")].every((img) => img.complete && img.naturalWidth > 0));
    const initial = await cards.locator("img").evaluateAll((nodes) => nodes.map((node) => node.src));
    await cards.nth(1).getByRole("button", { name: "Subir" }).click();
    await page.waitForFunction((url) => document.querySelector(".stock-photo-grid img")?.src === url, initial[1]);
    await cards.first().locator("img").dragTo(cards.nth(1));
    await page.waitForFunction((url) => document.querySelector(".stock-photo-grid img")?.src === url, initial[0]);
    await cards.first().getByRole("button", { name: "Descer" }).click();
    await page.waitForFunction((url) => document.querySelector(".stock-photo-grid img")?.src === url, initial[1]);
    await cards.first().getByRole("button", { name: "Definir capa" }).click();
    await cards.first().getByText("Capa", { exact: true }).waitFor();
    const alt = gallery.getByLabel("Texto alternativo da foto 1");
    await alt.fill("Imagem sintética azul");
    await alt.press("Tab");
    await cards.first().getByRole("img", { name: "Imagem sintética azul" }).waitFor();
    await page.reload();
    await cards.first().getByRole("img", { name: "Imagem sintética azul" }).waitFor();
    assert.equal(await cards.first().locator("img").getAttribute("src"), new URL(initial[1]).pathname);
    const mediaScreenshots = process.env.MEDIA_SCREENSHOT_DIR;
    if (mediaScreenshots) await mkdir(mediaScreenshots, { recursive: true });
    for (const [theme, toggle] of [["claro", "Usar tema claro"], ["escuro", "Usar tema escuro"]]) {
      const control = page.getByRole("button", { name: toggle, exact: true });
      if (await control.count()) await control.click();
      for (const width of [375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 960 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Galeria ${theme} ${width}px`);
        if (mediaScreenshots) await gallery.screenshot({ path: join(mediaScreenshots, `galeria-${theme}-${width}.png`), animations: "disabled" });
      }
    }
    await cards.last().getByRole("button", { name: "Remover", exact: true }).click();
    await page.getByRole("button", { name: "Confirmar remoção" }).click();
    await gallery.getByText("2 de 20 fotos", { exact: true }).waitFor();
    const storefront = process.env.INVENTORY_STOREFRONT === "1" ? await page.context().newPage() : null;
    const publicOrigin = "http://127.0.0.1:4321";
    const publicDetail = publicOrigin + "/veiculos/ui-car/";
    if (storefront) {
      assert.equal((await storefront.goto(publicDetail)).status(), 404);
      await storefront.goto(publicOrigin + "/veiculos/");
      assert.equal(await storefront.locator('a[href="/veiculos/ui-car/"]').count(), 0);
    }
    await confirm(page, "Publicar veículo");
    const publicUrl = `http://localhost:3000/public/automotive/vehicles/ui-car?organization=${org}`;
    const published = await (await fetch(publicUrl)).json();
    assert.equal(published.images.length, 2);
    const publicMedia = "http://localhost:3000" + published.cover.src;
    assert.equal((await fetch(publicMedia)).status, 200);
    if (storefront) {
      const requestedAssets = [];
      let instagramRequests = 0;
      storefront.on("request", (request) => {
        const url = new URL(request.url());
        requestedAssets.push(url.pathname);
        if (url.hostname === "instagram.com" || url.hostname.endsWith(".instagram.com")) instagramRequests++;
      });
      await storefront.goto(publicOrigin + "/veiculos/?search=Vers%C3%A3o+preservada");
      await storefront.locator('a[href="/veiculos/ui-car/"]').click();
      await storefront.waitForURL(publicDetail);
      await storefront.getByRole("heading", { name: "Especificações" }).waitFor();
      await storefront.getByText(/125\.500,50/).waitFor();
      await storefront.waitForFunction(() => document.querySelector("[data-photo]")?.naturalWidth > 0);
      assert.equal(requestedAssets.some((path) => path.startsWith("/media/veiculos/") && /\/main\/?$/.test(path)), false);
      const orderedPhotos = await storefront.locator("[data-medium]").evaluateAll((links) => links.map((link) => new URL(link.href).pathname));
      assert.deepEqual(orderedPhotos.map((path) => path.split("/").slice(-2).join("/")),
        published.images.map(({ src }) => new URL(src, publicOrigin).pathname.split("/").slice(-2).join("/")));
      const initial = await storefront.locator("[data-photo]").getAttribute("src");
      await storefront.locator("[data-gallery]").focus();
      await storefront.keyboard.press("ArrowRight");
      assert.match(await storefront.locator("[data-count]").textContent(), /^2 de 2$/);
      await storefront.keyboard.press("ArrowLeft");
      assert.match(await storefront.locator("[data-count]").textContent(), /^1 de 2$/);
      await storefront.getByRole("button", { name: "Próxima foto" }).click();
      assert.notEqual(await storefront.locator("[data-photo]").getAttribute("src"), initial);
      await storefront.getByRole("link", { name: "Ampliar foto" }).click();
      await storefront.getByRole("dialog", { name: "Foto ampliada" }).waitFor();
      await storefront.waitForFunction(() => document.querySelector("[data-large]")?.naturalWidth > 0);
      assert.equal(requestedAssets.filter((path) => path.startsWith("/media/veiculos/") && /\/main\/?$/.test(path)).length, 1);
      await storefront.keyboard.press("Escape");
      const vehicleWhatsApp = await storefront.locator('a[href^="https://wa.me/"]').filter({ hasText: "Consultar pelo WhatsApp" }).getAttribute("href");
      assert.match(vehicleWhatsApp ?? "", /^https:\/\/wa\.me\/5511999990000\?text=/);
      const vehicleMessage = new URL(vehicleWhatsApp).searchParams.get("text") ?? "";
      assert.match(vehicleMessage, /disponível/);
      assert.match(vehicleMessage, /ui-car/);
      const externalRequests = [];
      storefront.on("request", (request) => { if (new URL(request.url()).hostname === "wa.me") externalRequests.push(request.url()); });
      await storefront.getByLabel("Nome", { exact: true }).fill("Visitante de teste");
      await storefront.getByLabel(/WhatsApp ou telefone/).fill("+55 11 98888-1234");
      await storefront.getByLabel("E-mail (opcional)").fill("visitante@example.test");
      await storefront.getByLabel("Mensagem (opcional)").fill("Consulta de teste sobre o veículo.");
      await storefront.getByLabel(/Autorizo o uso dos meus dados/).check();
      await storefront.getByRole("button", { name: "Enviar solicitação" }).click();
      await storefront.getByText("Solicitação enviada. A equipe poderá entrar em contato pelos dados informados.").waitFor();
      assert.deepEqual(externalRequests, [], "A submissão não deve abrir chamadas à WhatsApp.");
      await screenshot(storefront, "formulario-interesse-publico");
      await page.goto(origin + "/automotive/leads");
      await heading(page, "Interessados");
      await page.getByRole("link", { name: "Visitante de teste", exact: true }).click();
      await heading(page, "Visitante de teste");
      await page.getByText(/Marca UI teste Modelo UI teste Versão preservada no diálogo/).waitFor();
      await page.getByLabel(/Situação/).selectOption("in_progress");
      await label(page, "Observações internas").fill("Retorno iniciado no fluxo automatizado.");
      await activate(page, "Salvar atendimento");
      await text(page, "Solicitação atualizada.");
      assert.equal(await page.locator('textarea[maxlength="4000"]').inputValue(), "Retorno iniciado no fluxo automatizado.");
      for (const width of [375, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Lead ${width}px`);
        await screenshot(page, `interessado-${width}`);
      }
      await page.goto(car);
      const socialPanel = page.locator("section.stock-section").filter({ has: page.getByRole("heading", { name: "Publicações do Instagram" }) });
      const socialResponses = [];
      page.on("response", (response) => {
        if (new URL(response.url()).pathname.includes("/social-links")) socialResponses.push({ status: response.status(), url: response.url() });
      });
      await label(page, "URL do Instagram").fill("https://www.instagram.com/reel/Browser-Reel-01/");
      await label(page, "Título opcional").fill("Reel de teste");
      await socialPanel.getByRole("button", { name: "Adicionar link" }).click();
      try { await socialPanel.getByRole("link", { name: "Abrir link" }).waitFor({ timeout: 8000 }); }
      catch { throw Error(`Link social não foi exibido: ${JSON.stringify({ socialResponses, panel: await socialPanel.innerText() })}`); }
      await label(page, "URL do Instagram").fill("https://instagram.com/p/Browser-Post-02?utm_source=test");
      await label(page, "Título opcional").fill("Publicação de teste");
      await socialPanel.getByRole("button", { name: "Adicionar link" }).click();
      await socialPanel.getByRole("link", { name: "Abrir link" }).nth(1).waitFor();
      const socialRows = socialPanel.locator("ol > li");
      await socialRows.nth(1).getByRole("button", { name: "Mover para cima" }).click();
      await page.waitForFunction(() => {
        const panel = [...document.querySelectorAll("section.stock-section")].find((section) => section.querySelector("h2")?.textContent === "Publicações do Instagram");
        return panel?.querySelector("ol > li:first-child a[href*='/p/Browser-Post-02']");
      });
      await socialRows.nth(0).getByRole("button", { name: "Editar" }).click();
      await label(page, "Título opcional").fill("Título editado");
      await socialPanel.getByRole("button", { name: "Salvar link" }).click();
      await socialPanel.getByText("Título editado").waitFor();
      await storefront.goto(publicDetail);
      const publicSocialLinks = storefront.locator(".social-links a");
      await publicSocialLinks.first().waitFor();
      assert.deepEqual(await publicSocialLinks.evaluateAll((links) => links.map((link) => link.textContent?.trim())),
        ["Título editado", "Reel de teste"]);
      assert.equal(instagramRequests, 0);
      const socialShots = process.env.STOREFRONT_SCREENSHOT_DIR;
      if (socialShots) await mkdir(socialShots, { recursive: true });
      for (const width of [375, 768, 1024, 1440]) {
        await storefront.setViewportSize({ width, height: 900 });
        assert.ok(await storefront.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `social detail ${width}px`);
        if (socialShots) await storefront.screenshot({ path: join(socialShots, `detalhe-instagram-${width}.png`), fullPage: true, animations: "disabled" });
      }
      await socialRows.nth(1).getByRole("button", { name: "Remover" }).click();
      await page.waitForFunction(() => {
        const panel = [...document.querySelectorAll("section.stock-section")].find((section) => section.querySelector("h2")?.textContent === "Publicações do Instagram");
        return panel?.querySelectorAll("ol > li").length === 1;
      });
      await storefront.reload();
      assert.equal(await storefront.locator(".social-links a").count(), 1);
      await page.goto(car + "/edit");
      await label(page, "Preço (R$)").fill("126.250,75");
      await label(page, "Destacar na página inicial").check();
      await activate(page, "Salvar alterações");
      await page.waitForURL(car);
      await storefront.reload();
      await storefront.getByText(/126\.250,75/).waitFor();
      await storefront.goto(publicOrigin + "/");
      await storefront.locator('a[href="/veiculos/ui-car/"]').waitFor();
    }
    await cards.first().getByRole("button", { name: "Remover", exact: true }).click();
    assert.ok(await page.getByRole("button", { name: "Confirmar remoção" }).isDisabled());
    await page.getByRole("dialog", { name: "Remover foto?" }).getByRole("button", { name: "Cancelar" }).click();
    await cards.last().getByRole("button", { name: "Definir capa" }).click();
    await cards.last().getByText("Capa", { exact: true }).waitFor();
    if (storefront) {
      await storefront.goto(publicDetail);
      const reorderedCover = (await (await fetch(publicUrl)).json()).cover;
      await storefront.waitForFunction((photoId) => document.querySelector("[data-photo]")?.src.includes(photoId), reorderedCover.id);
    }
    const orderBeforePublicReorder = await cards.locator("img").evaluateAll((nodes) => nodes.map((node) => node.src));
    await cards.first().getByRole("button", { name: "Descer" }).click();
    await page.waitForFunction((url) => document.querySelector(".stock-photo-grid img")?.src === url, orderBeforePublicReorder[1]);
    if (storefront) {
      const reordered = await (await fetch(publicUrl)).json();
      await storefront.goto(publicDetail);
      const visibleOrder = await storefront.locator("[data-medium]").evaluateAll((links) =>
        links.map((link) => new URL(link.href).pathname.split("/").slice(-2).join("/")));
      assert.deepEqual(visibleOrder, reordered.images.map(({ src }) => new URL(src, publicOrigin).pathname.split("/").slice(-2).join("/")));
    }

    await confirm(page, "Marcar como reservado");
    if (storefront) {
      await storefront.goto(publicDetail);
      await storefront.getByText("Reservado", { exact: true }).waitFor();
      const reservedLink = await storefront.locator('a[href^="https://wa.me/"]').filter({ hasText: "Consultar situação no WhatsApp" }).getAttribute("href");
      assert.match(new URL(reservedLink).searchParams.get("text") ?? "", /reservado.*confirmar a situação atual, sem presumir disponibilidade/s);
      const shots = process.env.STOREFRONT_SCREENSHOT_DIR;
      if (shots) await mkdir(shots, { recursive: true });
      for (const width of [375, 768, 1024, 1440]) {
        await storefront.setViewportSize({ width, height: 900 });
        for (const [name, path] of [["homepage", "/"], ["catalogo", "/veiculos/"], ["detalhe", "/veiculos/ui-car/"]]) {
          await storefront.goto(publicOrigin + path);
          await storefront.evaluate(async () => {
            await document.fonts.ready;
            await Promise.all([...document.images].filter((image) => image.hasAttribute("src")).map((image) => {
              image.loading = "eager";
              return image.decode();
            }));
          });
          assert.ok(await storefront.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} ${width}px`);
          if (shots) await storefront.screenshot({ path: join(shots, `${name}-${width}.png`), fullPage: true, animations: "disabled" });
        }
      }
    }
    await confirm(page, "Voltar a disponível");
    await activate(page, "Marcar como vendido");
    await screenshot(page, "confirmacao-venda");
    await page.getByRole("dialog").getByRole("button", { name: "Confirmar" }).click();
    await text(page, "Alteração salva.");
    assert.equal((await (await fetch(publicUrl)).json()).status, "sold");
    assert.equal((await fetch(publicMedia)).status, 200);
    if (storefront) {
      assert.equal((await storefront.goto(publicDetail)).status(), 200);
      await storefront.getByText("Vendido", { exact: true }).waitFor();
      const soldLink = await storefront.locator('a[href^="https://wa.me/"]').filter({ hasText: "Consultar veículos semelhantes no WhatsApp" }).getAttribute("href");
      assert.match(new URL(soldLink).searchParams.get("text") ?? "", /veículos semelhantes/);
    }
    await confirm(page, "Ocultar publicação");
    assert.equal((await fetch(publicMedia)).status, 404);
    if (storefront) {
      assert.equal((await storefront.goto(publicDetail)).status(), 404);
      await storefront.goto(publicOrigin + "/veiculos/");
      assert.equal(await storefront.locator('a[href="/veiculos/ui-car/"]').count(), 0);
      assert.equal((await storefront.request.get(publicOrigin + `/media/veiculos/${new URL(publicMedia).pathname.split("/")[4]}/${published.cover.id}/main`)).status(), 404);
      await storefront.close();
    }
    const readOnly = await newSession(readerEmail, org, true);
    await readOnly.goto(car);
    assert.equal(await readOnly.getByRole("button", { name: "Corrigir venda" }).count(), 0);
    await readOnly.goto(car + "/edit");
    await heading(readOnly, "Acesso negado");
    await readOnly.goto(origin + "/automotive/catalog/brands");
    assert.equal(await readOnly.getByRole("button", { name: "Cadastrar marca" }).count(), 0);
    await activate(page, "Corrigir venda");
    await page.getByRole("dialog").getByLabel("Justificativa").fill("Motivo registrado em teste");
    await page.getByRole("dialog").getByRole("button", { name: "Confirmar" }).click();
    await text(page, "Justificativa: Motivo registrado em teste");
    if (directory) await page.locator("section").filter({ has: page.getByRole("heading", { name: "Histórico", exact: true }) })
      .screenshot({ path: join(directory, "historico.png"), animations: "disabled" });
    await confirm(page, "Arquivar veículo");
    await text(page, "Arquivado");
    assert.equal(await page.getByRole("link", { name: "Editar veículo" }).count(), 0);

    await page.goto(create);
    await label(page, "Categoria").selectOption("motorcycle");
    assert.equal(await label(page, "Portas").count(), 0);
    assert.equal(await label(page, "Carroceria").count(), 0);
    await label(page, "Combustível").selectOption("electric");
    await text(page, "Cilindrada é opcional para motocicletas elétricas.");
    await label(page, "Código de estoque").fill("UI-MOTO-ELETRICA");
    await screenshot(page, "formulario-moto");
    await page.setViewportSize({ width: 375, height: 960 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await screenshot(page, "formulario-moto-375");
    await page.setViewportSize({ width: 1440, height: 960 });
    await activate(page, "Salvar rascunho");
    await heading(page, "Veículo sem identificação");
    await page.goto(create);
    await label(page, "Categoria").selectOption("motorcycle");
    await label(page, "Combustível").selectOption("gasoline");
    await label(page, "Cilindrada (cm³)").fill("160");
    await activate(page, "Salvar rascunho");
    await heading(page, "Veículo sem identificação");
    await page.goto(create);
    await label(page, "Categoria").selectOption("other");
    await activate(page, "Salvar rascunho");
    await heading(page, "Veículo sem identificação");

    await page.goto(origin + "/automotive/catalog/brands");
    await heading(page, "Marcas");
    await screenshot(page, "catalogo-marcas");
    await activate(page, "Cadastrar marca");
    await page.getByRole("dialog").getByLabel("Nome").fill("Marca UI teste");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
    await page.getByRole("dialog").getByRole("alert").waitFor();
    await page.getByRole("dialog").getByRole("button", { name: "Cancelar" }).click();
    const item = page.locator("li").filter({ hasText: "Marca UI teste" });
    await item.getByRole("button", { name: "Desativar" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirmar" }).click();
    await item.getByText("Inativo").waitFor();
    await page.goto(car);
    await heading(page, "Marca UI teste Modelo UI teste Versão preservada no diálogo");

    await page.getByLabel("Organização ativa").selectOption(secondOrg);
    await page.getByRole("alert").getByText("Registro não encontrado nesta organização.").waitFor();
    const forged = await page.evaluate(async (firstOrg) =>
      (await fetch(`/admin/automotive/${firstOrg}/vehicles`)).status, org);
    assert.equal(forged, 403);
    const csrf = await page.evaluate(async (target) => (await fetch(`/admin/automotive/${target}/vehicles`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}",
    })).status, secondOrg);
    assert.equal(csrf, 403);

    await revoke();
    await readOnly.clock.fastForward(31_000);
    await emailSelector(readOnly).waitFor();
    const cookies = await collaborator.context().cookies(origin);
    const authCookie = cookies.find(({ name }) => name === "platform_admin_auth_session");
    assert.ok(authCookie?.value, "Sessão descartável ausente.");
    await expire(authCookie.value);
    await collaborator.clock.fastForward(31_000);
    await emailSelector(collaborator).waitFor();
    assert.deepEqual(errorMessages, []);
    console.info("Chromium estoque: formulário, catálogo, histórico, revisões, isolamento e quatro larguras verificados.");
  } finally {
    await browser.close();
    if (vite.exitCode === null && vite.signalCode === null) {
      const stopped = once(vite, "exit"); vite.kill("SIGTERM"); await stopped;
    }
  }
}

export async function verifyPublicCategory(origin, slug, category, displacement) {
  const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
  const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: "reduce" });
    const response = await page.goto(`${origin}/veiculos/${slug}/`);
    assert.equal(response?.status(), 200);
    await page.getByText(category, { exact: true }).first().waitFor();
    await page.getByText("Vendido", { exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector("[data-photo]")?.naturalWidth > 0);
    assert.equal(await page.getByText("Portas", { exact: true }).count(), 0);
    assert.equal(await page.getByText("Cilindrada", { exact: true }).count(), displacement ? 1 : 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const folder = process.env.STOREFRONT_SCREENSHOT_DIR;
    if (folder) {
      await mkdir(folder, { recursive: true });
      await page.screenshot({ path: join(folder, `${slug}-375.png`), fullPage: true, animations: "disabled" });
    }
  } finally {
    await browser.close();
  }
}
