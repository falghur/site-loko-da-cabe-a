import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { createServer } from "node:http";

const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
const origin = process.env.MARTIAL_ARTS_BROWSER_ORIGIN ?? "http://localhost:4322";
const upstream = process.env.MARTIAL_ARTS_UPSTREAM_ORIGIN ?? "http://martial-arts-web:4322";
const screenshotDir = process.env.MARTIAL_ARTS_SCREENSHOT_DIR;
const finalVisualsOnly = process.env.MARTIAL_ARTS_FINAL_VISUALS_ONLY === "true";
const guestScreenshotsOnly = process.env.MARTIAL_ARTS_GUEST_SCREENSHOTS_ONLY === "true";
const credentials = JSON.parse(await readFile("/workspace/infra/demo-data/credentials.local.json", "utf8"));
const screenshots = [];
const checks = [];
const errors = [];
const apiResponses = [];
let loginCount = 0;
let logoutCount = 0;
let sessionActive = false;

const proxy = createServer(async (request, response) => {
  try {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.delete("connection");
    headers.delete("content-length");
    const result = await fetch(new URL(request.url ?? "/", upstream), {
      method: request.method,
      headers,
      ...(chunks.length ? { body: Buffer.concat(chunks), duplex: "half" } : {}),
      redirect: "manual",
    });
    response.statusCode = result.status;
    for (const [name, value] of result.headers) {
      if (["connection", "keep-alive", "transfer-encoding", "upgrade"].includes(name.toLowerCase()) || name.toLowerCase() === "set-cookie") continue;
      response.setHeader(name, value);
    }
    const cookies = result.headers.getSetCookie?.() ?? [];
    if (cookies.length) response.setHeader("set-cookie", cookies);
    response.end(Buffer.from(await result.arrayBuffer()));
  } catch {
    response.statusCode = 502;
    response.end();
  }
});
await new Promise((resolve, reject) => {
  proxy.once("error", reject);
  proxy.listen(4322, "0.0.0.0", resolve);
});

if (!screenshotDir) throw new Error("MARTIAL_ARTS_SCREENSHOT_DIR is required.");

