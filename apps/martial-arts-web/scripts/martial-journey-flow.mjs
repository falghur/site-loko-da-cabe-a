import assert from "node:assert/strict";
import { randomUUID as uuid } from "node:crypto";

export async function run({
  restart,
  fixture,
  browser,
  page,
  dir,
  login,
  open,
  org,
  actor,
  user,
  parent,
  person,
  other,
  sport,
  second,
  group,
  enrollment,
  password,
  hash,
  root,
}) {
  const restricted = uuid(),
    pending = uuid(),
    missing = uuid();
  const origin = "http://admin.localhost:5173",
    base = "/admin/martial-arts/" + org;
  const ago =
    Number(new Date().toLocaleDateString("en-CA", { year: "numeric", timeZone: "America/Sao_Paulo" })) - 1;
  let level, legacy, correct;
  await fixture(0, async (q) => {
    await q(
      "INSERT INTO platform.users(id,name,email,password_hash) SELECT $2,'Operador teste',$3,$4 WHERE $1::uuid IS NOT NULL",
      restricted,
      restricted + "@example.test",
      hash,
    );
    for (const id of [actor, restricted]) {
      const role = "journey_" + id;
      await q("INSERT INTO platform.roles(key) SELECT $2 WHERE $1::uuid IS NOT NULL", role);
      const permissions = [
        "classes.read",
        "students.read",
        "guardians.read",
        "enrollments.read",
        "graduation.read",
        "disciplines.read",
        "instructors.read",
        "exams.read",
        "graduation.manage",
        id === actor ? "content.manage" : "training.assigned.manage",
      ];
      await q(
        "INSERT INTO platform.role_permissions SELECT $2,unnest($3::text[]) WHERE $1::uuid IS NOT NULL",
        role,
        permissions.map((p) => "martial_arts." + p),
      );
      await q("INSERT INTO platform.memberships(organization_id,user_id,role_key) VALUES($1,$2,$3)", id, role);
    }
  });
  await fixture(2, async (q) => {
    const clock = await q(
      "SELECT id,discipline_id FROM platform.progression_levels WHERE organization_id=$1 AND display_order=2",
    );
    level = clock.rows.find((x) => x.discipline_id === sport).id;
    legacy = clock.rows.find((x) => x.discipline_id === second).id;
    await q("UPDATE platform.progression_levels SET minimum_months=1 WHERE organization_id=$1 AND id=$2", level);
    await q(
      "INSERT INTO platform.instructors(organization_id,name,platform_user_id) VALUES($1,'Docente de teste',$2)",
      actor,
    );
    for (const id of [pending, missing]) {
      const e = uuid(),
        ev = uuid();
      await q(
        "INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES($1,$2,$3,'2000-01-01')",
        id,
        id === pending ? "Bruno de teste" : "Carla de teste",
      );
      await q(
        "INSERT INTO platform.enrollments(organization_id,id,student_id,discipline_id,start_date,status) VALUES($1,$2,$3,$4,current_date-80,'active')",
        e,
        id,
        sport,
      );
      await q(
        "INSERT INTO platform.enrollment_classes(organization_id,enrollment_id,class_id,started_at) VALUES($1,$2,$3,now()-interval '80 days')",
        e,
        group,
      );
      await q(
        "INSERT INTO platform.progression_events(organization_id,id,student_id,discipline_id,new_level_id,promotion_date,actor_id,event_type) VALUES($1,$2,$3,$4,$5,current_date-70,$6,'initial')",
        ev,
        id,
        sport,
        level,
        actor,
      );
      await q(
        "INSERT INTO platform.progression_current(organization_id,student_id,discipline_id,level_id,event_id) VALUES($1,$2,$3,$4,$5)",
        id,
        sport,
        level,
        ev,
      );
    }
    const lesson = await q(
      "SELECT id FROM platform.class_sessions WHERE organization_id=$1 ORDER BY session_date DESC LIMIT 1",
    );
    correct = lesson.rows[0].id;
    await q(
      "INSERT INTO platform.attendance(organization_id,session_id,student_id,status,updated_by) VALUES($1,$2,$3,'absent',$4)",
      correct,
      pending,
      actor,
    );
    await q(
      "INSERT INTO platform.enrollments(organization_id,student_id,discipline_id,start_date,end_date,status) VALUES($1,$2,$3,make_date($4-1,1,1),current_date-450,'ended')",
      person,
      sport,
      ago,
    );
    await q(
      "INSERT INTO platform.enrollments(organization_id,student_id,discipline_id,start_date,status) VALUES($1,$2,$3,make_date($4,1,1),'active')",
      other,
      sport,
      ago,
    );
    await q(
      "INSERT INTO platform.enrollment_status_history(organization_id,enrollment_id,status,effective_at,actor_id) SELECT $1,id,'active',start_date::timestamp AT TIME ZONE 'America/Sao_Paulo',$3 FROM platform.enrollments WHERE organization_id=$1 AND student_id=$2 AND status='ended'",
      person,
      actor,
    );
    await q(
      "INSERT INTO platform.progression_events(organization_id,id,student_id,discipline_id,new_level_id,promotion_date,actor_id,event_type) SELECT $1,$2,$3,$4,id,make_date($5-1,1,12),$6,'promotion' FROM platform.progression_levels WHERE organization_id=$1 AND discipline_id=$4 AND official_position=1",
      uuid(),
      person,
      sport,
      ago,
      actor,
    );
    const historic = uuid();
    await q(
      "INSERT INTO platform.classes(organization_id,id,discipline_id,name) VALUES($1,$2,$3,'Turma sintética')",
      historic,
      second,
    );
    await q(
      "UPDATE platform.enrollments SET start_date=make_date($3-1,1,1) WHERE organization_id=$1 AND student_id=$2 AND discipline_id=$4",
      person,
      ago,
      second,
    );
    await q(
      "INSERT INTO platform.enrollment_status_history(organization_id,enrollment_id,status,effective_at,actor_id) SELECT $1,id,'active',start_date::timestamp AT TIME ZONE 'America/Sao_Paulo',$4 FROM platform.enrollments WHERE organization_id=$1 AND student_id=$2 AND discipline_id=$3",
      person,
      second,
      actor,
    );
    await q(
      "INSERT INTO platform.enrollment_classes(organization_id,enrollment_id,class_id,started_at) SELECT $1,id,$3,make_date($5-1,1,1) FROM platform.enrollments WHERE organization_id=$1 AND student_id=$2 AND discipline_id=$4",
      person,
      historic,
      second,
      ago,
    );
    await q(
      `WITH lessons AS (INSERT INTO platform.class_sessions(organization_id,class_id,session_date,starts_at,ends_at,status)
      SELECT $1,$2,make_date($3-y,m,4),'12:00','13:00',CASE WHEN m=4 THEN 'cancelled' ELSE 'scheduled' END
      FROM generate_series(0,1)y,generate_series(1,4)m RETURNING *)
      INSERT INTO platform.attendance(organization_id,session_id,student_id,status,updated_by)
      SELECT $1,id,$4,CASE extract(month FROM session_date) WHEN 1 THEN 'late' WHEN 2 THEN 'absent' WHEN 3 THEN 'excused' ELSE 'present' END,$5 FROM lessons`,
      historic,
      ago,
      person,
      actor,
    );
    const {
      rows: [material],
    } = await q("SELECT id FROM platform.training_materials WHERE organization_id=$1");
    const document = {
      title: "Trilha de teste",
      description: "",
      notes: "",
      modules: [
        {
          id: uuid(),
          title: "Módulo de teste",
          notes: "",
          items: [
            {
              id: uuid(),
              title: "Material autorizado",
              kind: "material",
              ref: material.id,
              notes: "",
              required: true,
              technical: false,
            },
            {
              id: uuid(),
              title: "Referência indisponível",
              kind: "material",
              ref: uuid(),
              notes: "",
              required: true,
              technical: false,
            },
          ],
        },
      ],
    };
    await q(
      `INSERT INTO platform.curricula(organization_id,series,version,discipline_id,level_id,audience,class_ids,document,state,created_by,updated_by)
      VALUES($1,$2,1,$3,$4,'all','{}',$5,'published',$6,$6)`,
      uuid(),
      sport,
      level,
      document,
      actor,
    );
    await q(
      `WITH future AS (INSERT INTO platform.class_sessions(organization_id,class_id,session_date,starts_at,ends_at)
     VALUES($1,$2,current_date+10,'18:00','19:00') RETURNING *)
     INSERT INTO platform.attendance(organization_id,session_id,student_id,status,updated_by) SELECT $1,id,$3,'absent',$4 FROM future`,
      group,
      person,
      actor,
    );
    await q(
      `WITH exams AS (INSERT INTO platform.graduation_exams(organization_id,discipline_id,exam_date)
     SELECT $1,$2,make_date($3,1,d) FROM generate_series(5,6)d RETURNING *)
     INSERT INTO platform.exam_participants(organization_id,exam_id,student_id,result)
     SELECT $1,id,$4,CASE extract(day FROM exam_date) WHEN 5 THEN 'approved' ELSE 'pending' END FROM exams`,
      second,
      ago,
      person,
    );
    await q(
      `WITH ev AS (INSERT INTO platform.school_events(organization_id,discipline_id,name,event_type,starts_at,ends_at,registration_opens_at,registration_closes_at,created_by,state)
     SELECT $1,$2,'Seminário de teste '||d,'Teste',day,day+interval '1 hour',day-interval '5 days',day-interval '1 day',$4,'completed'
     FROM (SELECT d,make_date($3,1,d)+interval '12 hours' AS day FROM generate_series(7,8)d) x RETURNING *)
     INSERT INTO platform.school_event_registrations(organization_id,event_id,student_id,request_kind,status,attendance_status,requested_by_actor_id,participation_confirmed_at)
     SELECT $1,id,$5,'admin','confirmed',CASE WHEN name LIKE '%7' THEN 'present' ELSE 'unmarked' END,$4,CASE WHEN name LIKE '%7' THEN starts_at END FROM ev`,
      second,
      ago,
      actor,
      person,
    );
    await q(
      `WITH defs AS (INSERT INTO platform.achievement_definitions(organization_id,discipline_id,name,description,icon,audience,rule,threshold,state)
     SELECT $1,$2,'Reconhecimento de teste '||d,'Teste','Star','all','manual',1,'active' FROM generate_series(1,2)d RETURNING *)
     INSERT INTO platform.student_achievement_awards(organization_id,student_id,achievement_id,definition_snapshot,awarded_on,message,private_justification,source,revoked,created_by)
     SELECT $1,$3,id,jsonb_build_object('name',name,'disciplineId',discipline_id,'rule',rule),make_date($4,1,9),'','Interno de teste','manual',name LIKE '%2',$5 FROM defs`,
      second,
      person,
      ago,
      actor,
    );
  });
  async function admin(id) {
    const a = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    a.setDefaultTimeout(11000);
    await a.goto(origin);
    await a.getByLabel("E-mail").fill(id + "@example.test");
    await a.getByLabel("Senha").fill(password);
    await a.getByRole("button", { name: "Entrar", exact: true }).click();
    await a
      .getByRole("navigation", { name: "Navegação principal" })
      .getByRole("link", { name: "Alunos", exact: true })
      .waitFor();
    return a;
  }
  const shot = async (p, name, selector, widths = [1440, 390]) => {
    for (const width of widths) {
      await p.setViewportSize({ width, height: width < 700 ? 900 : 1000 });
      const item = p.locator(selector).first();
      await item.waitFor();
      await item.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await p.waitForTimeout(200);
      assert(
        await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
        name + " overflow " + width,
      );
      if ([390, 1440].includes(width))
        await p.screenshot({ path: dir + "/" + name + "-" + width + ".png", animations: "disabled" });
    }
  };
  const widths = [1440, 1920, 1024, 768, 430, 390, 360, 320];
  const get = (p, path, body) =>
    p.evaluate(
      async ({ path, body }) => {
        const response = await fetch(
          path,
          body
            ? {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "X-CSRF-Token": (await (await fetch("/auth/me")).json()).csrf,
                },
                body: JSON.stringify(body),
              }
            : {},
        );
        return { status: response.status, data: await response.json().catch(() => null) };
      },
      { path, body },
    );
  console.log("fixtures");
  const a = await admin(actor);
  const url = base + "/students/" + person + "/journey";
  const permission = await admin(restricted);
  assert.equal(
    (
      await get(permission, url, {
        discipline: sport,
        development: "",
        strengths: "Teste",
        guidance: "",
        shared: false,
      })
    ).status,
    403,
  );
  assert.equal((await get(permission, url)).status, 403);
  assert.equal((await get(a, url.replace(org, uuid()))).status, 403);
  await permission.close();
  console.log("permissions");
  const saveRule = {
    classes: 1,
    frequency: 50,
    proximity: null,
    interruptions: null,
    curriculum: false,
    routines: true,
    technical: "Critério de teste",
    finalReview: true,
    revision: 0,
  };
  const endpoint = base + "/levels/" + legacy + "/requirements";
  const concurrent = await Promise.all([get(a, endpoint, saveRule), get(a, endpoint, saveRule)]);
  assert.deepEqual(concurrent.map((r) => r.status).sort(), [201, 409]);
  await a.goto(origin + "/martial-arts/graduation");
  await a
    .locator("label")
    .filter({ hasText: /^Modalidade/ })
    .locator("select")
    .last()
    .selectOption(sport);
  await a.locator(".level-list li").filter({ hasText: "Faixa amarela" }).getByText("Requisitos").click();
  await a.getByLabel("Presenças mínimas").fill("1");
  await a.getByLabel("Frequência mínima").fill("50");
  await a.getByLabel("Avaliação final").check();
  await shot(a, "requisitos", "[name=frequency]", widths);
  await a.getByText("Salvar requisitos").click();
  await a.getByText("Requisitos salvos.").waitFor();
  console.log("rules");
  await a.goto(origin + "/martial-arts/students/" + person + "#jornada");
  const box = a.locator("#jornada");
  await box.getByText("Registrar feedback").click();
  for (const shared of [false, true]) {
    await box
      .getByLabel("Orientações")
      .fill(shared ? "Orientação compartilhada de teste" : "Texto interno exclusivo");
    if (shared) await box.getByLabel(/Compartilhar este/).check();
    await box.getByText("Salvar feedback").click();
    await box
      .getByText(shared ? "Orientação compartilhada de teste" : "Texto interno exclusivo", { exact: false })
      .last()
      .waitFor();
  }
  await shot(a, "feedback", "#jornada form", widths);
  console.log("notes");
  const prep = base + "/curricula/assessment/preparation";
  const monitor = async () => {
    const r = await get(a, prep);
    assert.equal(r.status, 200);
    return r.data.people;
  };
  const roster = await monitor();
  const state = (list, id) => list.find((x) => x.student === id && x.disciplineId === sport).objective.state;
  assert.deepEqual(
    [person, pending, missing].map((id) => state(roster, id)),
    ["met", "pending", "unknown"],
  );
  await a.goto(origin + "/martial-arts/exams");
  await a.getByText("Preparação para exames", { exact: true }).first().click();
  await a.getByText("Critérios objetivos cumpridos", { exact: true }).last().waitFor();
  await shot(a, "monitor", ".curr-flow .jm-results", widths);
  const filters = a.locator(".curr-filters select");
  for (const [i, value] of [sport, group, level, "pending"].entries())
    await filters.nth(i).selectOption(i === 3 ? "objectives" : value);
  assert.equal(await a.locator("article .jm-results").count(), 1);
  await a.getByText("Bruno de teste · Ficha").click();
  await a.locator("#jornada[open]").waitFor();
  const attention = base + "/curricula/assessment/attention";
  const flash = (await get(a, attention)).data;
  assert.equal(flash.met, 1);
  assert.deepEqual(flash, (await get(a, attention)).data);
  console.log("monitor");
  await fixture(2, async (q) =>
    q(
      "UPDATE platform.attendance SET status='late',revision=revision+1 WHERE organization_id=$1 AND student_id=$2 AND session_id=$3",
      pending,
      correct,
    ),
  );
  assert.equal(state(await monitor(), pending), "met");
  assert.equal((await get(a, attention)).data.met, 2);
  const desk = await get(a, url);
  assert.equal(desk.status, 200);
  assert.equal(desk.data.tracks.find((t) => t.discipline === sport).feedback.length, 2);
  await login(user);
  await open(root + "progresso/?modalidade=" + sport);
  const read = async () => {
    const r = await get(page, "/api/portal/dependents/" + person + "/progression");
    assert.equal(r.status, 200);
    return r.data.journal;
  };
  const journal = await read();
  assert.deepEqual(journal, await read());
  const p1 = journal.tracks.find((t) => t.discipline === sport),
    p2 = journal.tracks.find((t) => t.discipline === second);
  assert.equal(p1.feedback.length, 1);
  assert.equal(p1.feedback[0].level, p1.rank.name);
  assert.equal(p1.feedback[0].percent, p1.objective.stats.percent);
  assert.equal(p1.feedback[0].actor, undefined);
  assert(!JSON.stringify(journal).includes("Interno de teste"));
  assert.equal(desk.data.tracks.find((t) => t.discipline === sport).feedback[0].actor, actor);
  assert.equal(p1.feedback[0].teacher, "Docente de teste");
  assert(!JSON.stringify(journal).includes("Texto interno exclusivo"));
  assert.equal(p1.objective.state, "met");
  assert.equal(p1.objective.stats.recorded, await fixtureCount());
  async function fixtureCount() {
    let count;
    await fixture(2, async (q) => {
      const r = await q(
        "SELECT count(*)::int AS total FROM platform.attendance x JOIN platform.class_sessions s ON x.organization_id=s.organization_id AND x.session_id=s.id WHERE x.organization_id=$1 AND x.student_id=$2 AND s.class_id=$3 AND s.session_date BETWEEN current_date-70 AND current_date AND x.status<>'excused'",
        person,
        group,
      );
      count = r.rows[0].total;
    });
    return count;
  }
  assert.equal(p1.rank.next, "Etapa de teste");
  assert.equal(p2.rank.next, null);
  assert.equal(p2.feedback.length, 0);
  assert(p1.days < p1.elapsed);
  assert.equal(p2.years.length, 2);
  const promotions = (track) =>
    track.years.flatMap((y) => y.events).filter((e) => e.kind === "Graduação").map((e) => [e.day, e.label]);
  assert.deepEqual(promotions(p1), [[ago - 1 + "-01-12", "Faixa branca"]]);
  assert.deepEqual(promotions(p2), []);
  assert.deepEqual(promotions(journal), promotions(p1));
  for (const track of [p1, p2])
    assert(track.timeline.every((e, i, all) => !i || e.day <= all[i - 1].day));
  for (const r of p2.years) {
    assert.deepEqual([r.recorded, r.attended, r.percent, r.best, r.peaks], [2, 1, 50, 1, ["01"]]);
    assert.equal(
      journal.years.find((y) => y.period === r.period).recorded,
      r.recorded + (p1.years.find((y) => y.period === r.period)?.recorded ?? 0),
    );
  }
  assert.equal(p2.months.find((r) => r.period === ago + "-01").percent, 100);
  assert.equal(p2.months.find((r) => r.period === ago + "-02").percent, 0);
  for (const kind of ["Exame", "Evento", "Conquista"])
    assert.equal(p2.timeline.filter((f) => f.kind === kind).length, 1);
  assert.equal(new Set(p2.timeline.map((f) => f.kind + f.id)).size, p2.timeline.length);
  console.log("portal data");
  await page.getByRole("button", { name: /Continuar estudo.*Material autorizado/ }).waitFor();
  assert(!(await page.getByText("Referência indisponível").count()));
  await shot(page, "modalidades", ".j-filters");
  await shot(page, "jornada", ".mj", widths);
  const save2 = { ...saveRule, classes: 999, revision: 1, technical: "", routines: false };
  const rulePath = base + "/levels/" + level + "/requirements";
  assert.equal((await get(a, rulePath, save2)).status, 201);
  assert.equal((await get(a, rulePath)).data.length, 2);
  assert.equal((await get(a, endpoint)).data.length, 1);
  assert.equal(state(await monitor(), person), "pending");
  await open(root + "progresso/?modalidade=" + sport);
  await page.getByText("Consultar frequência →", { exact: true }).waitFor();
  await shot(page, "passos", ".mj-next");
  await page.locator(".j-filters select").first().selectOption(second);
  await page.locator(".j-neutral").waitFor();
  assert(!(await page.getByText("Orientação compartilhada de teste").count()));
  const button = (name) => page.locator(".mj").getByRole("button", { name, exact: true });
  await button("Linha do tempo").click();
  await shot(page, "linha", ".mj", widths);
  await button("Resumo mensal").click();
  await page.getByLabel("Mês encerrado").selectOption(ago + "-01");
  await shot(page, "mensal", ".mj", widths);
  await button("Retrospectiva").click();
  await shot(page, "anual", ".mj", widths);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator(".mj select").first().selectOption("all");
  await button("Próximo →").click();
  await button("← Anterior").click();
  await page.locator(".mj select").first().selectOption("one");
  await page.setViewportSize({ width: 390, height: 900 });
  await page.getByLabel("Ano civil").selectOption(String(ago - 1));
  assert.equal(await page.locator(".mj-story strong").innerText(), String(ago - 1));
  await page.getByLabel("Ano civil").selectOption(String(ago));
  await button("Próximo →").click();
  await page.locator(".mj-story").getByText("50%").waitFor();
  await button("Ver prévia da imagem").click();
  const img = page.locator(".mj-export img");
  await img.waitFor();
  assert.deepEqual(await img.evaluate((el) => [el.naturalWidth, el.naturalHeight]), [1080, 1920]);
  await shot(page, "previa", ".mj-export");
  const download = page.waitForEvent("download");
  await page.getByText("Baixar imagem PNG").click();
  await (await download).saveAs(dir + "/arte.png");
  while (await button("Próximo →").count()) await button("Próximo →").click();
  await button("Voltar à jornada").click();
  await page.locator(".mj-next").waitFor();
  await restart();
  const after = await read();
  assert.deepEqual(after.tracks.find((t) => t.discipline === second).years, p2.years);
  assert.equal(after.tracks.find((t) => t.discipline === sport).rank.event, p1.rank.event);
  console.log("restart");
  const notices = async () => get(page, "/api/portal/notifications");
  await Promise.all([notices(), notices()]);
  await fixture(2, async (q) => {
    const { rows } = await q(
      "SELECT source_key FROM platform.portal_notifications WHERE organization_id=$1 AND recipient_user_id=$2 AND source_key LIKE 'academic:%'",
      user,
    );
    assert(rows.some((n) => n.source_key === "academic:year:" + ago));
    assert(rows.some((n) => n.source_key.startsWith("academic:month:")));
    assert.equal(rows.length, new Set(rows.map((n) => n.source_key)).size);
    assert.equal(
      (
        await q(
          "SELECT count(*)::int AS n FROM platform.progression_events WHERE organization_id=$1 AND student_id=$2",
          person,
        )
      ).rows[0].n,
      3,
    );
  });
  await fixture(2, async (q) => {
    const { rows } = await q(
      `SELECT
        (SELECT count(*)::int FROM platform.exam_participants WHERE organization_id=$1 AND student_id=$2) AS participants,
        (SELECT count(*)::int FROM platform.student_achievement_awards WHERE organization_id=$1 AND student_id=$2) AS awards,
        (SELECT count(*)::int FROM platform.journey_rules WHERE organization_id=$1 AND actor_id=$3) AS authored`,
      person,
      actor,
    );
    assert.deepEqual(rows[0], { participants: 2, awards: 2, authored: 3 });
  });
  const annualNotice = (await notices()).data.items.find((x) => x.href?.endsWith("?resumo=" + ago));
  assert(annualNotice);
  await open(annualNotice.href);
  await page.locator(".mj-story").waitFor();
  console.log("export and deduplication");
  const byId = (id) => "/api/portal/dependents/" + id + "/progression";
  const forbidden = await page.request.get(new URL(byId(other), page.url()).href);
  assert([403, 404].includes(forbidden.status()));
  await fixture(2, async (q) => {
    await q(
      "UPDATE platform.training_materials SET state='draft',published_at=null,revision=revision+1 WHERE organization_id=$1",
    );
    await q(
      "UPDATE platform.attendance a SET status='late',revision=a.revision+1 FROM platform.class_sessions s JOIN platform.classes c ON c.id=s.class_id AND c.organization_id=s.organization_id WHERE a.organization_id=$1 AND a.student_id=$2 AND s.organization_id=a.organization_id AND s.id=a.session_id AND c.discipline_id=$3 AND s.session_date=make_date($4,2,4)",
      person,
      second,
      ago,
    );
    await q(
      "INSERT INTO platform.enrollment_status_history(organization_id,enrollment_id,status,effective_at,actor_id) SELECT $1,id,'ended',(current_date-2)::timestamp AT TIME ZONE 'America/Sao_Paulo',$4 FROM platform.enrollments WHERE organization_id=$1 AND student_id=$2 AND discipline_id=$3",
      person,
      second,
      actor,
    );
    await q(
      "UPDATE platform.enrollments SET status='ended' ,end_date=current_date-3 WHERE organization_id=$1 AND student_id=$2 AND discipline_id=$3",
      person,
      second,
    );
  });
  const shelf = await get(page, "/api/portal/curricula/" + person);
  assert.equal(shelf.status, 200);
  assert(!JSON.stringify(shelf.data).includes("Material autorizado"));
  const interrupted = (await read()).tracks.find((t) => t.discipline === second);
  assert.equal(interrupted.years[0].percent, 100);
  assert.equal(interrupted.months.find((m) => m.period === ago + "-02").percent, 100);
  assert.deepEqual(interrupted.timeline, p2.timeline);
  await fixture(2, async (q) =>
    q(
      "INSERT INTO platform.enrollments(organization_id,student_id,discipline_id,start_date,status) VALUES($1,$2,$3,current_date,'active')",
      person,
      second,
    ),
  );
  const returned = (await read()).tracks.find((t) => t.discipline === second);
  assert.equal(returned.rank.event, p2.rank.event);
  assert.equal(returned.periods.length, 2);
  assert.equal(returned.days, returned.elapsed - 2);
  assert.equal(returned.years[0].recorded, 2);
  assert.equal(returned.timeline.filter((f) => f.kind === "Conquista").length, 1);
  assert.equal(returned.timeline.filter((f) => f.kind === "Exame").length, 1);
  await page.locator(".portal-account-menu summary").click();
  await page.locator(".portal-account-menu button").click();
  await page.waitForURL("**/portal/login/");
  await login(parent);
  await open(root + "progresso/?modalidade=" + sport);
  assert(!JSON.stringify(await read()).includes("Texto interno exclusivo"));
  await page.getByText("Orientação compartilhada de teste").waitFor();
  await page.locator(".portal-dependent-select select").selectOption(other);
  await page.waitForURL((u) => u.pathname === "/portal/alunos/" + other + "/progresso/");
  await page.locator(".mj").waitFor();
  assert(!(await page.getByText("Orientação compartilhada de teste").count()));
  const child = (await get(page, byId(other))).data.journal;
  assert.equal(child.canExport, false);
  assert.equal(child.tracks.length, 1);
  await button("Retrospectiva").click();
  await page.locator(".mj-story").waitFor();
  assert.equal(await page.locator(".mj-export").count(), 0);
  await fixture(0, async (q) =>
    q(
      "UPDATE platform.portal_access SET academic_access=false WHERE organization_id=$1 AND user_id=$2 AND student_id=$3",
      parent,
      person,
    ),
  );
  const denied = await page.request.get(new URL(byId(person), page.url()).href);
  assert([403, 404].includes(denied.status()));
  console.log("historical correction, return, guardian and revocation");
}
