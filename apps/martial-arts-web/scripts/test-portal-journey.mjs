import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID as uuid } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { hashAdminPassword } from "../../../packages/auth-security/dist/password-hash.js";
import {
  connect,
  domains,
  isTest,
  required,
  settings,
  verifyTarget,
  withClient,
} from "../../../packages/database/scripts/config.mjs";

assert(isTest && process.env.NODE_ENV === "test" && process.env.PLATFORM_DB_CLUSTER === "test");
const org = uuid(),
  actor = uuid(),
  user = uuid(),
  guardian = uuid(),
  parent = uuid(),
  person = uuid(),
  other = uuid(),
  sport = uuid(),
  second = uuid(),
  group = uuid(),
  enrollment = uuid();
const password = randomBytes(24).toString("hex"),
  hash = await hashAdminPassword(password);
const origin = "http://localhost:4322",
  api = "http://127.0.0.1:3000";
const before = process.env.PORTAL_BEFORE === "1";
const dir = process.env.PORTAL_SHOTS || "/qa";
const env = {
  ...process.env,
  AUTH_SECRET: randomBytes(32).toString("base64url"),
  AUTH_BRIDGE_KEY: randomBytes(32).toString("base64url"),
  ADMIN_AUTH_BRIDGE_KEY: randomBytes(32).toString("base64url"),
  ADMIN_AUTH_ORIGIN: "http://admin.localhost:5173",
  MARTIAL_ARTS_APP_ORIGIN: origin,
  MARTIAL_ARTS_PUBLIC_API_ORIGIN: api,
  MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID: org,
  PORTAL_PUSH_ENABLED: "false",
};
async function fixture(index, fn) {
  const config = settings(domains[index]);
  assert.equal(config.database, index === 0 ? "platform_core_test" : "martial_arts_test");
  const client = connect(
    config.database,
    config.migrator,
    required("PLATFORM_" + (index ? "MARTIAL_ARTS" : "CORE") + "_MIGRATOR_PASSWORD"),
  );
  await withClient(client, async (db) => {
    await verifyTarget(db, config.database);
    await fn((sql, ...args) => db.query(sql, [org, ...args]));
  });
}
await fixture(0, async (q) => {
  await q("INSERT INTO platform.organizations(id,name,kind) VALUES($1,'Escola de teste','martial_arts')");
  for (const id of [actor, user, parent]) {
    await q(
      "INSERT INTO platform.users(id,name,email,password_hash) SELECT $2::uuid,$3,$4,$5 WHERE $1::uuid IS NOT NULL",
      id,
      id === parent ? "Responsável de teste" : "Ana de teste",
      id + "@example.test",
      hash,
    );
    if (id !== actor)
      await q(
        "INSERT INTO platform.portal_accounts(organization_id,user_id,created_by,updated_by) VALUES($1,$2,$3,$3)",
        id,
        actor,
      );
  }
  await q(
    `INSERT INTO platform.portal_access(organization_id,user_id,access_kind,student_id,personal_access,academic_access,financial_access,verified_by,verified_at,created_by,updated_by)
   VALUES ($1,$2,'student',$3,true,true,true,$4,now(),$4,$4)`,
    user,
    person,
    actor,
  );
  for (const id of [person, other])
    await q(
      `INSERT INTO platform.portal_access(organization_id,user_id,access_kind,student_id,guardian_id,personal_access,academic_access,verified_by,verified_at,created_by,updated_by)
   VALUES ($1,$2,'guardian',$3,$4,true,true,$5,now(),$5,$5)`,
      parent,
      id,
      guardian,
      actor,
    );
});
await fixture(2, async (q) => {
  await q(
    "INSERT INTO platform.school_settings(organization_id,name,published,updated_by) VALUES($1,'Escola de teste',true,$2)",
    actor,
  );
  await q("INSERT INTO platform.store_settings(organization_id,public_enabled) VALUES($1,true)");
  await q(
    "INSERT INTO platform.training_library_settings(organization_id,updated_by,student_access_enabled,policy_configured_at,policy_configured_by,tuition_enforcement_enabled) VALUES($1,$2,true,now(),$2,false)",
    actor,
  );
  await q(
    "INSERT INTO platform.disciplines(organization_id,id,slug,name) VALUES($1,$2,'krav-maga-bukan','Krav Maga Bukan'),($1,$3,'shen-zhen-tao','Kung Fu Shen Zhen Tao')",
    sport,
    second,
  );
  await q(
    "INSERT INTO platform.classes(organization_id,id,discipline_id,name) VALUES($1,$2,$3,'Krav Maga Bukan')",
    group,
    sport,
  );
  await q(
    "INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES($1,$2,'Ana de teste','2000-01-01'),($1,$3,'Caio de teste','2016-02-03')",
    person,
    other,
  );
  await q(
    "INSERT INTO platform.guardians(organization_id,id,name,phone) VALUES($1,$2,'Responsável de teste','+5541999990103')",
    guardian,
  );
  await q(
    "INSERT INTO platform.student_guardians(organization_id,student_id,guardian_id,relationship,authorized_contact,responsible_payer) VALUES ($1,$2,$4,'Responsável',true,false),($1,$3,$4,'Responsável',true,false)",
    person,
    other,
    guardian,
  );
  await q(
    "INSERT INTO platform.enrollments(organization_id,id,student_id,discipline_id,start_date,status) VALUES ($1,$2,$3,$4,current_date-420,'active'),($1,$5,$3,$6,current_date-200,'active')",
    enrollment,
    person,
    sport,
    uuid(),
    second,
  );
  await q(
    "INSERT INTO platform.enrollment_classes(organization_id,enrollment_id,class_id,started_at) VALUES($1,$2,$3,now()-interval '400 days')",
    enrollment,
    group,
  );
  await q(
    "INSERT INTO platform.enrollment_status_history(organization_id,enrollment_id,status,actor_id,effective_at) VALUES($1,$2,'active',$3,now()-interval '400 days')",
    enrollment,
    actor,
  );
  await q(
    "INSERT INTO platform.class_weekly_sessions(organization_id,class_id,weekday,starts_at,ends_at) SELECT $1,$2,extract(dow FROM now() AT TIME ZONE 'America/Sao_Paulo'),'18:00','19:00'",
    group,
  );
  await q(
    `WITH lessons AS (INSERT INTO platform.class_sessions(organization_id,class_id,session_date,starts_at,ends_at)
   SELECT $1,$2,(now() AT TIME ZONE 'America/Sao_Paulo')::date-i,'18:00','19:00' FROM generate_series(1,201,2) i RETURNING *)
   INSERT INTO platform.attendance(organization_id,session_id,student_id,status,updated_by)
   SELECT $1,id,$3,CASE extract(day FROM session_date)::int%11 WHEN 2 THEN 'absent' WHEN 6 THEN 'late' WHEN 8 THEN 'excused' ELSE 'present' END,$4 FROM lessons`,
    group,
    person,
    actor,
  );
  for (const [i, id] of [sport, second].entries()) {
    const level = uuid(),
      event = uuid();
    await q(
      `INSERT INTO platform.progression_levels(organization_id,id,discipline_id,name,display_order,color,official_position)
    VALUES ($1,$2,$3,$4,2,'#f5d742',$5)`,
      level,
      id,
      i ? "Nível demonstrativo" : "Faixa amarela",
      i ? null : 2,
    );
    if (!i)
      await q(
        `INSERT INTO platform.progression_levels(organization_id,discipline_id,name,display_order,color,official_position)
    VALUES ($1,$2,'Faixa branca',1,'#ffffff',1),($1,$2,'Etapa de teste',3,'#ed8a27',3)`,
        id,
      );
    await q(
      "INSERT INTO platform.progression_events(organization_id,id,student_id,discipline_id,new_level_id,promotion_date,actor_id,event_type) VALUES($1,$2,$3,$4,$5,current_date-70,$6,'initial')",
      event,
      person,
      id,
      level,
      actor,
    );
    await q(
      "INSERT INTO platform.progression_current(organization_id,student_id,discipline_id,level_id,event_id) VALUES ($1,$2,$3,$4,$5)",
      person,
      id,
      level,
      event,
    );
    if (i === 0) {
      const category = uuid(),
        material = uuid(),
        routine = uuid(),
        criterion = uuid(),
        template = uuid();
      const criteria = [{ id: criterion, name: "Critério de teste", scale: { type: "numeric", min: 0, max: 5 } }];
      await q(
        "INSERT INTO platform.academic_assessment_templates(organization_id,id,discipline_id,audience,name,description,criteria) VALUES ($1,$2,$3,'adult','Avaliação de teste','',$4)",
        template,
        sport,
        JSON.stringify(criteria),
      );
      await q(
        `INSERT INTO platform.student_assessments(organization_id,student_id,discipline_id,level_id,template_id,assessed_on,template_snapshot,results,feedback,internal_notes,published,created_by)
       VALUES ($1,$2,$3,$4,$5,current_date,$6,$7,'Comentário compartilhado de teste','Anotação interna de teste',true,$8)`,
        person,
        sport,
        level,
        template,
        { name: "Avaliação de teste", levelName: "Faixa amarela", criteria },
        { [criterion]: 3 },
        actor,
      );
      await q(
        "INSERT INTO platform.training_library_categories(organization_id,id,slug,name,created_by,updated_by) VALUES ($1,$2,'teste','Teste',$3,$3)",
        category,
        actor,
      );
      await q(
        `INSERT INTO platform.training_materials(organization_id,id,category_id,title,description,content_markdown,state,created_by,updated_by,published_at)
       VALUES ($1,$2,$3,'Material de teste','Conteúdo sintético','Leitura de teste','published',$4,$4,now())`,
        material,
        category,
        actor,
      );
      await q(
        "INSERT INTO platform.training_material_targets(organization_id,material_id,discipline_id,graduation_id) VALUES ($1,$2,$3,$4)",
        material,
        sport,
        level,
      );
      await q(
        "INSERT INTO platform.training_routines(organization_id,id,title,state,created_by,updated_by,published_at) VALUES($1,$2,'Rotina de teste','published',$3,$3,now())",
        routine,
        actor,
      );
      await q(
        "INSERT INTO platform.training_routine_targets(organization_id,routine_id,discipline_id,graduation_id) VALUES($1,$2,$3,$4)",
        routine,
        sport,
        level,
      );
      await q(
        `INSERT INTO platform.training_routine_exercises(organization_id,routine_id,display_order,name,instructions,supervision)
       VALUES ($1,$2,1,'Exemplo sintético','Exercício de teste','theoretical')`,
        routine,
      );
    }
  }
  await q(
    `INSERT INTO platform.school_events(organization_id,name,event_type,starts_at,ends_at,registration_opens_at,registration_closes_at,state,created_by)
   VALUES($1,'Evento de teste','Seminário',now()+interval '7 days',now()+interval '8 days',now()-interval '1 day',now()+interval '5 days','published',$2)`,
    actor,
  );
  const plan = uuid(),
    agreement = uuid();
  await q(
    "INSERT INTO platform.financial_plans(organization_id,id,name,price_cents,interval_months) VALUES($1,$2,'Plano combinado de teste',18000,1)",
    plan,
  );
  await q(
    "INSERT INTO platform.student_plans(organization_id,id,student_id,plan_id,agreed_cents,interval_months,starts_on,due_day) VALUES($1,$2,$3,$4,18000,1,current_date-150,10)",
    agreement,
    person,
    plan,
  );
  await q(
    "INSERT INTO platform.student_plan_modalities(organization_id,student_plan_id,discipline_id,discipline_name,weekly_lessons) VALUES($1,$2,$3,'Krav Maga Bukan',2),($1,$2,$4,'Kung Fu Shen Zhen Tao',1)",
    agreement,
    sport,
    second,
  );
  for (const [i, description] of [
    "Plano combinado",
    "Mensalidade de teste",
    "Material de treino",
    "Inscrição de teste",
  ].entries()) {
    const charge = uuid();
    await q(
      "INSERT INTO platform.charges(organization_id,id,student_id,kind,description,original_cents,due_date,created_by) VALUES($1,$2,$3,'other',$4,18000,current_date+$5::int,$6)",
      charge,
      person,
      description,
      [14, -10, -32, -52][i],
      actor,
    );
    if (i > 1)
      await q(
        "INSERT INTO platform.payments(organization_id,id,charge_id,amount_cents,payment_date,method,created_by) VALUES ($1,$2,$3,$4,current_date-34,'cash',$5)",
        uuid(),
        charge,
        i === 2 ? 6000 : 18000,
        actor,
      );
  }
  for (let i = 0; i < 27; i++) {
    const [category, title, text, path] = [
      [
        "announcement",
        "Orientações da escola",
        "Confira os horários da próxima aula na sua agenda.",
        "alunos/" + person + "/horarios/",
      ],
      ["payment_confirmed", "Pagamento registrado", "Veja os detalhes do lançamento no financeiro.", "financeiro/"],
      [
        "graduation_recorded",
        "Graduação registrada",
        "Acompanhe sua trajetória na modalidade.",
        "alunos/" + person + "/progresso/",
      ],
    ][i % 3];
    await q(
      `INSERT INTO platform.portal_notifications(organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href,created_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now()-$10::int*interval '14 hours')`,
      user,
      person,
      category,
      category === "payment_confirmed" ? "financial" : "academic",
      "fixture-" + i,
      title,
      text,
      "/portal/" + path,
      i,
    );
  }
});
const martial=process.env.MARTIAL_FLOW==="1";
const children = [
  ...(martial?[spawn(process.execPath,["node_modules/vite/bin/vite.js"],{cwd:"/workspace/apps/admin",env:{...env,ADMIN_AUTH_API_TARGET:api},stdio:"ignore"})]:[]),
  spawn(process.execPath, ["--import", "tsx", "src/main.ts"], { cwd: "/workspace/apps/api", env, stdio: "ignore" }),
  spawn(process.execPath, ["node_modules/astro/bin/astro.mjs", "dev", "--host", "127.0.0.1", "--port", "4322"], {
    cwd: "/workspace/apps/martial-arts-web",
    env,
    stdio: "ignore",
  }),
];
let browser;
try {
  await mkdir(dir, { recursive: true });
  for (const url of [api + "/health/ready", origin + "/portal/login/"]) {
    for (let i = 0; i < 180; i++) {
      if ((await fetch(url).catch(() => null))?.ok) break;
      if (i === 179) throw Error("Serviço indisponível");
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
  browser = await chromium.launch({ executablePath: "/usr/bin/chromium", args: ["--no-sandbox"] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(11000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.name));
  page.on("response", (r) => {
    if (r.status() >= 400 && r.url().includes("/api/portal/"))
      errors.push([r.status(), new URL(r.url()).pathname.split("/").pop()]);
  });
  const pause = () => page.waitForTimeout(190);
  async function login(id) {
    await page.goto(origin + "/portal/login/");
    await page.locator("astro-island:not([ssr]) .portal-login-panel").waitFor();
    await page.getByLabel("E-mail ou usuário").fill(id + "@example.test");
    await page.getByLabel("Senha", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await page
      .locator("#portal-content h1")
      .waitFor()
      .catch(async (error) => {
        console.log(errors, await page.getByRole("alert").allTextContents());
        throw error;
      });
  }
  const root = "/portal/alunos/" + person + "/";
  async function open(path) {
    await page.goto(origin + path);
    await page
      .locator("#portal-content h1")
      .waitFor()
      .catch(async (error) => {
        console.log(errors, await page.getByRole("alert").allTextContents());
        throw error;
      });
    await page.addStyleTag({ content: "astro-dev-toolbar{display:none!important}" });
    await page.evaluate(() => document.fonts.ready);
    await pause();
  }
  async function capture(name) {
    await page.mouse.move(1, 1);
    await page.screenshot({ path: dir + "/" + (before ? "antes-" : "") + name + ".png", animations: "disabled" });
  }
  const routes = {
    inicio: "/portal/",
    frequencia: root + "frequencia/",
    evolucao: root + "progresso/?modalidade=" + sport,
    financeiro: "/portal/financeiro/",
    avisos: "/portal/notifications/",
  };
  if(martial){
    const {run}=await import("./martial-journey-flow.mjs");
    async function restart(){
      const server=children.at(-2);
      const ended=new Promise(resolve=>server.once("exit",resolve));
      server.kill("SIGTERM");await ended;
      children.push(spawn(process.execPath,["--import","tsx","src/main.ts"],{cwd:"/workspace/apps/api",env,stdio:"ignore"}));
      for(let n=0;n<160;n++){
        if((await fetch(api+"/health/ready").catch(()=>null))?.ok)return;
        await page.waitForTimeout(200);
      }
      throw Error("API não retornou");
    }
    await run({restart,fixture,browser,page,dir,login,open,org,actor,user,parent,person,other,sport,second,group,enrollment,password,hash,root});
  }else{
  await login(user);
  for (const [name, path] of Object.entries(routes)) {
    await open(path);
    console.log(name);
    for (const width of before ? [1440, 390] : [1440, 1920, 1024, 768, 430, 390, 360, 320]) {
      await page.setViewportSize({ width, height: width < 700 ? 860 : 980 });
      await pause();
      if (width === 1440 || width === 390 || (!before && name === "inicio" && [320, 768].includes(width)))
        await capture(name + "-" + width);
      if (!before) {
        const mobileNav = page.locator(".portal-mobile-nav");
        assert.equal(await mobileNav.isVisible(), width < 761);
        assert.equal(await page.locator(".portal-desktop-nav").isVisible(), width >= 761);
        if (width < 761) {
          assert.equal(await mobileNav.locator("a").count(), 5);
          assert(
            await mobileNav
              .locator("a")
              .evaluateAll((all) => all.every((a) => a.offsetHeight >= 44 && a.offsetWidth >= 44)),
          );
        }
        const overflow = await page.evaluate(() =>
          document.documentElement.scrollWidth <= innerWidth
            ? null
            : [...document.querySelectorAll(".journey *")]
                .filter((el) => el.getBoundingClientRect().right > innerWidth + 1)
                .map(
                  (el) =>
                    el.tagName + "." + el.getAttribute("class") + " " + Math.round(el.getBoundingClientRect().right),
                )
                .slice(0, 14),
        );
        if (overflow) {
          console.log(name, width, overflow.join(" "));
          errors.push(name + " overflow " + width);
        }
      }
    }
  }
  if (!before) {
    const el = (selector) => page.locator(selector);
    const waitView = (mode) => el('.journey[data-view="' + mode + '"]').waitFor();
    const mobile = () => page.setViewportSize({ width: 390, height: 860 });
    const wide = () => page.setViewportSize({ width: 1440, height: 980 });
    const fit = async (title) => {
      await pause();
      if (!(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)))
        errors.push(title + " overflow");
    };
    await mobile();
    console.log("inbox");
    const total = await el(".j-letter").count();
    assert(total >= 27);
    const unread = page.getByRole("switch", { name: "Somente não lidas" });
    await unread.focus();
    await page.keyboard.press("Space");
    await el('.portal-unread[aria-checked="true"]').waitFor();
    await el(".j-read button").first().click();
    await page.waitForFunction((n) => document.querySelectorAll(".j-letter").length === n - 1, total);
    await el(".j-mail-tools .j-link").click();
    await el(".j-inbox .portal-empty").waitFor();
    assert.equal(await el(".portal-notification-count").count(), 0);
    await capture("sem-avisos-390");
    await el(".portal-unread").click();
    await el(".j-letter[data-read=true] a").first().waitFor();
    await el(".j-letter a").filter({ hasText: "Orientações da escola" }).first().click();
    await waitView("schedule");
    await page.goBack();
    await waitView("notifications");
    const start = await page.evaluate(() => performance.timeOrigin);
    console.log("navigation");
    await el(".portal-mobile-nav a").first().click();
    await waitView("home");
    assert.equal(await page.evaluate(() => performance.timeOrigin), start);
    await el(".j-hero-actions .button").click();
    await page.getByText("Nenhuma aula disponível para check-in agora.").waitFor();
    await open(routes.inicio);
    assert.equal(await el(".j-sport").count(), 2);
    const more = el(".portal-more-mobile summary");
    await more.focus();
    await page.keyboard.press("Enter");
    await el(".portal-more-mobile[open]").waitFor();
    await capture("mais-390");
    await page.keyboard.press("Escape");
    assert(await more.evaluate((el) => el === document.activeElement && !el.parentElement.open));
    await more.click();
    await el('.portal-more-mobile a[href$="/eventos/"]').click();
    await waitView("events");
    await wide();
    await open(routes.inicio);
    assert.equal(await el('.portal-desktop-nav a[href="/loja/"]').count(), 1);
    const store = await page.request.get(origin + "/loja/");
    assert.equal(store.status(), 200);
    await el(".portal-account-menu summary").click();
    await capture("navegacao-1440");
    await page.keyboard.press("Escape");
    await el('.portal-desktop-nav a[href$="/frequencia/"]').click();
    await waitView("attendance");
    console.log("attendance");
    assert.equal(await el(".j-history li").count(), 12);
    const moreRecords = el(".j-attendance button");
    for (let i = 0; i < 10 && (await moreRecords.count()); i++) await moreRecords.click();
    assert.equal(await el(".j-history li").count(), 101);
    await el(".j-history li")
      .nth(30)
      .evaluate((el) => el.scrollIntoView({ block: "center" }));
    await pause();
    await capture("historico-1440");
    const filter = el(".j-filters select");
    await filter.last().selectOption({ index: 2 });
    assert.equal(
      await el(".j-calendar").getAttribute("aria-label"),
      await filter.last().locator("option:checked").textContent(),
    );
    const period = await filter.last().inputValue();
    await el(".portal-desktop-nav a").first().click();
    await waitView("home");
    await page.goBack();
    await waitView("attendance");
    assert.equal(await filter.last().inputValue(), period);
    await filter.first().selectOption(second);
    assert.equal(await el(".j-history li").count(), 0);
    assert.equal(await el(".j-ring strong").textContent(), "—");
    await mobile();
    await open(routes.evolucao);
    console.log("progression");
    await el(".j-level .portal-belt").waitFor();
    await page.getByText("Comentário compartilhado de teste").waitFor();
    assert.doesNotMatch(await el("#portal-content").textContent(), /Anotação interna de teste/);
    assert.equal(await el(".j-steps [aria-current=step] strong").textContent(), "Faixa amarela");
    await el(".j-assessments").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await pause();
    await capture("avaliacao-390");
    await page.evaluate(() => scrollTo(0, 0));
    await filter.first().selectOption(second);
    assert.equal(await el(".j-level .portal-belt").count(), 0);
    await el(".j-neutral").waitFor();
    assert.doesNotMatch(await el("#portal-content").innerText(), /Comentário compartilhado de teste/);
    await capture("legado-390");
    await el(".grade-tabs a").last().click();
    await page.getByRole("heading", { name: "Histórico de graduações" }).waitFor();
    assert.equal(await filter.first().inputValue(), second);
    console.log("statement");
    await open(routes.financeiro);
    assert.equal(await el(".j-payment").count(), 4);
    assert.match(await el(".j-money").innerText(), /480,00/);
    await el(".j-payment").filter({ hasText: "Parcial" }).locator("summary").click();
    await el(".j-payment[open]").evaluate((el) => el.scrollIntoView({ block: "center" }));
    await pause();
    await capture("pagamento-390");
    await el(".j-payment").filter({ hasText: "Quitada" }).locator("summary").click();
    assert.match(await el(".j-payment[open]").last().innerText(), /Pagamento/);
    await open("/portal/financeiro/?aba=compras");
    assert(await el("#compras").evaluate((el) => el === document.activeElement));
    for (const suffix of [
      "horarios/",
      "biblioteca/",
      "conquistas/",
      "eventos/",
      "certificados/",
      "carteirinha/",
      "progresso/?aba=curriculo",
      "",
      "/portal/perfil/",
    ]) {
      console.log("extra", suffix);
      await open(
        suffix.startsWith("/") ? suffix : root + suffix + (suffix === "biblioteca/" ? "?modalidade=" + sport : ""),
      );
      if (suffix === "eventos/") await page.getByText("Evento de teste", { exact: true }).first().waitFor();
      if (suffix === "biblioteca/") {
        await page
          .getByRole("heading", { name: "Rotina de teste" })
          .waitFor()
          .catch(async (err) => {
            console.log("library", errors, await el("#portal-content [role=status]").allTextContents());
            throw err;
          });
        await el(".training-lesson").filter({ hasText: "Material de teste" }).click();
        await page.getByText("Leitura de teste").first().waitFor();
        await fit("material");
        await page.keyboard.press("Escape");
      }
      await fit(suffix);
      if (suffix === "horarios/") await capture("agenda-390");
      if (suffix === "biblioteca/") await capture("biblioteca-390");
      if (suffix === "/portal/perfil/") {
        await capture("conta-390");
        await el("input[name=currentPassword]").focus();
        assert(!(await el(".portal-mobile-nav").isVisible()));
        await el("input[name=currentPassword]").blur();
      }
      await page.setViewportSize({ width: 320, height: 760 });
      await fit(suffix + " 320");
      await wide();
      await fit(suffix + " desktop");
      if (suffix === "horarios/") await capture("agenda-1440");
      await mobile();
    }
    console.log("light");
    await el(".portal-theme-toggle").click();
    await el("html[data-portal-theme=light]").waitFor();
    for (const [name, path] of Object.entries(routes)) {
      await open(path);
      await fit(name + " light");
      if (name === "inicio") await capture("claro-390");
      await wide();
      await fit(name + " light desktop");
      if (name === "frequencia") await capture("claro-1440");
      await mobile();
    }
    // Equal timestamps exercise the UUID tie-breaker across pages, including unread-only.
    await fixture(2, q => q(`INSERT INTO platform.portal_notifications
      (organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href)
      SELECT $1,$2,$3,'announcement','academic','page-'||n,'Aviso de teste '||n,'Teste de histórico','/portal/'
      FROM generate_series(1,235) n`, user, person));
    await open(routes.avisos);
    await unread.click();
    await el('.portal-unread[aria-checked="true"]').waitFor();
    const older = page.getByRole("button", { name: /Ver avisos anteriores/ });
    const newer = page.getByRole("button", { name: /Avisos mais recentes/ });
    const titles = el(".j-letter strong");
    const firstBatch = await titles.allTextContents();
    assert.equal(firstBatch.length, 200);
    await older.focus();
    await page.keyboard.press("Enter");
    await newer.waitFor();
    await fit("segunda página de avisos");
    assert.equal(await titles.count(), 35);
    assert.equal(new Set([...firstBatch, ...await titles.allTextContents()]).size, 235);
    await el(".j-read button").first().click();
    await page.waitForFunction(() => document.querySelectorAll(".j-letter").length === 34);
    await newer.click();
    await older.waitFor();
    await el(".j-mail-tools .j-link").click();
    await el(".j-inbox .portal-empty").waitFor();
    console.log("235 avisos, paginação e leitura global");
    await el(".portal-account-menu summary").click();
    await el(".portal-account-menu button").click();
    await page.waitForURL("**/portal/login/");
    console.log("guardian");
    await login(parent);
    await open(routes.frequencia);
    await fit("guardian");
    assert.equal(await el(".portal-mobile-nav a[href*='financeiro']").count(), 0);
    await el(".portal-dependent-select select").selectOption(other);
    await page.waitForURL("**/" + other + "/frequencia/");
    await el(".portal-empty").first().waitFor();
    assert.doesNotMatch(await el("#portal-content").innerText(), /Ana de teste/);
    await capture("sem-chamadas-390");
    await el(".portal-mobile-nav a").first().click();
    await waitView("home");
    await page.getByRole("heading", { name: /Caio/ }).waitFor();
    assert.equal(await el(".j-hero-actions .button").count(), 0);
    await wide();
    await capture("responsavel-1440");
    for (const width of [768, 430, 390, 360, 320]) {
      await page.setViewportSize({ width, height: 820 });
      await fit("guardian " + width);
    }
    await wide();
    await el(".j-access summary").first().click();
    assert.equal(await page.getByRole("link", { name: "Abrir acesso" }).count(), 2);
    await fixture(2, async (q) => {
      const id = uuid();
      await q(
        "INSERT INTO platform.enrollments(organization_id,id,student_id,discipline_id,start_date,status) VALUES ($1,$2,$3,$4,current_date-40,'active')",
        id,
        other,
        sport,
      );
      await q(
        "INSERT INTO platform.enrollment_classes(organization_id,enrollment_id,class_id,started_at) VALUES($1,$2,$3,now()-interval '40 days')",
        id,
        group,
      );
      await q(
        "INSERT INTO platform.enrollment_status_history(organization_id,enrollment_id,status,actor_id,effective_at) VALUES($1,$2,'active',$3,now()-interval '40 days')",
        id,
        actor,
      );
      await q(
        "INSERT INTO platform.attendance(organization_id,session_id,student_id,status,updated_by) SELECT $1,id,$2,'absent',$3 FROM platform.class_sessions WHERE organization_id=$1 ORDER BY session_date DESC LIMIT 1",
        other,
        actor,
      );
    });
    await el('.portal-desktop-nav a[href$="/frequencia/"]').click();
    await waitView("attendance");
    assert.equal(await el(".j-filters select").first().locator("option").count(), 2);
    assert.equal(await el(".j-history li").count(), 1);
    const date = await el(".j-history time").getAttribute("datetime");
    if (date.startsWith(new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 7))) {
      assert.equal(await el(".j-ring strong").innerText(), "0%");
      await capture("zero-1440");
    }
    const forbidden = await page.evaluate(
      async (path) => (await fetch(path)).status,
      "/api/portal/dependents/" + uuid() + "/academic",
    );
    assert([403, 404].includes(forbidden));
    assert.deepEqual(errors.pop(), [forbidden, "academic"]);
  }
  }
  console.log(errors);
  assert.deepEqual(errors, []);
  console.log("OK · Chromium, rotas, leitura, filtros, autorização e evidências do Portal");
} finally {
  await browser?.close();
  for (const child of children) child.kill("SIGTERM");
}