const sizes = [
  { width: 1440, height: 1000 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
];

const browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
const context = await browser.newContext({ viewport: sizes[0], reducedMotion: "reduce" });
const page = await context.newPage();
page.on("pageerror", error => errors.push(error.message));
page.on("response", response => {
  if (new URL(response.url()).pathname.startsWith("/api/portal/")) {
    apiResponses.push({ path: new URL(response.url()).pathname, status: response.status() });
  }
});

async function capture(name, themes = ["light"], widths = [1440, 768, 390]) {
  await page.addStyleTag({ content: "astro-dev-toolbar, astro-dev-overlay, [data-astro-dev-toolbar] { display:none !important; }" });
  for (const theme of themes) {
    const root = page.locator(".portal-app");
    const html = page.locator("html");
    await page.locator("astro-island:not([ssr]) .portal-theme-toggle").waitFor();
    if (await html.getAttribute("data-portal-theme") !== theme) await page.locator(".portal-theme-toggle").click();
    await page.waitForFunction(expected => document.documentElement.dataset.portalTheme === expected, theme);
    for (const width of widths) {
      const viewport = sizes.find(size => size.width === width);
      assert.ok(viewport, `Unknown viewport width ${width}`);
      await page.setViewportSize(viewport);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const metrics = await page.evaluate(() => ({
        viewport: window.innerWidth,
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        mobileNav: getComputedStyle(document.querySelector(".portal-mobile-nav") ?? document.body).display,
        desktopNav: getComputedStyle(document.querySelector(".portal-desktop-nav") ?? document.body).display,
      }));
      assert.ok(metrics.document <= metrics.viewport, `${name} ${width}px horizontal document overflow (${metrics.document}px)`);
      assert.ok(metrics.body <= metrics.viewport, `${name} ${width}px horizontal body overflow (${metrics.body}px)`);
      if (width <= 760 && await root.count()) assert.equal(metrics.mobileNav, "grid", `${name} mobile navigation is not visible`);
      if (width > 760 && await root.count()) assert.notEqual(metrics.desktopNav, "none", `${name} desktop navigation is not visible`);
      const file = `${screenshotDir}/${name}-${width}-${theme}.png`;
      await page.screenshot({ path: file, animations: "disabled" });
      screenshots.push({ name, width, theme, file: `docs/screenshots/goal17f/${name}-${width}-${theme}.png` });
      checks.push({ name, width, theme, ...metrics });
    }
  }
}

async function login(accountKey) {
  const account = credentials.accounts[accountKey];
  assert.ok(account?.username && account?.password, `Missing local demo account ${accountKey}`);
  await page.goto(`${origin}/portal/login/`, { waitUntil: "domcontentloaded" });
  await page.locator("astro-island:not([ssr]) .portal-theme-toggle").waitFor();
  await page.getByLabel("E-mail ou usuário").fill(account.username);
  await page.locator('input[name="password"]').fill(account.password);
  await page.getByRole("button", { name: "Entrar", exact: true }).click();
  try { await page.waitForURL(url => url.pathname === "/portal/", { timeout: 15000 }); }
  catch (error) {
    const message = await page.locator('[role="alert"]').allTextContents().catch(() => []);
    console.log(JSON.stringify({ status: "login-failed", account: accountKey, path: new URL(page.url()).pathname, messages: message, api: apiResponses.slice(-6) }));
    throw error;
  }
  await page.locator(".portal-app").waitFor();
  loginCount += 1;
  const identity = await page.evaluate(async () => {
    const response = await fetch("/api/portal/auth/me", { cache: "no-store" });
    return { status: response.status, data: await response.json() };
  });
  assert.equal(identity.status, 200, `${accountKey} did not establish an authenticated session`);
  sessionActive = true;
  return account;
}

async function portalGet(path) {
  return page.evaluate(async route => {
    const response = await fetch(route, { credentials: "same-origin", cache: "no-store" });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, `/api/portal/${path}`);
}

async function dependents() {
  const response = await portalGet("dependents");
  assert.equal(response.status, 200, "Authorized dependent list did not load");
  return response.body.dependents;
}

async function openPath(path, heading) {
  const response = await page.goto(`${origin}${path}`, { waitUntil: "domcontentloaded" });
  assert.equal(response?.status(), 200, `${path} did not return HTTP 200`);
  await page.locator(".portal-app").waitFor();
  if (heading) await page.getByRole("heading", { name: heading }).waitFor();
  await page.waitForTimeout(350);
}

async function logout() {
  const result = await page.evaluate(async () => {
    const identity = await (await fetch("/api/portal/auth/me", { cache: "no-store" })).json();
    const response = await fetch("/api/portal/auth/logout", {
      method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "X-CSRF-Token": identity.csrf },
    });
    return response.status;
  });
  assert.equal(result, 204, "Normal portal logout did not revoke the browser session");
  logoutCount += 1;
  sessionActive = false;
}

try {
  const entry = await page.goto(origin + "/portal/");
  assert.equal(new URL(page.url()).pathname, "/portal/login/");
  assert.equal(entry?.request().redirectedFrom()?.url(), origin + "/portal/");
  if (guestScreenshotsOnly) {
    await page.goto(`${origin}/portal/login/`, { waitUntil: "domcontentloaded" });
    const response = await page.evaluate(async () => {
      const result = await fetch(location.href, { cache: "no-store" });
      return { status: result.status, cache: result.headers.get("cache-control") };
    });
    assert.equal(response.status, 200);
    assert.match(response.cache ?? "", /no-store|private/i);
    await capture("login", ["light", "dark"], [1440, 768, 390]);
    assert.deepEqual(errors, [], `Browser reported JavaScript errors: ${errors.join(" | ")}`);
    await writeFile(`${screenshotDir}/guest-visual-validation.json`, JSON.stringify({
      origin, response, checks, screenshots, loginCount, logoutCount, pageErrors: errors,
      note: "Unauthenticated login screen only; no login submission or auth rate-limit counter change.",
    }, null, 2));
    console.log(JSON.stringify({ status: "passed", mode: "guest-visual-only", checks: checks.length, screenshots: screenshots.length, loginAttempts: loginCount }));
  } else {
  await page.goto(`${origin}/portal/login/`, { waitUntil: "domcontentloaded" });
  const loginResponse = await page.evaluate(async () => {
    const response = await fetch(location.href, { cache: "no-store" });
    return { status: response.status, cache: response.headers.get("cache-control") };
  });
  assert.equal(loginResponse.status, 200);
  assert.match(loginResponse.cache ?? "", /no-store|private/i);
  await capture("login", ["light"], [1440, 768, 390]);
  await page.keyboard.press("Tab");
  assert.notEqual(await page.evaluate(() => document.activeElement?.tagName), "BODY", "Login form has no keyboard focus target");
  checks.push({ name: "login-route", status: loginResponse.status, cache: loginResponse.cache, keyboardFocus: true });

  await login("adult-paid");
  const navigationStart = await page.evaluate(() => performance.timeOrigin);
  const paidDependents = await dependents();
  const paidStudent = paidDependents.find(item => item.academicAccess);
  assert.ok(paidStudent, "Paid adult account has no authorized academic profile");
  await page.locator(".portal-overview-grid").waitFor({ timeout: 15000 });
  await capture("student-home", ["light", "dark"], [1440, 768, 390]);
  await page.locator(".portal-more-mobile summary").click();
  const mobileLink = page.locator(".portal-more-mobile a[href='/portal/financeiro/']");
  await mobileLink.waitFor();
  assert.ok(await mobileLink.evaluate(link => {
    const box = link.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= innerHeight &&
      link.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
  }), "O menu Mais deve ficar visível e aceitar toques");
  await page.keyboard.press("Escape");
  assert.equal(await page.locator(".portal-more-mobile").getAttribute("open"), null);
  await page.setViewportSize(sizes[0]);
  assert.ok(await page.locator(".portal-desktop-nav a[aria-current=page]").isVisible());
  const gradeFilter = page.getByLabel("Modalidade da graduação");
  if (await gradeFilter.count()) {
    await gradeFilter.selectOption({ index: 1 });
    const selected = await gradeFilter.locator("option:checked").textContent();
    await page.locator(".portal-journey a").click();
    await page.locator(".portal-grade").waitFor();
    assert.equal(await page.locator(".portal-filter option:checked").first().textContent(), selected);
  }
  await page.locator(".portal-notification-link").click();
  const unread = page.getByRole("switch", {name:"Somente não lidas"});
  await unread.waitFor();
  await unread.focus();
  await page.keyboard.press("Space");
  await page.locator('.portal-unread[aria-checked="true"]').waitFor();
  await unread.click();
  await page.locator('.portal-unread[aria-checked="false"]').waitFor();
  await page.goBack();
  await page.locator(".portal-unread").waitFor({state:"detached"});
  await page.goForward();
  await unread.waitFor();
  assert.equal(await page.evaluate(() => performance.timeOrigin), navigationStart);
  checks.push({name:"portal-navigation-and-unread-switch", reload:false});
  const paidFinance = await portalGet("financial");
  assert.equal(paidFinance.status, 200, "Authorized adult could not load financial overview");
  await openPath("/portal/financeiro/", "Financeiro da família");
  await capture("financial-overview", ["light"], [1440, 768, 390]);
  await capture("financial-overview-dark", ["dark"], [1440, 390]);
  const paidLibrary = await portalGet(`training-library/${encodeURIComponent(paidStudent.id)}`);
  const paidRoutines = await portalGet(`training-routines/${encodeURIComponent(paidStudent.id)}`);
  assert.equal(paidLibrary.status, 200, "Authorized adult training eligibility did not load");
  assert.equal(paidRoutines.status, 200, "Authorized adult routine eligibility did not load");
  await openPath(`/portal/alunos/${encodeURIComponent(paidStudent.id)}/biblioteca/`, "Minha biblioteca");
  await capture("training-library", ["light"], [1440, 768, 390]);
  await capture("training-library-dark", ["dark"], [1440, 390]);
  if (paidRoutines.body.routines?.length) {
    const routine = paidRoutines.body.routines[0];
    await page.getByRole("heading", { name: routine.title }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${screenshotDir}/routine-details-1440-light.png`, animations: "disabled" });
    screenshots.push({ name: "routine-details", width: 1440, theme: "light", file: "docs/screenshots/goal17f/routine-details-1440-light.png" });
    checks.push({ name: "routine-details", status: "available", count: paidRoutines.body.routines.length });
  } else {
    checks.push({ name: "routine-details", status: "no eligible routines in actual local data", available: paidLibrary.body.available });
  }
  await openPath("/portal/notifications/", "Notificações");
  await capture("notification-center", ["light"], [1440, 768, 390]);
  await capture("notification-center-dark", ["dark"], [1440, 390]);

  const paidAcademic = await portalGet(`dependents/${encodeURIComponent(paidStudent.id)}/academic`);
  assert.equal(paidAcademic.status, 200, "Adult academic overview did not load");
  const paidModalityCount = new Set(paidAcademic.body.enrollments.map(item => item.disciplineId)).size;
  assert.ok(paidModalityCount >= 2, `Expected multiple modalities, received ${paidModalityCount}`);
  const pages = [
    ["academic-evolution", "progresso", "Minha evolução"],
    ["attendance-history", "frequencia", "Minha frequência"],
    ["schedule", "horarios", "Meus horários"],
    ["digital-id", "carteirinha", "Minha Carteirinha"],
  ];
  for (const [name, route, heading] of pages) {
    const apiName = route === "progresso" ? "progression" : route === "frequencia" ? "attendance" : route === "horarios" ? "schedule" : "card";
    const result = await portalGet(`dependents/${encodeURIComponent(paidStudent.id)}/${apiName}`);
    assert.equal(result.status, 200, `${name} API was not available to the authorized adult`);
    await openPath(`/portal/alunos/${encodeURIComponent(paidStudent.id)}/${route}/`, heading);
    if (route === "horarios") {
      const heading = page.locator(".calendar-tools h3");
      const month = await heading.textContent();
      await page.getByRole("button", {name:"Próximo mês"}).click();
      assert.notEqual(await heading.textContent(), month);
      await page.getByRole("button", {name:"Mês anterior"}).click();
      assert.equal(await heading.textContent(), month);
      await page.getByRole("button", {name:"Hoje", exact:true}).click();
      assert.equal(await page.locator(".calendar-grid [aria-current=date]").getAttribute("aria-pressed"), "true");
    }
    if (route === "carteirinha") {
      await page.locator(".pass-face canvas").waitFor();
      const cardCode = result.body.cardCode;
      assert.ok(/^(?=.*[A-Z])(?=.*[2-9])[A-HJ-NP-Z2-9]{8}$/.test(cardCode));
      assert.ok(result.body.verificationQr.startsWith("data:image/png;base64,"));
      const validationLink = page.getByRole("link", {name:/Validar carteirinha/});
      assert.ok(await validationLink.isVisible());
      assert.equal(await page.locator(".pass-verify strong").count(), 0);
      await page.getByRole("button", {name:"Ver verso"}).click();
      assert.ok(await validationLink.isVisible());
      const manual = await page.locator(".pass-verify strong").innerText();
      assert.ok(manual === cardCode);
      const visitor = await browser.newPage({viewport:{width:390,height:844}});
      try {
        await visitor.goto(origin + "/carteirinha/");
        await visitor.getByLabel("Código de validação").fill(manual.toLowerCase());
        await visitor.getByRole("button", {name:"Validar carteirinha"}).click();
        const expected = result.body.studentStatus === "active" ? "valid" : "unknown";
        await visitor.locator(`[data-result="${expected}"]`).waitFor();
        if (expected === "valid") {
          const firstName = result.body.name.trim().split(/\s+/)[0];
          assert.ok(await visitor.locator(".pass-holder").innerText() === firstName + " *****");
          if (result.body.name.trim() !== firstName) assert.ok(!(await visitor.content()).includes(result.body.name));
        } else assert.equal(await visitor.locator(".pass-holder").count(), 0);
        assert.ok(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await visitor.goto(origin + "/carteirinha/#" + cardCode);
        await visitor.locator(`[data-result="${expected}"]`).waitFor();
        assert.equal(new URL(visitor.url()).hash, "");
        await visitor.getByLabel("Código de validação").fill("000000");
        await visitor.getByRole("button", {name:"Consultar outro código"}).click();
        await visitor.locator('[data-result="invalid"]').waitFor();
      } finally { await visitor.close(); }
      checks.push({name:"public-card-verification", anonymous:true});
      const download = page.waitForEvent("download");
      await page.getByRole("button", {name:"Gerar PDF"}).click();
      const file = await download;
      assert.equal(file.suggestedFilename(), "carteirinha.pdf");
      const bytes = await readFile(await file.path());
      assert.equal(bytes.subarray(0,8).toString(), "%PDF-1.4");
      const pdfPages = [...bytes.toString("latin1").matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)];
      assert.equal(pdfPages.length, 1 + Math.max(1, Math.ceil(result.body.modalities.length / 3)));
      for (const [,width,height] of pdfPages) {
        assert.ok(Math.abs(Number(width)*25.4/72 - 85.6) < .001);
        assert.ok(Math.abs(Number(height)*25.4/72 - 53.98) < .001);
      }
    }
    await capture(name, ["light"], [1440, 768, 390]);
    if (["academic-evolution", "attendance-history", "digital-id"].includes(name)) await capture(`${name}-dark`, ["dark"], [1440, 390]);
  }
  checks.push({ name: "multiple-modalities", count: paidModalityCount, authorized: true, account: "adult-paid" });
  await logout();

  if (!finalVisualsOnly) {
  await login("both-modalities");
  const multiDependents = await dependents();
  const multiStudent = multiDependents.find(item => item.academicAccess);
  assert.ok(multiStudent, "Multiple-modality account has no academic profile");
  const academic = await portalGet(`dependents/${encodeURIComponent(multiStudent.id)}/academic`);
  assert.equal(academic.status, 200, "Adult academic overview did not load");
  const modalityCount = new Set(academic.body.enrollments.map(item => item.disciplineId)).size;
  assert.ok(modalityCount >= 2, `Expected multiple modalities, received ${modalityCount}`);
  await capture("multiple-modalities-home", ["light"], [1440, 768, 390]);
  const pages = [
    ["academic-evolution", "progresso", "Minha evolução"],
    ["attendance-history", "frequencia", "Minha frequência"],
    ["schedule", "horarios", "Meus horários"],
    ["digital-id", "carteirinha", "Minha Carteirinha"],
  ];
  for (const [name, route, heading] of pages) {
    const apiName = route === "progresso" ? "progression" : route === "frequencia" ? "attendance" : route === "horarios" ? "schedule" : "card";
    const result = await portalGet(`dependents/${encodeURIComponent(multiStudent.id)}/${apiName}`);
    assert.equal(result.status, 200, `${name} API was not available to the authorized adult`);
    await openPath(`/portal/alunos/${encodeURIComponent(multiStudent.id)}/${route}/`, heading);
    await capture(name, ["light"], [1440, 768, 390]);
    if (["academic-evolution", "attendance-history", "digital-id"].includes(name)) await capture(`${name}-dark`, ["dark"], [1440, 390]);
  }
  checks.push({ name: "multiple-modalities", count: modalityCount, authorized: true });
  await logout();
  }

  await login("guardian-multiple-dependents");
  const guardianDependents = await dependents();
  assert.ok(guardianDependents.length >= 2, "Guardian account does not show multiple authorized dependents");
  const selector = page.getByLabel("Selecionar aluno ou dependente");
  assert.equal(await selector.locator("option").count(), guardianDependents.length);
  const secondDependent = guardianDependents[1];
  await selector.selectOption(secondDependent.id);
  await page.waitForFunction(id => document.querySelector(".portal-dependent-select select")?.value === id, secondDependent.id);
  await capture("guardian-dependent-selection", ["light"], [1440, 768, 390]);
  await capture("guardian-dependent-selection-dark", ["dark"], [1440, 390]);
  checks.push({ name: "guardian-dependent-selection", dependents: guardianDependents.length, selected: true });
  await logout();

  await login("restricted-minor");
  const minorDependents = await dependents();
  const minor = minorDependents.find(item => item.academicAccess);
  assert.ok(minor, "Minor account has no authorized academic profile");
  assert.equal(minor.financialAccess, false, "Minor account unexpectedly has financial access");
  const minorFinance = await portalGet("financial");
  assert.equal(minorFinance.status, 403, "Minor financial access was not rejected by the server");
  const minorLibrary = await portalGet(`training-library/${encodeURIComponent(minor.id)}`);
  assert.ok([200, 403, 404].includes(minorLibrary.status), `Unexpected minor training status ${minorLibrary.status}`);
  if (minorLibrary.status === 200 && minorLibrary.body.restriction) {
    assert.equal(minorLibrary.body.restriction.detail, undefined, "Minor response exposed a financial restriction detail");
    assert.equal(minorLibrary.body.restriction.financialLink, undefined, "Minor response exposed a financial link");
  }
  await capture("minor-academic-access", ["light"], [1440, 390]);
  checks.push({ name: "minor-restrictions", financeStatus: minorFinance.status, trainingStatus: minorLibrary.status, financialDetailsHidden: true });
  await logout();

  if (!finalVisualsOnly) {
  await login("guardian-financial-only");
  const financeOnlyDependents = await dependents();
  const financeOnly = financeOnlyDependents.find(item => item.financialAccess);
  assert.ok(financeOnly, "Financial-only guardian has no authorized financial dependent");
  assert.equal(financeOnly.academicAccess, false, "Financial-only guardian unexpectedly has academic access");
  const restrictedAcademic = await portalGet(`dependents/${encodeURIComponent(financeOnly.id)}/academic`);
  const allowedFinancial = await portalGet("financial");
  assert.equal(restrictedAcademic.status, 403, "Financial-only account gained academic access");
  assert.equal(allowedFinancial.status, 200, "Financial-only account could not load its authorized finance data");
  assert.equal(await page.locator(".portal-desktop-nav a[href*='/biblioteca/']").count(), 0);
  assert.equal(await page.locator(".portal-mobile-nav > a[href='/portal/financeiro/']").count(), 1);
  await capture("financial-only-access", ["light"], [1440, 768, 390]);
  checks.push({ name: "financial-only-restrictions", academicStatus: restrictedAcademic.status, financialStatus: allowedFinancial.status });
  await logout();
  }

  assert.deepEqual(errors, [], `Browser reported JavaScript errors: ${errors.join(" | ")}`);
  await writeFile(`${screenshotDir}/${finalVisualsOnly ? "final-visual-validation" : "validation"}.json`, JSON.stringify({
    origin, checks, screenshots, loginCount, logoutCount, pageErrors: errors,
    note: "Actual local Automotive/Martial Arts development organization; existing local demo accounts. No portal content was submitted or marked read.",
  }, null, 2));
  console.log(JSON.stringify({ status: "passed", mode: finalVisualsOnly ? "final-visual-refresh" : "full-functional", loginCount, logoutCount, checks: checks.length, screenshots: screenshots.length, routineAvailability: checks.find(check => check.name === "routine-details")?.status }));
  }
} finally {
  if (sessionActive) {
    try { await logout(); }
    catch (error) { console.log(JSON.stringify({ status: "session-cleanup-failed", message: error instanceof Error ? error.message : "unknown" })); }
  }
  await context.close();
  await browser.close();
  await new Promise(resolve => proxy.close(resolve));
}
