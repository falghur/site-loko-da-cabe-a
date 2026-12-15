import assert from "node:assert/strict";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { once } from "node:events";
import { chromium } from "playwright";
import { dev } from "astro";

// Apenas fixtures efêmeras em loopback. Nenhuma gravação comercial.
const organization = randomUUID();
const photo = readFileSync("public/images/hero-city-atmosphere.webp");
const vehicles = ["available", "reserved", "sold"].map((status, index) => {
  const id = randomUUID();
  const images = [1, 2].map(n => ({
    src: `/public/automotive/vehicles/${id}/photos/${randomUUID()}/main?organization=${organization}`,
    alt: `Teste ${index} foto ${n}`, width: 1440, height: 1920, cover: n === 1,
  }));
  return {
    demonstration: false, slug: "teste-" + index, category: "car", brand: "Teste", model: String(index),
    version: "Fixture " + index, manufactureYear: 2020, modelYear: 2021, mileage: index,
    color: "Teste", fuel: "gasoline", transmission: "manual", engine: null, bodyType: null,
    doors: null, displacementCc: null, price: 100 * (index + 1), description: "Fixture para teste",
    status, featured: true, features: [], cover: images[0], images,
  };
});
let count = 3;
const api = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const path = url.pathname;
  const page = Number(url.searchParams.get("page") || 1);
  const json = value => res.end(JSON.stringify(value));
  if (req.method !== "GET") return res.writeHead(405).end();
  if (path.includes("/photos/")) return res.writeHead(200, {"Content-Type":"image/webp"}).end(photo);
  if (path.endsWith("/vehicles")) {
    const last = url.searchParams.get("search") === "Teste" ? 18 : 2;
    return json({items: page <= last ? vehicles.slice(0,count) : [], page, pageSize:12, hasMore:page < last});
  }
  if (path.endsWith("/arrivals")) return json({items:[{
    id:organization,title:"Teste de chegada",category:null,brand:null,model:null,modelYear:null,
    mileage:null,description:null,expectedOn:null,priceCents:null,featured:true,photos:[],videos:[],
  }]});
  if (path.endsWith("/videos")) return json({items:Array.from({length:url.searchParams.has("category") ? 13 : 1}, () => ({
    id:organization,sourceType:"instagram",externalUrl:"https://example.invalid/test",embedUrl:null,
    title:"Teste de vídeo",description:null,category:"vehicles",featured:true,displayOrder:1,
    width:null,height:null,posterAlt:null,posterUrl:null,playbackUrl:null,
  }))});
  if (path.endsWith("/brands")) return json(["Teste"]);
  if (path.includes("/vehicles/")) return json(vehicles.find(v => path.endsWith("/" + v.slug)));
  if (path.endsWith("/visits/settings")) return json({enabled:true,weekdays:[1,2,3,4,5],openingTime:"09:00",closingTime:"17:00",durationMinutes:30,noticeHours:24,advanceDays:15,blockedDates:[],timezone:"America/Sao_Paulo"});
  if (path.endsWith("/settings")) return json({settings:{commercialName:"Teste local",whatsappNumber:null,telephone:null,email:null,address:null,businessHours:"",instagramProfile:null,whatsappTemplate:null,interestEnabled:true}});
  return json({items:[]});
});
api.listen(0,"127.0.0.1");
await once(api,"listening");
process.env.AUTOMOTIVE_PUBLIC_ORGANIZATION_ID = organization;
process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN = "http://127.0.0.1:" + api.address().port;
let server, browser;
try {
  server = await dev({server:{host:"127.0.0.1",port:4349},devToolbar:{enabled:false},logLevel:"error"});
  const base = "http://127.0.0.1:" + server.address.port + "/";
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  const app = await browser.newPage({viewport:{width:1920,height:1080}});
  await app.goto(base);
  await app.waitForFunction(() => !!navigator.serviceWorker?.controller);
  const installSession = await app.context().newCDPSession(app);
  await installSession.send("Page.enable");
  assert.deepEqual((await installSession.send("Page.getInstallabilityErrors")).installabilityErrors,[]);
  assert.equal(await app.locator(".grouped-header-bar").evaluate(el => el.offsetWidth),1824);
  const cached = await app.evaluate(async () => {
    const cache = await caches.open("guara-motors-offline-v2");
    return (await cache.keys()).map(request => new URL(request.url).pathname).sort();
  });
  assert.deepEqual(cached,["/icons/guara-192.png","/icons/guara-512.png","/manifest.webmanifest","/offline.html"]);
  const originTime = await app.evaluate(() => performance.timeOrigin);
  await app.locator(".market-theme-toggle").click();
  await app.locator('header a[href="/radar/"]:visible').first().click();
  await app.locator("#radar-form").waitFor();
  assert.equal(await app.locator("html").getAttribute("data-public-theme"),"dark");
  assert.equal(await app.locator(".radar-content").evaluate(el => el.offsetWidth),1824);
  await app.goBack();
  await app.locator(".showroom").waitFor();
  assert.equal(await app.evaluate(() => performance.timeOrigin),originTime);
  await app.context().setOffline(true);
  await app.goto(base + "veiculos/");
  await app.getByRole("heading",{name:"Sem conexão"}).waitFor();
  await app.context().setOffline(false);
  await app.getByRole("button",{name:"Tentar novamente"}).click();
  await app.locator(".market-results").waitFor();
  assert.equal(app.url(),base + "veiculos/");
  await app.context().close();
  const page = await browser.newPage({hasTouch:true});
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", route => route.request().method() === "GET" ? route.continue() : route.abort());
  const legacy = await page.goto(base + "laboratorio/stitch/veiculos/?page=2");
  assert.equal(legacy.status(), 404);
  const go = async path => {
    const response = await page.goto(base + path);
    assert.equal(response.status(),200);
    assert.equal(await page.locator("body.stitch").count(),1);
    assert.equal(await page.locator('a[href*="/laboratorio/"],form[action*="/laboratorio/"]').count(),0);
    assert.match(await page.locator('meta[name="robots"]').getAttribute("content"),/noindex/);
  };
  await go("");
  assert.equal(await page.locator('header a[href*="/radar/"] svg').count(),0);
  await page.locator(".stock-actions").getByRole("button",{name:"Busca rápida",exact:true}).click();
  assert.ok(await page.locator('dialog[open] [name=search]').isVisible());
  await page.keyboard.press("Escape");
  await page.locator(".stitch-search-button").evaluate(button=>button.blur());
  await page.mouse.move(0,0);
  await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  const hero = page.locator(".showroom");
  await hero.waitFor();
  const check = async i => {
    await hero.locator("h1").filter({hasText:String(i)}).waitFor();
    assert.equal(await hero.locator("figure[aria-hidden=false] img").getAttribute("alt"), "Teste " + i + " foto 1");
    assert.match(await hero.locator(".show-actions a").first().getAttribute("href"),new RegExp("teste-" + i + "/$"));
    assert.match(await hero.locator("strong").innerText(),new RegExp((i+1)+",00"));
  };
  const centered = await hero.locator(".show-controls > div").evaluate(strip => {
    const first = strip.firstElementChild.getBoundingClientRect();
    const last = strip.lastElementChild.getBoundingClientRect();
    const image = document.querySelector(".show-viewport").getBoundingClientRect();
    return Math.abs((first.left + last.right) - (image.left + image.right)) < 2;
  });
  assert.ok(centered);
  await check(0);
  await check(1);
  await hero.locator('[aria-label="Pausar"]').click();
  await page.mouse.move(0,0);
  await page.evaluate(()=>document.activeElement.blur());
  await page.waitForTimeout(6200);
  await check(1);
  await hero.locator('[aria-label="Próximo"]').click();
  await check(0);
  await page.keyboard.press("ArrowLeft");
  await check(1);
  await hero.locator('[aria-label="Teste 0"]').click();
  await check(0);
  await hero.locator('[aria-label="Reproduzir"]').click();
  await page.mouse.move(0,0);
  await page.evaluate(()=>document.activeElement.blur());
  await check(1);
  console.log("Showroom sincronizado, pausa, teclado, miniaturas e retomada OK");
  await page.setViewportSize({width:390,height:844});
  await page.waitForTimeout(700);
  const cdp = await page.context().newCDPSession(page);
  const swipe = async target => {
    await target.scrollIntoViewIfNeeded();
    const box = await target.boundingBox();
    assert.ok(box);
    for (let i=0; i<=8; i++) {
      const x = box.x + box.width * (.78 - .07 * i);
      const y = box.y + box.height / 2;
      await cdp.send("Input.dispatchTouchEvent", {type:i ? "touchMove" : "touchStart",touchPoints:[{x,y}]});
      await page.waitForTimeout(20);
    }
    await cdp.send("Input.dispatchTouchEvent", {type:"touchEnd",touchPoints:[]});
  };
  await swipe(hero.locator(".show-viewport"));
  await check(0);
  await hero.locator('[aria-label="Teste 1"]').click();
  await check(1);
  await hero.locator(".show-actions a").first().click();
  await page.locator(".detail-actions [aria-haspopup]").click();
  const message = page.locator('dialog[open] [name=message]');
  assert.match(await message.inputValue(),/Teste 1 Fixture 1.*reserva/);
  await message.fill("Teste editado");
  await page.keyboard.press("Escape");
  await page.locator(".detail-actions [aria-haspopup]").click();
  assert.equal(await message.inputValue(),"Teste editado");
  assert.equal(await page.locator('dialog[open] [name=vehicleSlug]').inputValue(),"teste-1");
  await page.keyboard.press("Escape");
  await page.locator("[data-enlarge]").click();
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.locator("[data-large]").getAttribute("alt"),"Teste 1 foto 2");
  await swipe(page.locator("[data-dialog]"));
  assert.equal(await page.locator("[data-large]").getAttribute("alt"),"Teste 1 foto 1");
  await page.locator('[data-modal-step="1"]').click();
  assert.equal(await page.locator("[data-large]").getAttribute("alt"),"Teste 1 foto 2");
  await page.mouse.move(100,400);
  await page.mouse.down();
  await page.mouse.move(290,400,{steps:8});
  await page.mouse.up();
  assert.equal(await page.locator("[data-large]").getAttribute("alt"),"Teste 1 foto 1");
  await page.locator("[data-close]").click();
  await page.locator("[data-dialog]").waitFor({state:"hidden"});
  assert.equal(await page.locator(".detail-price .vehicle-status").count(),1);
  await page.locator(".detail-actions").getByRole("link",{name:"Solicitar visita"}).click();
  await page.locator("[data-visit-form]").waitFor();
  assert.equal(await page.locator("[name=vehicleSlug]").inputValue(),"teste-1");
  assert.equal(await page.locator("[name=purpose]").inputValue(),"vehicle");
  assert.match(await page.locator("[name=observations]").inputValue(),/Teste 1 Fixture 1/);
  assert.equal(await page.locator("[name=privacyAccepted]").isChecked(),false);
  await page.setViewportSize({width:1440,height:900});
  await go("veiculos/");
  assert.equal(await page.locator(".vehicle-card .vehicle-price-row .vehicle-status").count(),3);
  const start = await page.evaluate(() => performance.timeOrigin);
  await page.locator("#inventory-filters input[name=search]").fill("Teste");
  await page.getByText("Aplicar filtros").click();
  await page.locator(".filter-chips a").first().waitFor();
  await page.locator("select[name=sort]").selectOption("price-desc");
  await page.waitForURL("**/*sort=price-desc*");
  await page.locator("select[name=pageSize]").selectOption("24");
  await page.waitForURL("**/*pageSize=24*");
  await page.getByRole("link",{name:"Lista",exact:true}).click();
  await page.locator('.market-grid[data-view="list"]').waitFor();
  assert.equal(new URL(page.url()).searchParams.get("sort"),"price-desc");
  await page.getByText("Próxima página").click();
  await page.waitForURL("**/*page=2*");
  assert.equal(new URL(page.url()).searchParams.get("page"),"2");
  await page.getByRole("link",{name:"Página 18",exact:true}).click();
  await page.waitForURL("**/*page=18*");
  assert.equal(new URL(page.url()).searchParams.get("page"),"18");
  assert.equal(new URL(page.url()).searchParams.get("pageSize"),"24");
  assert.equal(new URL(page.url()).searchParams.get("view"),"list");
  assert.equal(new URL(page.url()).searchParams.get("search"),"Teste");
  assert.equal(await page.evaluate(() => performance.timeOrigin),start);
  await page.goBack();
  await page.waitForURL("**/*page=2*");
  await page.locator("#inventory-filters input[name=search]").waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate(() => performance.timeOrigin),start);
  await go("veiculos/?search=Teste&page=5");
  assert.deepEqual(await page.locator(".stitch-page-picker a").allTextContents(),["1","4","5","6","18"]);
  assert.equal(await page.locator(".stitch-page-picker span").count(),2);
  console.log("Galeria, filtros, busca, ordenação e paginação OK");
  await go("videos/");
  await page.locator('.video-filters [href*="category=vehicles"]').click();
  await page.waitForURL("**/*category=vehicles*");
  await page.getByRole("link",{name:"Página 2",exact:true}).click();
  await page.waitForURL("**/*page=2*");
  assert.equal(new URL(page.url()).searchParams.get("page"),"2");
  assert.equal(await page.locator(".video-card").count(),1);
  assert.equal(new URL(page.url()).searchParams.get("category"),"vehicles");
  await go("o-que-vem-por-ai/");
  assert.equal(await page.locator(".market-arrival-status").innerText(),"Em breve");
  await page.locator(".arrival-content button[aria-haspopup]").click();
  assert.match(await message.inputValue(),/Teste de chegada/);
  assert.equal(await page.locator("dialog[open] input[name=upcomingArrivalId]").inputValue(),organization);
  await page.getByRole("button",{name:"Fechar",exact:true}).click();
  await page.locator(".arrival-content a[href*='chegada=']").click();
  await page.waitForURL("**/*chegada=*");
  assert.equal(await page.locator('input[name="upcomingArrivalId"]').inputValue(),organization);
  assert.equal(await page.locator("[name=purpose]").inputValue(),"vehicle");
  assert.match(await page.locator("[name=observations]").inputValue(),/Teste de chegada/);
  assert.equal(await page.locator("[name=privacyAccepted]").isChecked(),false);
  await go("veiculos/teste-2/#interesse");
  await message.waitFor();
  assert.match(await message.inputValue(),/semelhantes ao Teste 2/);
  await go("contato/");
  assert.equal(await page.locator("[name=message]").inputValue(),"");
  await go("agendar-visita/?chegada=invalida");
  assert.equal(await page.locator("[name=observations]").inputValue(),"");
  assert.equal(await page.locator("[name=purpose]").inputValue(),"store");
  if (process.env.STITCH_CAPTURES) {
    const folder = process.env.STITCH_CAPTURES;
    for (const path of ["", "veiculos/", "veiculos/teste-0/", "radar/", "contato/", "videos/", "o-que-vem-por-ai/", "agendar-visita/", "sobre/", "privacidade/"]) {
      await go(path);
      await page.evaluate(() => document.fonts.ready);
      const name = path.split("/").filter(Boolean).pop() || "home";
      for (const theme of ["light","dark"]) {
        await page.evaluate(mode => document.documentElement.dataset.publicTheme = mode,theme);
        for (const width of [1920,1440,1280,1024,768,430,390,360]) {
          await page.setViewportSize({width,height:900});
          await page.emulateMedia({reducedMotion:width === 390 || width === 1280 ? "reduce" : "no-preference"});
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => resolve())));
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
          if (overflow) errors.push([name,theme,width,overflow]);
          if ([1440,390].includes(width)) await page.screenshot({
            path:folder + "/" + name + "-" + width + "-" + theme + ".png", fullPage:true, animations:"disabled",
          });
        }
      }
      console.log("Capturas de teste",name);
    }
  }
  await page.setViewportSize({width:360,height:800});
  await page.emulateMedia({reducedMotion:"reduce"});
  for (const [path,selector] of [["radar/","#radar-form"],["agendar-visita/","[data-visit-form]"],["contato/","[data-interest-form]"]]) {
    await go(path);
    assert.ok(await page.locator(selector).isVisible());
    assert.equal(await page.locator(selector).evaluate(form => form.checkValidity()),false);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360);
  }
  let simulatedPosts = 0;
  await page.route("**/api/public/automotive/**", async route => {
    assert.equal(route.request().method(),"POST");
    const payload = route.request().postDataJSON();
    assert.ok(payload.consent || payload.privacyAccepted);
    simulatedPosts++;
    if (simulatedPosts % 2) return route.fulfill({status:422,json:{erro:"Erro de teste"}});
    return route.fulfill({json:{matches:[],token:randomUUID(),verificationAvailable:false}});
  });
  for (const [path,selector] of [["contato/","[data-interest-form]"],["agendar-visita/","[data-visit-form]"],["radar/","#radar-form"]]) {
    await go(path);
    const form = page.locator(selector);
    await form.locator("[name=name]").fill("Teste local");
    await form.locator("[name=phone]").fill("00000000000");
    if (path === "agendar-visita/") {
      const date = form.locator("[name=visitDate]");
      const time = form.locator("[name=desiredAt]");
      const start = Date.parse(await date.getAttribute("min"));
      for (let i=1; i<=7 && await time.isDisabled(); i++)
        await date.fill(new Date(start + i * 86400000).toISOString().slice(0,10));
      await time.selectOption({index:1});
    }
    if (path === "radar/") {
      await form.locator("[name=category]").selectOption("car");
      await form.locator("[name=model]").fill("Teste");
    }
    await form.locator("input[type=checkbox]").check();
    for (const kind of ["error","success"]) {
      await form.locator("button[type=submit]").click();
      await page.locator('[data-kind="' + kind + '"]').first().waitFor();
    }
  }
  assert.equal(simulatedPosts,6);
  await page.locator(".grouped-mobile summary").click();
  assert.ok(await page.locator("#grouped-mobile-links").isVisible());
  await go("");
  await hero.locator("button[aria-pressed=true]").waitFor();
  await page.waitForTimeout(6400);
  await check(0);
  await page.emulateMedia({reducedMotion:"no-preference"});
  await hero.hover();
  await page.waitForTimeout(6300);
  await check(0);
  await hero.locator('[aria-label="Anterior"]').focus();
  await page.mouse.move(0,0);
  await page.waitForTimeout(6300);
  await check(0);
  console.log("Movimento reduzido, foco e hover OK");
  count = 1;
  vehicles[0].model = "Teste de conteúdo extenso ".repeat(4) + "0";
  vehicles[0].cover.src = "/sem-fotografia";
  await go("");
  assert.ok(await hero.getByText("Foto indisponível").isVisible());
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),360);
  await go("");
  assert.equal(await hero.locator("button").count(),0);
  count = 0;
  await go("");
  assert.equal(await hero.count(),0);
  assert.ok(await page.locator(".market-hero").isVisible());
  assert.deepEqual(errors,[]);
  console.log("Formulários obrigatórios, menu e estados de estoque OK");
} finally {
  await browser?.close();
  await server?.stop();
  api.close();
}
