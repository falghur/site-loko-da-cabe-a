import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

function syntheticPng() {
  const width=64,height=48,pixels=Buffer.alloc(height*(width*3+1));
  for(let row=0;row<height;row++){const offset=row*(width*3+1);for(let col=0;col<width;col++)pixels.set([79,92,57],offset+1+col*3);}
  const crc32=input=>{let crc=0xffffffff;for(const byte of input){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^(0xedb88320&-(crc&1));}return(crc^0xffffffff)>>>0;};
  const chunk=(name,data)=>{const type=Buffer.from(name),length=Buffer.alloc(4),checksum=Buffer.alloc(4);length.writeUInt32BE(data.length);checksum.writeUInt32BE(crc32(Buffer.concat([type,data])));return Buffer.concat([length,type,data,checksum]);};
  const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=2;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),chunk("IDAT",deflateSync(pixels)),chunk("IEND",Buffer.alloc(0))]);
}

export async function testSharedAdmin({ browser, origin, automotiveOrigin, schoolPublicOrigin, apiOrigin, bridge, sqlCore, sqlSchool, fixtures }) {
  const { multiUser, organization, school, unrelated, password, hash } = fixtures;
  const singleUser = randomUUID();
  const emptyUser = randomUUID();
  const schoolTestRole = `goal10_test_${randomUUID().replaceAll("-", "")}`;
  const schoolInstructorRole = `goal10_instructor_${randomUUID().replaceAll("-", "")}`;
  const email = (id) => `${id}@example.test`;
  const testDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const testMonth = testDate.slice(0, 7);
  const testWeekday = String(new Date(`${testDate}T00:00:00Z`).getUTCDay());
  const screenshotDir = process.env.ADMIN_SCREENSHOT_DIR;
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
  const context = await browser.newContext({ viewport: { width: 375, height: 900 }, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(8_000);
  page.on("response", (response) => {
    if (response.url().includes("/payments")) console.info(`Martial Arts Chromium: resposta de pagamento ${response.status()}.`);
    if (response.url().includes("/family-groups")) void response.json().then((body) => console.info(`Martial Arts Chromium: grupo familiar ${response.status()} ${JSON.stringify(body).slice(0, 600)}`)).catch(() => {});
  });
  await page.clock.install();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.name));
  const select = page.getByRole("combobox", { name: "Organização ativa" });
  const sessionCookie = async () => (await context.cookies(origin)).find(({ name }) => name === "platform_admin_auth_session");
  const api = async (path, options = {}) => {
    const cookie = await sessionCookie();
    const headers = new Headers(options.headers);
    if (cookie) headers.set("Cookie", `${cookie.name}=${cookie.value}`);
    return fetch(origin + path, { ...options, headers });
  };
  const shot = (name) => screenshotDir && page.screenshot({ path: join(screenshotDir, `${name}.png`), animations: "disabled" });
  const heading = (name) => page.getByRole("heading", { name, exact: true }).waitFor();
  const logout = async () => {
    await page.getByRole("button", { name: "Menu da conta" }).click();
    await page.getByRole("menuitem", { name: "Sair" }).click();
    await page.waitForURL(origin + "/login");
    assert.ok(!(await sessionCookie()), "Logout deve remover o cookie de sessão.");
  };
  const submit = async (id, secret = password) => {
    await page.getByLabel("E-mail").fill(email(id));
    try {
      await page.getByLabel("Senha", { exact: true }).fill(secret);
    } catch {
      throw new Error("O Chromium não conseguiu preencher a senha de teste.");
    }
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
  };
  const setDatabaseSession = async (cookie, mode) => {
    const hash = createHash("sha256").update(cookie.value).digest("hex");
    const sql = mode === "expire"
      ? "UPDATE platform.sessions SET created_at=now()-interval '2 hours', expires_at=now()-interval '1 hour' WHERE token_hash=$1"
      : "UPDATE platform.sessions SET revoked_at=now() WHERE token_hash=$1";
    await sqlCore(async (client) => assert.equal((await client.query(sql, [hash])).rowCount, 1));
  };
  const assertViewport = async () => {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await page.getByRole("button", { name: "Menu da conta" }).evaluate((button) => getComputedStyle(button).transitionDuration), "0s");
  };
  const contrast = async () => {
    const ratio = await page.locator(".page-heading p").evaluate((node) => {
      const rgb = (value) => value.match(/\d+/g).map((value) => Number(value) / 255)
        .map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
      const luminance = (value) => rgb(value).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
      const pair = [luminance(getComputedStyle(node).color), luminance(getComputedStyle(document.body).backgroundColor)];
      return (Math.max(...pair) + .05) / (Math.min(...pair) + .05);
    });
    assert.ok(ratio >= 4.5);
  };

  try {
    await sqlCore(async (client) => {
      await client.query("INSERT INTO platform.users (id,name,email,password_hash) VALUES ($1,'Instrutor E2E',$2,$3),($4,'Conta de teste',$5,$3)",
        [singleUser, email(singleUser), hash, emptyUser, email(emptyUser)]);
      await client.query("INSERT INTO platform.memberships (user_id,organization_id,role_key) VALUES ($1,$2,'member')", [singleUser, organization]);
      await client.query("INSERT INTO platform.roles (key) VALUES ($1)", [schoolTestRole]);
      await client.query("INSERT INTO platform.role_permissions (role_key,permission_key) SELECT $1,key FROM platform.permissions WHERE key LIKE 'martial_arts.%'", [schoolTestRole]);
      await client.query("UPDATE platform.memberships SET role_key=$1 WHERE user_id=$2 AND organization_id=$3", [schoolTestRole, multiUser, school]);
      await client.query("INSERT INTO platform.roles (key) VALUES ($1)", [schoolInstructorRole]);
      await client.query("INSERT INTO platform.role_permissions (role_key,permission_key) SELECT $1,key FROM platform.permissions WHERE key IN ('martial_arts.attendance.assigned.read','martial_arts.attendance.assigned.manage')", [schoolInstructorRole]);
      await client.query("INSERT INTO platform.memberships (user_id,organization_id,role_key) VALUES ($1,$2,$3)", [singleUser, school, schoolInstructorRole]);
    });

    let release;
    const paused = new Promise((resolve) => { release = resolve; });
    await page.route("**/auth/me", async (route) => { await paused; await route.continue(); }, { times: 1 });
    await page.goto(origin + "/automotive");
    await page.getByRole("status").getByText("Verificando sessão…").waitFor();
    await shot("carregando-375");
    release();
    await page.waitForURL(origin + "/login");
    await heading("Administração");
    await page.keyboard.press("Tab");
    assert.equal(await page.getByLabel("E-mail").evaluate((input) => document.activeElement === input &&
      getComputedStyle(input).outlineStyle === "solid"), true);
    await shot("login-375");
    await page.setViewportSize({ width: 1440, height: 900 });
    await shot("login-1440");
    await page.setViewportSize({ width: 375, height: 900 });
    await submit(multiUser, "incorreta");
    await page.getByRole("alert").getByText("E-mail ou senha inválidos.").waitFor();
    await shot("login-invalido-375");

    const [challenge] = await Promise.all([
      page.waitForResponse((response) => response.url() === origin + "/auth/challenge"),
      submit(multiUser),
    ]);
    const challengeCookie = await challenge.headerValue("set-cookie");
    assert.ok(challengeCookie && ["Path=/", "SameSite=Strict", "HttpOnly"].every((attribute) =>
      challengeCookie.split("; ").slice(1).includes(attribute)), "Atributos do cookie de desafio");
    await page.waitForURL(origin + "/automotive");
    await heading("Acesso negado");
    const cookie = await sessionCookie();
    assert.ok(cookie?.httpOnly && !cookie.secure && cookie.sameSite === "Lax" && cookie.path === "/" && cookie.domain === "admin.localhost");
    assert.equal((await context.cookies(automotiveOrigin)).some(({ name }) => name === cookie.name), false);
    assert.equal(await page.evaluate(() => document.cookie.includes("platform_admin_auth_session")), false);
    assert.deepEqual((await select.locator("option").allTextContents()).sort(),
      ["Fixture Automotive", "Fixture Martial Arts", "Selecione uma organização"].sort());

    const identityResponse = await api("/auth/me");
    assert.equal(identityResponse.status, 200);
    assert.match(identityResponse.headers.get("cache-control"), /no-store/);
    const identity = await identityResponse.json();
    assert.deepEqual(Object.keys(identity).sort(), ["csrf", "email", "id", "name", "organization", "platformAdmin"]);
    const selection = (organizationId, originHeader, csrf) => api("/auth/organization/select", {
      method: "POST", body: JSON.stringify({ organizationId }),
      headers: { Origin: originHeader, "Content-Type": "application/json", ...(csrf ? { "X-CSRF-Token": csrf } : {}) },
    });
    assert.equal((await selection(unrelated, origin, identity.csrf)).status, 403);
    assert.equal((await selection(organization, origin, null)).status, 403);
    assert.equal((await selection(organization, automotiveOrigin, identity.csrf)).status, 403);
    assert.equal((await api("/auth/me", { headers: { Origin: automotiveOrigin } })).status, 403);
    const upstream = await fetch(apiOrigin + "/auth/organization/select", {
      method: "POST", headers: { Origin: automotiveOrigin, "X-Auth-Bridge": bridge, "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId: organization }),
    });
    assert.equal(upstream.status, 403);
    assert.equal((await api(`/auth/automotive/${organization}`)).status, 404);

    await select.selectOption(organization);
    await heading("Automotive");
    await page.goto(origin + "/");
    await heading("Visão geral");
    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await assertViewport();
      await contrast();
      await shot(`painel-${width}`);
    }
    await page.getByRole("button", { name: "Recolher navegação" }).click();
    assert.equal(await page.getByRole("button", { name: "Expandir navegação" }).getAttribute("aria-pressed"), "true");
    await page.getByRole("button", { name: "Expandir navegação" }).click();
    await page.getByRole("button", { name: "Usar tema escuro" }).click();
    await contrast();
    await page.reload();
    await heading("Visão geral");
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    await shot("painel-escuro-1440");
    await page.getByRole("button", { name: "Usar tema claro" }).click();

    await page.setViewportSize({ width: 375, height: 900 });
    const drawerTrigger = page.getByRole("button", { name: "Abrir navegação" });
    await drawerTrigger.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("dialog", { name: "Navegação" }).waitFor();
    await shot("navegacao-375");
    await page.keyboard.press("Escape");
    assert.equal(await drawerTrigger.evaluate((button) => document.activeElement === button), true);
    const account = page.getByRole("button", { name: "Menu da conta" });
    await account.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Sair" }).waitFor();
    await shot("conta-375");
    await page.keyboard.press("Escape");
    assert.equal(await account.evaluate((button) => document.activeElement === button), true);

    await page.goto(origin + "/martial-arts");
    await heading("Acesso negado");
    await page.goto(origin + "/");
    await heading("Fixture Automotive");
    await select.selectOption(school);
    await heading("Fixture Martial Arts");
    assert.equal(await page.getByRole("link", { name: "Automotive", exact: true }).count(), 0);
    assert.equal(await page.getByRole("heading", { name: "Fixture Automotive" }).count(), 0);
    await page.getByRole("link", { name: "Abrir Martial Arts" }).click();
    await heading("Artes marciais");
    await shot("martial-arts-375");

    // Disposable authenticated school CRUD through the real administration UI.
    const unique = randomUUID().slice(0, 8);
    await page.goto(origin + "/martial-arts/settings");
    await heading("Dados da escola");
    await page.getByLabel("Nome da escola").fill(`Escola E2E ${unique}`);
    await page.getByLabel("Apresentação").fill("Conteúdo público descartável de validação.");
    await page.getByRole("checkbox", { name: "Aceitar solicitações de aula experimental" }).check();
    await page.getByRole("checkbox", { name: "Publicar dados da escola" }).check();
    const settingsResponse = page.waitForResponse((response) => response.url().endsWith("/settings") && response.request().method() === "PUT");
    await page.getByRole("button", { name: "Salvar configurações" }).click();
    assert.equal((await settingsResponse).status(), 200, "Configuração pública deve ser salva antes de abrir o site.");
    await page.goto(schoolPublicOrigin + "/");
    await page.getByRole("link", { name: `Escola E2E ${unique}`, exact: true }).waitFor();

    await page.goto(origin + "/martial-arts/disciplines");
    await heading("Modalidades");
    await page.getByRole("button", { name: "Adicionar" }).click();
    await page.getByLabel("Nome", { exact: true }).fill(`Disciplina E2E ${unique}`);
    await page.getByLabel("Slug estável").fill(`disciplina-e2e-${unique}`);
    await page.getByLabel("Resumo").fill("Fixture descartável para validação E2E.");
    await page.getByRole("checkbox", { name: "Ativa" }).check();
    await page.getByRole("checkbox", { name: "Publicada" }).check();
    await page.getByRole("button", { name: "Criar modalidade" }).click();
    await page.getByText(`Disciplina E2E ${unique}`, { exact: true }).waitFor();
    await page.goto(schoolPublicOrigin + "/modalidades/");
    await page.getByRole("heading", { name: `Disciplina E2E ${unique}`, exact: true }).waitFor();
    const disciplineDetail = await page.goto(schoolPublicOrigin + `/modalidades/disciplina-e2e-${unique}/`);
    assert.equal(disciplineDetail?.status(), 200, "Modalidade publicada deve estar disponível sem rebuild.");
    await page.getByRole("heading", { name: `Disciplina E2E ${unique}`, exact: true }).waitFor();
    await page.goto(origin + "/martial-arts/disciplines");
    for (const width of [375, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await assertViewport();
      await shot(`goal10-modalidades-${width}`);
    }
    await page.setViewportSize({ width: 375, height: 900 });

    await page.goto(origin + "/martial-arts/instructors");
    await heading("Professores");
    const instructorOptionsResponse = page.waitForResponse((response) => response.url().includes("/instructor-users"));
    await page.getByRole("button", { name: "Adicionar" }).click();
    const instructorOptions = await instructorOptionsResponse;
    assert.equal(instructorOptions.status(), 200, `Opções de professores retornaram HTTP ${instructorOptions.status()}.`);
    await page.locator("form.stock-form").last().locator("input").first().fill(`Professor E2E ${unique}`);
    await page.getByLabel("Biografia").fill("Perfil de teste descartável.");
    await page.getByLabel("Qualificações").fill("Validação E2E");
    await page.getByRole("checkbox", { name: "Ativo" }).check();
    await page.getByRole("checkbox", { name: "Perfil público" }).check();
    await page.getByRole("checkbox", { name: `Disciplina E2E ${unique}` }).check();
    await page.locator("form.stock-form").last().locator("select").first().selectOption({ label: "Instrutor E2E" });
    await page.getByRole("button", { name: "Criar professor" }).click();
    await page.getByText(`Professor E2E ${unique}`, { exact: true }).waitFor();

    await page.goto(origin + "/martial-arts/students");
    await heading("Alunos e responsáveis");
    await page.getByText("Novo aluno", { exact: true }).click();
    await page.getByLabel("Nome completo").fill(`Aluno E2E ${unique}`);
    await page.getByLabel("Nascimento").fill("2000-01-01");
    await page.getByRole("button", { name: "Criar aluno" }).click();
    await page.getByRole("button", { name: `Aluno E2E ${unique}` }).waitFor();
    await page.getByRole("button", { name: `Aluno E2E ${unique}` }).click();
    await page.getByText("Novo responsável", { exact: true }).click();
    await page.getByLabel("Nome", { exact: true }).fill(`Responsável E2E ${unique}`);
    await page.getByLabel("Telefone internacional").fill("+5511999999999");
    await page.getByRole("button", { name: "Cadastrar responsável" }).click();
    await page.getByRole("status").getByText("Responsável cadastrado. Associe-o ao aluno.").waitFor();
    await page.getByLabel("Responsável").selectOption({ label: `Responsável E2E ${unique} · +5511999999999` });
    await page.getByLabel("Vínculo").fill("Mãe");
    await page.getByLabel("Autorizado para contato").check();
    await page.getByRole("button", { name: "Associar responsável" }).click();
    await page.getByRole("status").getByText("Vínculo atualizado.").waitFor();

    await page.goto(origin + "/martial-arts/classes");
    await heading("Turmas e horários");
    await page.getByText("Adicionar turma", { exact: true }).click();
    await page.getByLabel("Nome da turma").fill(`Turma E2E ${unique}`);
    await page.getByLabel("Modalidade").selectOption({ label: `Disciplina E2E ${unique}` });
    await page.getByLabel("Capacidade").fill("12");
    await page.getByRole("checkbox", { name: `Professor E2E ${unique}` }).check();
    await page.getByRole("button", { name: "Adicionar horário" }).click();
    await page.getByLabel("Dia").selectOption(testWeekday);
    await page.getByLabel("Início").fill("18:00");
    await page.getByLabel("Fim").fill("19:00");
    await page.getByLabel("Exibir horário no site público").check();
    await page.getByLabel("Turma ativa").check();
    const classCreateResponse = page.waitForResponse((response) => response.url().endsWith("/classes") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Criar turma" }).click();
    const classCreated = await classCreateResponse;
    assert.ok(classCreated.ok(), `Criação de turma falhou (${classCreated.status()}): ${await classCreated.text()} ${classCreated.request().postData()}`);
    await page.getByRole("status").getByText("Alterações salvas.").waitFor();
    await page.goto(schoolPublicOrigin + "/horarios/");
    await page.getByText(`Turma E2E ${unique}`, { exact: true }).last().waitFor();

    const photoAlt=`Imagem sintética E2E ${unique}`;
    await page.goto(origin+"/martial-arts/gallery");
    await heading("Galeria da escola");
    await page.getByLabel("Imagem JPEG, PNG ou WebP").setInputFiles({name:"fixture.png",mimeType:"image/png",buffer:syntheticPng()});
    await page.getByLabel("Texto alternativo").fill(photoAlt);
    await page.getByRole("checkbox",{name:/Confirmei autorização/}).check();
    const uploadedResponse=page.waitForResponse(response=>response.url().includes("/media?")&&response.request().method()==="POST");
    await page.getByRole("button",{name:"Enviar imagem"}).click();
    assert.equal((await uploadedResponse).status(),201,"Upload escolar deve armazenar foto sintética.");
    const photoCard=page.locator("article.stock-card").filter({has:page.getByRole("img",{name:photoAlt})});
    await photoCard.getByRole("checkbox",{name:"Publicar imagem autorizada"}).waitFor();
    assert.equal(await photoCard.getByRole("checkbox",{name:"Publicar imagem autorizada"}).isChecked(),false);
    await photoCard.getByRole("checkbox",{name:"Publicar imagem autorizada"}).check();
    const publishedResponse=page.waitForResponse(response=>response.url().includes("/media/")&&response.request().method()==="PATCH");
    await photoCard.getByRole("button",{name:"Salvar"}).click();
    const publication=await publishedResponse;
    if(!publication.ok())assert.fail(`Publicação de foto recusada (${publication.status()}): ${await publication.text()} ${publication.request().postData()}`);
    const mediaResponse=await api(`/admin/martial-arts/${school}/media`);
    assert.equal(mediaResponse.status,200);
    const savedMedia=(await mediaResponse.json()).find(item=>item.alt===photoAlt);
    assert.ok(savedMedia?.published,"A foto sintética deve estar publicada no estado persistido.");
    await shot("goal10-galeria-admin-375");
    await page.goto(schoolPublicOrigin+"/galeria/");
    await page.getByRole("img",{name:photoAlt,exact:true}).waitFor();
    await shot("goal10-galeria-publica-375");
    const publicImage=await page.request.get(`${schoolPublicOrigin}/media/${savedMedia.id}/medium`);
    assert.equal(publicImage.status(),200);
    assert.match(publicImage.headers()["content-type"]??"",/image\/webp/);

    await page.goto(origin + "/martial-arts/classes");
    await heading("Turmas e horários");
    await page.setViewportSize({ width: 1440, height: 900 });
    await assertViewport();
    await shot("goal10-turmas-1440");
    await page.setViewportSize({ width: 375, height: 900 });

    const inquiryName = `Consulta E2E ${unique}`;
    const inquiryPhone = `+5511${randomUUID().replace(/\D/g, "").slice(0, 9)}`;
    await page.goto(schoolPublicOrigin + "/contato/");
    await page.getByLabel("Nome", { exact: true }).fill(inquiryName);
    await page.getByLabel("WhatsApp ou telefone").fill(inquiryPhone);
    await page.getByLabel("Modalidade (opcional)").selectOption({ label: `Disciplina E2E ${unique}` });
    await page.getByLabel("Turma (opcional)").selectOption({ label: `Turma E2E ${unique} · Disciplina E2E ${unique}` });
    await page.getByLabel("Mensagem (opcional)").fill("Consulta descartável de aula experimental.");
    await page.getByRole("checkbox", { name: /Autorizo o uso dos dados/ }).check();
    await page.getByRole("button", { name: "Enviar solicitação" }).click();
    await page.getByRole("status").getByText("Solicitação recebida. A equipe poderá entrar em contato.").waitFor();

    await page.goto(origin + "/martial-arts/inquiries");
    await heading("Aulas experimentais");
    await page.getByRole("link", { name: inquiryName, exact: true }).click();
    await heading(inquiryName);
    await page.getByLabel("Data de nascimento").fill("2000-01-01");
    await page.getByLabel("Início da matrícula").fill(testDate);
    await page.locator("form.stock-form").last().locator("select").selectOption({ label: `Disciplina E2E ${unique}` });
    await page.getByRole("button", { name: "Criar aluno e matrícula" }).click();
    await page.getByText("Convertida em aluno e matrícula.", { exact: true }).waitFor();
    await page.getByText(inquiryPhone, { exact: true }).waitFor();

    await page.goto(origin + "/martial-arts/enrollments");
    await heading("Matrículas");
    await page.getByText("Nova matrícula", { exact: true }).click();
    await page.getByLabel("Aluno").selectOption({ label: `Aluno E2E ${unique}` });
    await page.getByLabel("Modalidade").selectOption({ label: `Disciplina E2E ${unique}` });
    await page.getByLabel("Data de início").fill(testDate);
    await page.getByRole("checkbox", { name: new RegExp(`Turma E2E ${unique}`) }).check();
    await page.getByRole("button", { name: "Criar matrícula" }).click();
    await page.getByRole("button", { name: `Aluno E2E ${unique}` }).waitFor();

    await page.setViewportSize({ width: 1440, height: 900 });
    const attendanceLink = page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Presenças", exact: true });
    await Promise.all([page.waitForURL("**/martial-arts/attendance"), attendanceLink.click()]);
    await heading("Presenças");
    const sessionDetails = page.locator("details").filter({ has: page.locator("summary").filter({ hasText: "Registrar sessão ou exceção de horário" }) });
    await sessionDetails.locator("summary").click();
    await sessionDetails.locator("select").first().waitFor();
    await sessionDetails.locator("select").first().selectOption({ label: `Turma E2E ${unique}` });
    await page.getByLabel("Data da sessão").fill(testDate);
    await page.getByLabel("Início").fill("18:00");
    await page.getByLabel("Fim").fill("19:00");
    const sessionResponse = page.waitForResponse(response => response.url().endsWith("/sessions") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Registrar sessão" }).click();
    assert.equal((await sessionResponse).status(), 201, "Criação de sessão realizada deve persistir.");
    const attendance = page.getByLabel(`Presença de Aluno E2E ${unique}`);
    await attendance.waitFor();
    const attendanceResponse = page.waitForResponse(response => response.url().includes("/attendance") && response.request().method() === "PUT");
    await attendance.selectOption("present");
    assert.equal((await attendanceResponse).status(), 200, "Registro de presença deve persistir.");
    await page.getByRole("status").getByText("Presença atualizada.").waitFor();
    await page.getByLabel("Turma no período").selectOption({ label: `Turma E2E ${unique}` });
    await page.getByText("presentes 1", { exact: false }).last().waitFor();
    await shot("goal10-presencas-1440");
    await page.setViewportSize({ width: 375, height: 900 });
    await shot("goal10-presencas-375");
    await page.setViewportSize({ width: 1440, height: 900 });
    const editSessionDetails = page.locator("details").filter({ has: page.locator("summary").filter({ hasText: "Editar sessão ou exceção" }) });
    await editSessionDetails.locator("summary").click();
    await editSessionDetails.getByLabel("Tipo de registro").selectOption("cancelled");
    await editSessionDetails.locator("select").nth(1).selectOption({ label: `${["Dom","Seg","Ter","Qua","Qui","Sex","Sáb"][Number(testWeekday)]} · 18:00–19:00` });
    const editedSession = page.waitForResponse(response => /\/sessions\/[0-9a-f-]{36}$/.test(new URL(response.url()).pathname) && response.request().method() === "PUT");
    await editSessionDetails.getByRole("button", { name: "Salvar sessão" }).click();
    assert.equal((await editedSession).status(), 200, "Edição da exceção de horário deve persistir.");
    await page.getByText("Sessão atualizada.", { exact: true }).waitFor();
    await page.goto(schoolPublicOrigin + "/horarios/");
    await page.getByText(`Turma E2E ${unique}`, { exact: true }).last().waitFor();
    await page.getByText("Cancelada", { exact: false }).waitFor();

    await page.goto(origin + "/martial-arts/exams");
    await heading("Exames de graduação");
    await page.locator("summary").filter({ hasText: "Novo exame" }).click();
    await page.getByLabel("Modalidade").selectOption({ label: `Disciplina E2E ${unique}` });
    await page.getByLabel("Data").fill(testDate);
    await page.getByLabel("Local", { exact: true }).fill("Dojo E2E");
    const examCreate = page.waitForResponse(response => response.url().endsWith("/exams") && response.request().method() === "POST");
    await page.getByRole("button", { name: "Criar exame" }).click();
    assert.equal((await examCreate).status(), 201, "Criação de exame de graduação deve persistir.");
    await page.getByRole("heading", { name: `${testDate} · Disciplina E2E ${unique}` }).waitFor();
    await page.locator("summary").filter({ hasText: "Registrar participante ou resultado" }).click();
    await page.getByLabel("Aluno matriculado na modalidade").selectOption({ label: `Aluno E2E ${unique}` });
    await page.getByLabel("Resultado").selectOption("approved");
    await page.getByRole("button", { name: "Salvar participante" }).click();
    await page.getByText(`Aluno E2E ${unique} · approved`, { exact: false }).waitFor();

    await page.goto(origin + "/martial-arts/graduation");
    await heading("Graduações");
    await page.getByLabel("Modalidade").selectOption({ label: `Disciplina E2E ${unique}` });
    await page.locator("summary").filter({ hasText: "Adicionar nível" }).click();
    await page.getByLabel("Nome do nível").fill(`Nível inicial E2E ${unique}`);
    await page.getByLabel("Ordem").fill("0");
    await page.getByRole("button", { name: "Criar nível" }).click();
    await page.getByRole("status").getByText("Nível cadastrado.").waitFor();
    await page.getByLabel("Nome do nível").fill(`Nível avançado E2E ${unique}`);
    await page.getByLabel("Ordem").fill("1");
    await page.getByRole("button", { name: "Criar nível" }).click();
    await page.getByRole("status").getByText("Nível cadastrado.").waitFor();
    await page.getByLabel("Aluno").selectOption({ label: `Aluno E2E ${unique}` });
    await page.locator("summary").filter({ hasText: "Registrar graduação inicial" }).click();
    await page.getByLabel("Novo nível").selectOption({ label: `Nível inicial E2E ${unique}` });
    await page.getByLabel("Data").fill(testDate);
    await page.getByRole("button", { name: "Confirmar graduação" }).click();
    await page.getByRole("status").getByText("Graduação registrada.").waitFor();
    const promotionDetails = page.locator("details").filter({ has: page.locator("summary").filter({ hasText: "Registrar promoção ou correção" }) });
    if (!(await promotionDetails.evaluate(element => element.open))) await promotionDetails.locator("summary").click();
    await page.getByLabel("Novo nível").selectOption({ label: `Nível avançado E2E ${unique}` });
    await page.getByLabel("Tipo").selectOption("promotion");
    await page.getByLabel("Data").fill(testDate);
    await page.getByLabel("Exame aprovado (opcional)").selectOption({ label: `${testDate} · Exame aprovado` });
    await page.getByRole("button", { name: "Confirmar graduação" }).click();
    await page.getByText("promoção confirmada em exame", { exact: false }).waitFor();

    await page.goto(origin + "/martial-arts/plans");
    await heading("Planos financeiros");
    await page.locator("summary").filter({ hasText: "Criar plano" }).click();
    await page.getByLabel("Nome", { exact: true }).fill(`Plano E2E ${unique}`);
    await page.getByLabel("Descrição").fill("Plano financeiro descartável.");
    await page.getByLabel("Preço em centavos").fill("3000");
    await page.getByRole("button", { name: "Criar plano" }).click();
    await page.getByRole("status").getByText("Plano criado.").waitFor();
    console.info("Martial Arts Chromium: plano criado.");
    await heading("Planos financeiros");
    const assignmentDetails = page.locator("details").filter({
      has: page.locator("summary").filter({ hasText: "Atribuir plano a aluno" }),
    });
    await assignmentDetails.locator("summary").click();
    const assignmentSelects = assignmentDetails.locator("select");
    await assignmentSelects.first().waitFor();
    await assignmentSelects.nth(0).selectOption({ label: `Aluno E2E ${unique}` });
    await assignmentSelects.nth(1).selectOption({ label: `Plano E2E ${unique}` });
    await page.getByLabel("Valor acordado em centavos").fill("3000");
    await page.getByLabel("Início").fill(testDate);
    await page.getByLabel("Dia de vencimento").fill("28");
    await page.getByRole("button", { name: "Atribuir plano" }).click();
    await page.getByText(`Aluno E2E ${unique} · Plano E2E ${unique}`, { exact: false }).last().waitFor();
    await page.getByText("Gerar cobrança recorrente", { exact: true }).click();
    await page.getByLabel("Plano atribuído").selectOption({ label: `Aluno E2E ${unique} · Plano E2E ${unique}` });
    await page.getByLabel("Período").fill(testMonth);
    await page.getByRole("button", { name: "Gerar cobrança" }).click();
    await page.getByRole("status").getByText("Cobrança gerada.").waitFor();
    console.info("Martial Arts Chromium: atribuição e cobrança recorrente geradas.");

    await page.goto(origin + "/martial-arts/finance");
    await heading("Financeiro");
    await heading("Grupos familiares");
    await page.getByLabel("Nome", { exact: true }).fill(`Grupo familiar E2E ${unique}`);
    await page.getByLabel("Ativar desconto familiar").check();
    await page.getByLabel("Percentual (0–100)").fill("10");
    await page.getByLabel("Mínimo de alunos ativos elegíveis").fill("1");
    await page.getByRole("checkbox", { name: `Aluno E2E ${unique} · active`, exact: false }).check();
    await page.getByRole("button", { name: "Salvar grupo" }).click();
    await page.getByText(`Grupo familiar E2E ${unique}`, { exact: true }).waitFor();
    await page.getByRole("button", { name: "Prévia" }).click();
    await page.getByText("1 aluno(s) elegível(is); mínimo atingido. Regra ativa.").waitFor();
    await page.setViewportSize({ width: 375, height: 900 });
    await shot("goal11_1-family-groups-375");
    await page.setViewportSize({ width: 1440, height: 900 });
    await shot("goal11_1-family-groups-1440");
    await page.setViewportSize({ width: 375, height: 900 });
    console.info("Martial Arts Chromium: grupo familiar configurado e prévia elegível verificada.");
    await page.getByRole("link", { name: "Mensalidade", exact: true }).click();
    await page.getByRole("heading", { name: "Mensalidade", exact: true }).waitFor();
    console.info("Martial Arts Chromium: detalhe da cobrança carregado.");
    await page.setViewportSize({ width: 375, height: 900 });
    await shot("goal10-financeiro-375");
    await page.setViewportSize({ width: 1440, height: 900 });
    await shot("goal10-financeiro-1440");
    await page.setViewportSize({ width: 375, height: 900 });
    assert.equal(await page.getByLabel("Valor em centavos").count(), 1, "O formulário de pagamentos deve estar disponível para o administrador.");
    await page.getByLabel("Valor em centavos").fill("1000");
    await page.getByLabel("Data").fill(testDate);
    console.info("Martial Arts Chromium: formulário do primeiro pagamento preenchido.");
    const [firstPayment] = await Promise.all([
      page.waitForResponse((response) => response.url().includes("/payments") && response.request().method() === "POST", { timeout: 10_000 }),
      page.getByRole("button", { name: "Registrar", exact: true }).click(),
    ]);
    assert.equal(firstPayment.status(), 201, `Primeiro pagamento falhou (${firstPayment.status()}).`);
    console.info("Martial Arts Chromium: primeiro pagamento recebido pelo endpoint.");
    await page.getByRole("status").getByText("Pagamento registrado.").waitFor();
    await page.getByLabel("Valor em centavos").fill("2000");
    await page.getByLabel("Data").fill(testDate);
    await page.getByRole("button", { name: "Registrar", exact: true }).click();
    await page.getByRole("status").getByText("Pagamento registrado.").waitFor();
    page.once("dialog", (dialog) => dialog.accept("Estorno de teste descartável."));
    await page.getByRole("button", { name: "Estornar" }).first().click();
    await page.getByRole("status").getByText("Pagamento estornado.").waitFor();
    await page.goto(origin + "/martial-arts/reports");
    await heading("Relatório financeiro");
    await page.getByText("R$ 20,00", { exact: true }).waitFor();
    console.info("Martial Arts Chromium: modalidade, professor, aluno, responsável, turma, matrícula, plano, cobrança, pagamento parcial/completo, estorno e relatório verificados em _test.");
    const ownerIdentity = await api("/auth/me");
    const ownerCsrf = (await ownerIdentity.json()).csrf;
    const classesResponse = await api(`/admin/martial-arts/${school}/classes?page=1`);
    assert.equal(classesResponse.status, 200);
    const e2eClass = (await classesResponse.json()).items.find(item => item.name === `Turma E2E ${unique}`);
    assert.ok(e2eClass, "A turma E2E atribuída deve estar persistida.");
    const secondSessionResponse = await api(`/admin/martial-arts/${school}/sessions`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "X-CSRF-Token": ownerCsrf }, body: JSON.stringify({ revision: 0, classId: e2eClass.id, date: testDate, startsAt: "19:00", endsAt: "20:00", status: "scheduled", substituteInstructorId: null, note: null, sourceWeeklySessionId: null, occurrenceDate: null }) });
    assert.equal(secondSessionResponse.status, 201, "Sessão atribuída para o instrutor deve ser criada em _test.");
    const secondSessionId = (await secondSessionResponse.json()).id;
    const unassignedClassResponse = await api(`/admin/martial-arts/${school}/classes`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "X-CSRF-Token": ownerCsrf }, body: JSON.stringify({ revision: 0, disciplineId: e2eClass.disciplineId, name: `Turma sem instrutor ${unique}`, minAge: null, maxAge: null, experienceLevel: null, capacity: 10, location: null, active: true, publicSchedule: false, instructorIds: [], sessions: [] }) });
    assert.equal(unassignedClassResponse.status, 201, "Turma sem instrutor deve ser criada para verificar isolamento de sessão.");
    const unassignedClassId = (await unassignedClassResponse.json()).id;
    const unassignedSessionResponse = await api(`/admin/martial-arts/${school}/sessions`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json", "X-CSRF-Token": ownerCsrf }, body: JSON.stringify({ revision: 0, classId: unassignedClassId, date: testDate, startsAt: "20:00", endsAt: "21:00", status: "scheduled", substituteInstructorId: null, note: null, sourceWeeklySessionId: null, occurrenceDate: null }) });
    assert.equal(unassignedSessionResponse.status, 201, "Sessão de turma não atribuída deve ser criada para a prova negativa.");
    const unassignedSessionId = (await unassignedSessionResponse.json()).id;
    await page.goto(origin + "/automotive");
    await heading("Acesso negado");
    await shot("acesso-negado-375");
    await page.goto(origin + "/rota-desconhecida");
    await heading("Página não encontrada");
    await select.selectOption(organization);
    await page.waitForFunction((id) => document.querySelector("select")?.value === id, organization);
    await sqlCore((client) => client.query("UPDATE platform.memberships SET is_active=false WHERE user_id=$1 AND organization_id=$2", [multiUser, organization]));
    try {
      assert.equal((await api("/auth/me")).status, 401);
      await page.reload();
      await page.waitForURL(origin + "/login");
    } finally {
      await sqlCore((client) => client.query("UPDATE platform.memberships SET is_active=true WHERE user_id=$1 AND organization_id=$2", [multiUser, organization]));
    }

    await sqlCore((client) => client.query("DELETE FROM platform.memberships WHERE user_id=$1 AND organization_id=$2", [singleUser, school]));
    await submit(singleUser);
    await heading("Fixture Automotive");
    assert.equal(await select.inputValue(), organization);
    assert.equal(await page.getByRole("link", { name: "Abrir Automotive" }).count(), 0);
    await sqlCore((client) => client.query("INSERT INTO platform.memberships (user_id,organization_id,role_key) VALUES ($1,$2,$3)", [singleUser, school, schoolInstructorRole]));
    await page.reload();
    await page.waitForFunction((id) => [...document.querySelectorAll('select[aria-label="Organização ativa"] option')].some((option) => option.value === id), school);
    await select.selectOption(school);
    await heading("Fixture Martial Arts");
    await page.getByRole("link", { name: "Abrir Martial Arts" }).click();
    await heading("Artes marciais");
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Presenças", exact: true }).click();
    await heading("Presenças");
    assert.equal(await page.getByRole("link", { name: "Turmas", exact: true }).count(), 0, "O papel instrutor não recebe gestão de turmas.");
    assert.equal(await page.getByText("Registrar sessão ou exceção de horário", { exact: true }).count(), 0, "O papel instrutor não pode criar sessões.");
    assert.equal(await page.getByText("Editar sessão ou exceção", { exact: true }).count(), 0, "O papel instrutor não pode editar sessões.");
    const instructorSessionList = await api(`/admin/martial-arts/${school}/sessions?from=${testDate.slice(0, 7)}-01&to=${testDate}`);
    assert.equal(instructorSessionList.status, 200);
    const instructorSessions = (await instructorSessionList.json()).items;
    assert.equal(instructorSessions.length, 2, "O instrutor deve ver somente sessões da turma atribuída.");
    assert.ok(instructorSessions.every(item => item.classId === e2eClass.id));
    const instructorCsrf = (await (await api("/auth/me")).json()).csrf;
    const assignedHistory = await api(`/admin/martial-arts/${school}/classes/${e2eClass.id}/attendance/history?from=${testDate}&to=${testDate}`);
    assert.equal(assignedHistory.status, 200, "O instrutor pode consultar histórico agregado da turma atribuída.");
    const assignedRoster = await api(`/admin/martial-arts/${school}/sessions/${secondSessionId}/attendance`);
    assert.equal(assignedRoster.status, 200, "O instrutor pode consultar a lista de chamada da sessão atribuída.");
    const rosterPayload = await assignedRoster.json();
    assert.ok(rosterPayload.students.some(item => item.fullName === `Aluno E2E ${unique}`));
    assert.deepEqual(Object.keys(rosterPayload.students[0]).sort(), ["fullName", "id", "preferredName", "revision", "status"].sort(), "A lista de chamada não expõe data de nascimento, contato ou campos administrativos.");
    assert.equal((await api(`/admin/martial-arts/${school}/classes/${unassignedClassId}/attendance/history?from=${testDate}&to=${testDate}`)).status, 403, "O instrutor não pode consultar histórico de turma não atribuída.");
    assert.equal((await api(`/admin/martial-arts/${school}/sessions/${unassignedSessionId}/attendance`)).status, 403, "O instrutor não pode abrir chamada de sessão não atribuída.");
    const deniedUnassignedMark = await api(`/admin/martial-arts/${school}/sessions/${unassignedSessionId}/attendance`, { method: "PUT", headers: { Origin: origin, "Content-Type": "application/json", "X-CSRF-Token": instructorCsrf }, body: JSON.stringify({}) });
    assert.equal(deniedUnassignedMark.status, 403, "O instrutor não pode alterar presença em sessão não atribuída.");
    const instructorReadMatrix = [
      ["/settings"], ["/disciplines"], ["/instructors"], ["/instructor-users"], ["/classes?page=1"],
      ["/students?page=1"], ["/guardians?page=1"], ["/students/00000000-0000-4000-8000-000000000001"],
      ["/enrollments?page=1"], ["/plans?page=1"], ["/student-plans?page=1"], ["/charges?page=1"],
      [`/financial-report?from=${testDate}&to=${testDate}&asOf=${testDate}`], ["/dashboard"], ["/dashboard/finance"],
      ["/inquiries?page=1"], ["/media"], [`/students/00000000-0000-4000-8000-000000000001/attendance?from=${testDate}&to=${testDate}`],
      ["/students/00000000-0000-4000-8000-000000000001/progression?discipline=00000000-0000-4000-8000-000000000001"],
      ["/students/00000000-0000-4000-8000-000000000001/approved-exams?discipline=00000000-0000-4000-8000-000000000001"],
      ["/family-groups?page=1"], ["/family-groups/00000000-0000-4000-8000-000000000001/preview?periodStart=2026-11-01"],
      ["/levels?discipline=00000000-0000-4000-8000-000000000001"], ["/exams?page=1"],
    ];
    for (const [path] of instructorReadMatrix) {
      const response = await api(`/admin/martial-arts/${school}${path}`);
      assert.equal(response.status, 403, `O papel instrutor não deve ler ${path}.`);
    }
    const instructorMutationMatrix = [
      ["PUT", "/settings"], ["POST", "/disciplines"], ["PUT", "/disciplines/00000000-0000-4000-8000-000000000001"],
      ["POST", "/instructors"], ["PUT", "/instructors/00000000-0000-4000-8000-000000000001"],
      ["POST", "/classes"], ["PUT", "/classes/00000000-0000-4000-8000-000000000001"],
      ["POST", "/students"], ["PUT", "/students/00000000-0000-4000-8000-000000000001"], ["POST", "/guardians"],
      ["PUT", "/guardians/00000000-0000-4000-8000-000000000001"], ["PUT", "/students/00000000-0000-4000-8000-000000000001/guardians"],
      ["POST", "/enrollments"], ["PUT", "/enrollments/00000000-0000-4000-8000-000000000001"],
      ["POST", "/plans"], ["PUT", "/plans/00000000-0000-4000-8000-000000000001"], ["POST", "/student-plans"],
      ["POST", "/charges"], ["POST", "/charges/generate"], ["PUT", "/charges/00000000-0000-4000-8000-000000000001/cancel"],
      ["POST", "/family-groups"], ["PUT", "/family-groups/00000000-0000-4000-8000-000000000001"],
      ["POST", "/charges/00000000-0000-4000-8000-000000000001/payments"], ["PUT", "/payments/00000000-0000-4000-8000-000000000001/reverse"],
      ["PUT", "/inquiries/00000000-0000-4000-8000-000000000001"], ["POST", "/inquiries/00000000-0000-4000-8000-000000000001/convert"],
      ["POST", "/levels"], ["PUT", "/levels/00000000-0000-4000-8000-000000000001"], ["POST", "/progressions"],
      ["POST", "/exams"], ["PUT", "/exams/00000000-0000-4000-8000-000000000001"],
      ["PUT", "/exams/00000000-0000-4000-8000-000000000001/participants"],
      ["PATCH", "/media/00000000-0000-4000-8000-000000000001"], ["POST", "/media?alt=Fixture"],
      ["POST", "/sessions"],
    ];
    for (const [method, path] of instructorMutationMatrix) {
      const response = await api(`/admin/martial-arts/${school}${path}`, { method, headers: { Origin: origin, "Content-Type": "application/json", "X-CSRF-Token": instructorCsrf }, body: "{}" });
      assert.equal(response.status, 403, `O papel instrutor não deve executar ${method} ${path}.`);
    }
    await page.getByRole("button", { name: `${testDate} · 19:00 · Turma E2E ${unique}` }).click();
    const instructorAttendance = page.getByLabel(`Presença de Aluno E2E ${unique}`);
    await instructorAttendance.waitFor();
    const instructorMark = page.waitForResponse(response => response.url().includes("/attendance") && response.request().method() === "PUT");
    await instructorAttendance.selectOption("late");
    assert.equal((await instructorMark).status(), 200, "O instrutor autorizado pode marcar presença na turma atribuída.");
    await page.getByRole("status").getByText("Presença atualizada.").waitFor();
    const deniedEdit = await api(`/admin/martial-arts/${school}/sessions/${secondSessionId}`, { method: "PUT", headers: { Origin: origin, "Content-Type": "application/json", "X-CSRF-Token": instructorCsrf }, body: JSON.stringify({}) });
    assert.equal(deniedEdit.status, 403, "A API deve negar edição de sessão ao papel instrutor.");
    console.info("Martial Arts Chromium: usuário instrutor isolado à turma atribuída; presença permitida, gestão de turma, alunos privados, financeiro e edição de sessão negados.");
    await sqlCore((client) => client.query("DELETE FROM platform.memberships WHERE user_id=$1 AND organization_id=$2", [singleUser, school]));
    await setDatabaseSession(await sessionCookie(), "expire");
    await page.goto(origin + "/");
    await page.waitForURL(origin + "/login");

    await submit(emptyUser);
    await heading("Nenhuma organização disponível");
    await page.setViewportSize({ width: 375, height: 900 });
    await shot("sem-organizacao-375");
    assert.equal(await select.count(), 0);
    const revoked = await sessionCookie();
    await setDatabaseSession(revoked, "revoke");
    await page.clock.fastForward(31_000);
    await page.waitForURL(origin + "/login");
    await page.getByText("Sua sessão terminou. Entre novamente.").waitFor();
    await submit(emptyUser);
    await heading("Nenhuma organização disponível");
    await logout();
    await page.goto(origin + "/automotive");
    await page.waitForURL(origin + "/login");
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage)), ["admin-theme"]);

    await page.route("**/auth/me", (route) => route.fulfill({ status: 503 }), { times: 1 });
    await page.reload();
    await heading("Painel indisponível");
    await page.setViewportSize({ width: 375, height: 900 });
    await shot("erro-375");
    await page.getByRole("button", { name: "Tentar novamente" }).click();
    await heading("Administração");

    assert.deepEqual(errors, []);
    console.info("Admin Chromium: autenticação, escopo, navegação, tema e quatro larguras verificados.");
  } finally {
    await context.close();
    try {
      await sqlSchool(async (client) => {
        await client.query("BEGIN");
        try {
          const { rows: tables } = await client.query("SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='platform' AND column_name='organization_id'");
          const names = new Set(tables.map(({ table_name }) => table_name));
          const { rows: foreignKeys } = await client.query(`
            SELECT child.relname AS child,parent.relname AS parent
            FROM pg_constraint constraint_row
            JOIN pg_class child ON child.oid=constraint_row.conrelid
            JOIN pg_namespace child_schema ON child_schema.oid=child.relnamespace
            JOIN pg_class parent ON parent.oid=constraint_row.confrelid
            JOIN pg_namespace parent_schema ON parent_schema.oid=parent.relnamespace
            WHERE constraint_row.contype='f' AND child_schema.nspname='platform' AND parent_schema.nspname='platform'
          `);
          const children = new Map([...names].map((name) => [name, []]));
          for (const { child, parent } of foreignKeys) if (names.has(child) && names.has(parent)) children.get(parent).push(child);
          const ordered = [], visited = new Set(), visiting = new Set();
          const visit = (name) => {
            if (visited.has(name)) return;
            if (visiting.has(name)) throw new Error("Ciclo inesperado na hierarquia de limpeza das fixtures escolares.");
            visiting.add(name);
            for (const child of children.get(name) ?? []) visit(child);
            visiting.delete(name);
            visited.add(name);
            ordered.push(name);
          };
          for (const name of names) visit(name);
          for (const name of ordered) await client.query(`DELETE FROM platform."${name.replaceAll('"', '""')}" WHERE organization_id=$1`, [school]);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
      });
    } finally {
      await sqlCore(async (client) => {
        await client.query("DELETE FROM platform.sessions WHERE user_id=ANY($1)", [[singleUser, emptyUser]]);
        await client.query("DELETE FROM platform.memberships WHERE user_id=$1", [singleUser]);
        await client.query("DELETE FROM platform.users WHERE id=ANY($1)", [[singleUser, emptyUser]]);
        await client.query("UPDATE platform.memberships SET role_key='member' WHERE user_id=$1 AND organization_id=$2", [multiUser, school]);
        await client.query("DELETE FROM platform.role_permissions WHERE role_key=$1", [schoolTestRole]);
        await client.query("DELETE FROM platform.roles WHERE key=$1", [schoolTestRole]);
        await client.query("DELETE FROM platform.role_permissions WHERE role_key=$1", [schoolInstructorRole]);
        await client.query("DELETE FROM platform.roles WHERE key=$1", [schoolInstructorRole]);
      });
    }
  }
}
