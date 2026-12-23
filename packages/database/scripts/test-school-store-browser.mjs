import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { mkdir } from "node:fs/promises";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { connect, domains, isTest, required, settings, verifyTarget, withClient } from "./config.mjs";

if (!isTest) throw new Error("Use exclusivamente o cluster isolado de teste.");
const core = settings(domains[0]);
const school = settings(domains[2]);
const origin = "http://admin.localhost:5173";
const api = "http://127.0.0.1:3000";
const [org, otherOrg, manager, restricted, student, discipline] = Array.from({ length: 6 }, randomUUID);
const password = randomBytes(24).toString("base64url");
const hash = await hashAdminPassword(password);
const browserOrigin = { AUTH_SECRET: randomBytes(32).toString("base64url"), ADMIN_AUTH_BRIDGE_KEY: randomBytes(32).toString("base64url"), ADMIN_AUTH_ORIGIN: origin };
const screenshotDir = process.env.ADMIN_SCREENSHOT_DIR;

async function use(target, work) {
  const client = connect(target.database, target.migrator, required(`PLATFORM_${target === core ? "CORE" : "MARTIAL_ARTS"}_MIGRATOR_PASSWORD`));
  return withClient(client, async (db) => { await verifyTarget(db, target.database); return work(db); });
}

await use(core, async (db) => {
  const roles = [`store_smoke_${org}`, `martial_arts_instructor_smoke_${org}`];
  await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Escola fictícia de teste','martial_arts')", [org]);
  await db.query("INSERT INTO platform.organizations(id,name,kind) VALUES ($1,'Outra escola sintética','martial_arts')", [otherOrg]);
  for (const [index, id] of [manager, restricted].entries()) {
    await db.query("INSERT INTO platform.roles(key) VALUES ($1)", [roles[index]]);
    const permissions = ["students.read", ...(index ? ["attendance.assigned.read", "attendance.assigned.manage"] : ["charges.manage"])]
      .map(key => `martial_arts.${key}`);
    await db.query("INSERT INTO platform.role_permissions SELECT $1, unnest($2::text[])", [roles[index], permissions]);
    await db.query("INSERT INTO platform.users(id,name,email,password_hash) VALUES ($1,'Operador de teste',$2,$3)", [id, `${id}@example.test`, hash]);
    await db.query("INSERT INTO platform.memberships(user_id,organization_id,role_key) VALUES ($1,$2,$3)", [id, org, roles[index]]);
  }
});
await use(school, async db => {
  await db.query("INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES ($1,$2,'Aluno sintético','2000-01-01')", [org, student]);
});

const publicOrigin = 'http://localhost:4322';
const publicEnv = {
  AUTH_BRIDGE_KEY: randomBytes(32).toString('base64url'), MARTIAL_ARTS_APP_ORIGIN: publicOrigin,
  MARTIAL_ARTS_PUBLIC_API_ORIGIN: api, MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID: org,
};
await use(school, async db => {
  await db.query("INSERT INTO platform.school_settings (organization_id,name,published,updated_by) VALUES ($1,'Escola sintética',true,$2)", [org, manager]);
  await db.query("INSERT INTO platform.disciplines (organization_id,id,slug,name,published) VALUES ($1,$2,'modalidade-sintetica','Modalidade sintética',true)", [org, discipline]);
});
const children = [
  spawn(process.execPath, ['node_modules/astro/bin/astro.mjs', 'dev', '--host', '127.0.0.1', '--port', '4322'],
    { cwd: '/workspace/apps/martial-arts-web', env: { ...process.env, ...publicEnv }, stdio: 'ignore' }),
  spawn(process.execPath, ["--import","tsx","src/main.ts"], { cwd: "/workspace/apps/api", env: {...process.env,...browserOrigin,...publicEnv,NODE_ENV:"test"}, stdio:["ignore","ignore","inherit"] }),
  spawn(process.execPath, ["node_modules/vite/bin/vite.js"], { cwd: "/workspace/apps/admin", env:{...process.env,...browserOrigin,ADMIN_AUTH_API_TARGET:api},stdio:"ignore" }),
];
async function ready(url) {
  for (let attempt = 0; attempt < 80; attempt++) {
    if ((await fetch(url,{signal:AbortSignal.timeout(1500)}).catch(()=>null))?.ok) return;
    await new Promise((resolve)=>setTimeout(resolve,125));
  }
  throw Error(`Serviço de teste indisponível: ${url}`);
}
const { chromium } = createRequire("/opt/browser/package.json")("playwright-core");
let browser;
try {
  await Promise.all([ready(api+"/health/ready"),ready(origin+"/login"),ready(publicOrigin+"/loja/")]);
  if (screenshotDir) await mkdir(screenshotDir,{recursive:true});
  browser = await chromium.launch({executablePath:"/usr/bin/chromium",args:["--no-sandbox"]});
  async function login(id) {
    const page=await browser.newPage({viewport:{width:1440,height:900}});
    await page.goto(origin);
    await page.getByLabel("E-mail").fill(`${id}@example.test`);
    await page.getByLabel("Senha").fill(password);
    await page.getByRole("button",{name:"Entrar",exact:true}).click();
    await page.getByRole("navigation",{name:"Navegação principal"}).getByRole("link",{name:"Alunos",exact:true}).waitFor();
    return page;
  }
  async function capture(page, name) {
    if (screenshotDir) await page.screenshot({path:`${screenshotDir}/${name}.png`});
  }
  const page = await login(manager);
  const initialIdentity = await page.evaluate(async () => (await (await fetch('/auth/me')).json()));
  assert.equal(initialIdentity.organization.permissions.some(key => key.startsWith('martial_arts.store.')), false,
    'Sessão nova não deve receber permissões de loja antes da atualização do papel');
  const storePermissions = [
    'martial_arts.store.products.read', 'martial_arts.store.products.manage', 'martial_arts.store.categories.manage',
    'martial_arts.store.inventory.read', 'martial_arts.store.inventory.manage', 'martial_arts.store.sales.read',
    'martial_arts.store.sales.manage', 'martial_arts.store.orders.read', 'martial_arts.store.orders.manage',
    'martial_arts.store.discounts.apply', 'martial_arts.store.payments.record', 'martial_arts.store.financial.correct',
    'martial_arts.store.reports.cost', 'martial_arts.store.settings.manage',
  ];
  await use(core, db => db.query(`INSERT INTO platform.role_permissions(role_key,permission_key)
    SELECT $1, unnest($2::text[]) ON CONFLICT DO NOTHING`, [`store_smoke_${org}`, storePermissions]));
  const refreshedIdentity = await page.evaluate(async () => (await (await fetch('/auth/me')).json()));
  assert.equal(refreshedIdentity.id, initialIdentity.id, 'A atualização de permissões deve manter a sessão existente');
  assert.equal(refreshedIdentity.organization.permissions.includes('martial_arts.store.settings.manage'), true,
    'GET /auth/me deve expor permissões novas na sessão atual');
  await page.getByRole('link', { name: 'Loja', exact: true }).waitFor({ timeout: 40_000 });
  await page.goto(origin + '/martial-arts/store');
  await page.waitForTimeout(1000);
  await page.getByRole('heading', { name: 'Produtos da loja', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Cadastrar produto', exact: true }).waitFor();
  const open = path => page.goto(origin + '/martial-arts/store/' + path);
  const button = name => page.getByRole('button', { name, exact: true });
  if (process.env.STORE_SETTINGS_ONLY === '1') {
    await open('products');
    for (const [action, persisted] of [
      ['Habilitar vitrine', 'Desabilitar vitrine'],
      ['Desabilitar vitrine', 'Habilitar vitrine'],
    ]) {
      const saved = page.waitForResponse(response =>
        response.url().endsWith('/store/settings') && response.request().method() === 'PUT');
      await button(action).click();
      assert.equal((await saved).status(), 200);
      await page.reload();
      await button(persisted).waitFor();
    }
    console.log('A configuração da vitrine foi habilitada e desabilitada pelo painel e persistiu após recarregar.');
    process.exitCode = 0;
  } else {
  await open('categories');
  await button('Nova categoria').click();
  await page.getByLabel('Nome', { exact: true }).fill('Categoria sintética');
  await button('Salvar categoria').click();
  await page.getByRole('cell', { name: 'Categoria sintética' }).waitFor();
  await page.getByRole('row', { name: /Categoria sintética/ }).getByRole('button', { name: 'Editar' }).click();
  await page.getByLabel('Nome', { exact: true }).fill('Categoria sintética editada');
  await button('Salvar categoria').click();
  await page.getByRole('cell', { name: 'Categoria sintética editada' }).waitFor();
  await button('Usar tema escuro').click();
  await page.waitForTimeout(200);
  const darkBackColors = await page.locator('.school-back').evaluate(element => {
    const style = getComputedStyle(element);
    const probe = document.createElement('span');
    probe.style.color = 'var(--foreground)';
    probe.style.backgroundColor = 'var(--surface)';
    document.body.append(probe);
    const expected = getComputedStyle(probe);
    const colors = { color: style.color, foreground: expected.color, background: style.backgroundColor, surface: expected.backgroundColor };
    probe.remove();
    return colors;
  });
  assert.equal(darkBackColors.color, darkBackColors.foreground);
  assert.equal(darkBackColors.background, darkBackColors.surface);
  await capture(page, 'painel-tema-escuro');
  await button('Usar tema claro').click();
  await open('products');
  await button('Cadastrar produto').click();
  await page.getByLabel('Nome', { exact: true }).fill('Produto sintético');
  await page.getByLabel('Endereço público').fill('produto-sintetico');
  await page.locator('select[name=category]').selectOption({ label: 'Categoria sintética editada' });
  await page.getByLabel('Formato do produto').selectOption('variants');
  await page.getByLabel('Atributo 1').fill('tamanho');
  await page.getByLabel('tamanho', { exact: true }).fill('P');
  await page.getByLabel('SKU', { exact: true }).fill('TESTE-13C');
  await page.getByLabel('Preço (R$)', { exact: true }).fill('100,00');
  await page.getByLabel('Aceitar pedidos pelo site').check();
  await page.getByLabel('Modalidade sintética').check();
  await button('Salvar rascunho e adicionar fotos').click();
  await page.getByRole('heading', { name: 'Fotos do produto', exact: true }).waitFor();
  const productId = await page.evaluate(async organizationId => {
    const response = await fetch(`/admin/martial-arts/${organizationId}/store/products?search=Produto%20sint%C3%A9tico&page=1`);
    return (await response.json()).items[0].id;
  }, org);
  const financialAccess = await page.evaluate(async ({ organizationId, itemId }) =>
    (await fetch(`/admin/martial-arts/${organizationId}/store/products/${itemId}/costs`)).status,
  { organizationId: org, itemId: productId });
  assert.equal(financialAccess, 200, 'Proprietário autorizado deve acessar relatórios financeiros de loja');
  const crossOrganization = await page.evaluate(async organizationId =>
    (await fetch(`/admin/martial-arts/${organizationId}/store/products?search=&page=1`)).status, otherOrg);
  assert.ok([403, 404].includes(crossOrganization), 'Acesso cruzado entre escolas não foi bloqueado');
  await page.getByLabel('Resumo', { exact: true }).fill('Resumo atualizado em teste');
  await button('Salvar alterações').click();
  await page.getByText('Produto atualizado.').waitFor();
  const photoForm = page.getByRole('group', { name: 'Adicionar fotos ao rascunho', exact: true });
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    const context = canvas.getContext('2d');
    context.fillStyle = '#927353';
    context.fillRect(0, 0, 64, 48);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await photoForm.locator('input[type=file]').setInputFiles([
    { name: 'produto-sintetico.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
    { name: 'produto-sintetico-2.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') },
  ]);
  await photoForm.getByLabel('Texto alternativo').nth(0).fill('Foto sintética da loja');
  await photoForm.getByLabel('Texto alternativo').nth(1).fill('Segunda foto sintética');
  await photoForm.getByRole('checkbox').check();
  await photoForm.getByRole('button', { name: 'Enviar 2 fotos' }).click();
  const thumbnail = page.getByRole('img', { name: 'Foto sintética da loja' });
  await thumbnail.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => [...document.images].some(image =>
    image.alt === 'Foto sintética da loja' && image.complete && image.naturalWidth > 0));
  await page.getByRole('img', { name: 'Segunda foto sintética' }).waitFor();
  await page.getByText('2 fotos enviadas com sucesso.').waitFor();
  const secondPhoto = page.locator('.store-photo-card').nth(1);
  await secondPhoto.getByLabel('Usar como capa').check();
  await secondPhoto.getByLabel('Ordem').fill('0');
  await secondPhoto.getByRole('button', { name: 'Salvar texto, capa e ordem' }).click();
  await page.getByText('Fotos atualizadas.').waitFor();
  await page.getByRole('heading', { name: 'Fotos do produto', exact: true }).scrollIntoViewIfNeeded();
  await capture(page, 'painel-foto-produto-desktop-claro');
  await page.keyboard.press("Escape");
  await button("Usar tema escuro").click();
  await page.setViewportSize({width:375,height:900});
  await button("Editar").first().click();
  await page.getByRole("heading",{name:"Fotos do produto",exact:true}).scrollIntoViewIfNeeded();
  await capture(page,"painel-foto-produto-mobile-escuro");
  await page.keyboard.press("Escape");
  await page.setViewportSize({width:1440,height:900});
  await button("Usar tema claro").click();
  await button("Editar").first().click();
  const variantForm = page.getByRole('group', { name: 'Nova combinação' });
  await variantForm.getByLabel('tamanho').fill('G');
  await variantForm.getByLabel('SKU').fill('TESTE-13C-G');
  await variantForm.getByRole('button', { name: 'Salvar nova combinação' }).click();
  await page.waitForFunction(async ({ organizationId, itemId }) => {
    const response = await fetch(`/admin/martial-arts/${organizationId}/store/products/${itemId}/sellables`);
    return response.ok && (await response.json()).some(row => row.sku === 'TESTE-13C-G');
  }, { organizationId: org, itemId: productId });
  await open('inventory');
  await page.getByRole('row', { name: /TESTE-13C 0 0 0 0 Esgotado/ }).getByRole('button', { name: 'Abrir estoque' }).click();
  await page.getByLabel('Quantidade a adicionar ou retirar').fill('3');
  await page.getByLabel('Justificativa').fill('Entrada sintética');
  await button('Registrar movimentação').click();
  await page.getByText('Movimentação registrada.').waitFor();
  await open('sales/new');
  await page.getByRole('button', { name: /Adicionar Produto sintético/ }).click();
  await page.getByLabel('Aluno da cobrança').selectOption(student);
  await page.getByLabel('Valor recebido (R$)').fill('40,00');
  await button('Registrar venda').click();
  await page.getByRole('heading', { name: 'Comprovante interno de venda' }).waitFor();
  await page.getByText('Total R$ 100,00', { exact: true }).waitFor();
  const paymentId = await use(school, async db => {
    const { rows } = await db.query(`
      SELECT c.kind, c.original_cents, p.amount_cents, p.id
      FROM platform.store_sales s
      JOIN platform.charges c ON c.organization_id=s.organization_id AND c.id=s.charge_id
      JOIN platform.payments p ON p.organization_id=c.organization_id AND p.charge_id=c.id
      WHERE s.organization_id=$1 AND s.student_id=$2
    `, [org, student]);
    assert.deepEqual(rows.map(({ kind, original_cents, amount_cents }) => ({ kind, original_cents, amount_cents })),
      [{ kind: 'store', original_cents: '10000', amount_cents: '4000' }]);
    return rows[0].id;
  });
  const authorizedPaymentCorrection = await page.evaluate(async ({ organizationId, id }) => {
    const csrf = (await (await fetch('/auth/me')).json()).csrf;
    const response = await fetch(`/admin/martial-arts/${organizationId}/payments/${id}/reverse`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf },
      body: JSON.stringify({ revision: 1, reason: 'Verificação autorizada da loja' }),
    });
    return { status: response.status, body: await response.text() };
  }, { organizationId: org, id: paymentId });
  assert.equal(authorizedPaymentCorrection.status, 200,
    `Proprietário com permissão financeira da loja deve poder corrigir: ${authorizedPaymentCorrection.body}`);
  await use(school, async db => {
    const { rows } = await db.query('SELECT reversed_at FROM platform.payments WHERE organization_id=$1 AND id=$2', [org, paymentId]);
    assert.ok(rows[0].reversed_at, 'Correção autorizada deve ficar registrada no pagamento');
  });
  await capture(page, 'painel-comprovante');
  await open('inventory');
  await page.getByRole('row', { name: /TESTE-13C-G 0 0 0 0 Esgotado/ }).getByRole('button', { name: 'Abrir estoque' }).click();
  await page.getByLabel('Quantidade a adicionar ou retirar').fill('2');
  await page.getByLabel('Justificativa').fill('Entrada sintética da segunda variação');
  await button('Registrar movimentação').click();
  await page.getByText('Movimentação registrada.').waitFor();
  const [baseId, secondId] = await use(school, async db => {
    await db.query("INSERT INTO platform.store_sellables(organization_id,product_id,sku,attributes) VALUES ($1,$2,'TESTE-13C-X','{\"tamanho\":\"X\"}')",[org,productId]);
    const { rows } = await db.query("SELECT id FROM platform.store_sellables WHERE organization_id=$1 AND sku IN ('TESTE-13C','TESTE-13C-G') ORDER BY sku", [org]);
    return rows.map(row=>row.id);
  });

  await open('products');
  await button('Publicar na loja').click();
  await button('Retirar da vitrine').waitFor();
  await button('Habilitar vitrine').click();
  await button('Desabilitar vitrine').waitFor();
  const customer = await browser.newPage();
  const widths = [375, 768, 1024, 1440];
  for (const width of widths) {
    await customer.setViewportSize({ width, height: 950 });
    await customer.goto(publicOrigin + '/loja/?modalidade=' + discipline);
    await customer.getByRole('link', { name: 'Produto sintético' }).waitFor();
    assert.equal(await customer.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Catálogo transborda em ${width}px`);
    await capture(customer, `catalogo-modalidade-${width}`);
    await customer.goto(publicOrigin + '/loja/produto-sintetico/');
    await customer.getByText('Modalidade sintética').waitFor();
    await customer.locator('.photo-thumbnails button').count().then(count => assert.equal(count, 2));
    assert.equal(await customer.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Detalhe transborda em ${width}px`);
    await capture(customer, `produto-${width}`);
  }
  await customer.setViewportSize({ width: 1440, height: 950 });
  await customer.goto(publicOrigin + '/loja/produto-sintetico/');
  await customer.getByRole('button',{name:'Escolher opção e quantidade'}).click();
  await customer.locator('#variation').selectOption(baseId);
  await customer.getByRole('button', { name: 'Adicionar ao carrinho' }).click();
  await customer.waitForURL('**/loja/carrinho/');
  await customer.goto(publicOrigin + '/loja/produto-sintetico/');
  await customer.getByRole('button',{name:'Escolher opção e quantidade'}).click();
  await customer.locator('#variation').selectOption(secondId);
  await customer.getByLabel('Quantidade', { exact: true }).fill('2');
  await customer.getByRole('button', { name: 'Adicionar ao carrinho' }).click();
  await customer.waitForURL('**/loja/carrinho/');
  await customer.locator('#cart-items li').nth(1).waitFor();
  assert.equal(await customer.locator('#cart-items li').count(), 2);

  for (const width of widths) {
    await customer.setViewportSize({ width, height: 950 });
    await customer.goto(publicOrigin + '/loja/carrinho/');
    await customer.locator('#cart-items li').filter({ hasText: 'Produto sintético — P' }).waitFor();
    assert.equal(await customer.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `Carrinho transborda em ${width}px`);
    await capture(customer, `carrinho-pedido-${width}`);
  }
  await customer.setViewportSize({ width: 1440, height: 950 });
  await customer.goto(publicOrigin + '/loja/carrinho/');
  await customer.getByLabel('Nome', { exact: true }).fill('Cliente sintético');
  await customer.getByLabel('WhatsApp ou telefone').fill('42999999999');
  await customer.getByRole('checkbox').check();
  await customer.getByRole('button', { name: 'Enviar pedido' }).click();
  await customer.getByText(/Pedido recebido. Referência/).waitFor();
  await open('orders');
  await button('Abrir pedido').click();
  await button('Confirmar e reservar').click();
  await page.getByText(/Reserva até/).waitFor();
  page.once('dialog',dialog=>dialog.accept());
  await button('Registrar pagamento e liberar retirada').click();
  await button('Confirmar retirada').waitFor();
  await use(school,async db=>{
    const {rows}=await db.query("SELECT status FROM platform.store_orders WHERE organization_id=$1 AND customer_name='Cliente sintético'",[org]);
    assert.deepEqual(rows,[{status:"ready"}]);
  });
  page.once('dialog',dialog=>dialog.accept());
  await button('Confirmar retirada').click();
  await page.getByRole('cell', { name: 'Concluído', exact: true }).waitFor();
  await use(school, async db=>{
    const {rows}=await db.query(`SELECT i.sku,i.quantity FROM platform.store_order_items i
      JOIN platform.store_orders o ON o.organization_id=i.organization_id AND o.id=i.order_id
      WHERE o.organization_id=$1 AND o.customer_name='Cliente sintético' ORDER BY i.sku`,[org]);
    assert.deepEqual(rows,[{sku:'TESTE-13C',quantity:1},{sku:'TESTE-13C-G',quantity:2}]);
  });

  const paidOrder=await use(school,async db=>{
    const {rows:[order]}=await db.query("SELECT id,revision FROM platform.store_orders WHERE organization_id=$1 AND customer_name='Cliente sintético'",[org]);
    return order;
  });
  const repeats=await page.evaluate(async ({org,paidOrder})=>{
    const csrf=(await (await fetch('/auth/me')).json()).csrf;
    return Promise.all(['complete','pickup','pickup'].map(async action=>{
      const body=action==='complete'?{paymentMethod:'cash',awaitPickup:true,revision:paidOrder.revision-2}:{revision:paidOrder.revision-1};
      return (await fetch(`/admin/martial-arts/${org}/store/orders/${paidOrder.id}/${action}`,{
        method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:JSON.stringify(body)
      })).ok;
    }));
  },{org,paidOrder});
  assert.deepEqual(repeats,[true,true,true]);
  await use(school,async db=>{
    const {rows}=await db.query(`SELECT 1 FROM platform.store_sales s
      JOIN platform.store_order_pickups p USING (organization_id,order_id)
      WHERE s.organization_id=$1 AND s.order_id=$2`,[org,paidOrder.id]);
    assert.equal(rows.length,1);
  });
  await capture(page, 'painel-pedido-concluido');
  await customer.goto(publicOrigin + '/loja/produto-sintetico/');
  await customer.getByRole('button',{name:'Escolher opção e quantidade'}).click();
  await customer.locator('#variation').selectOption(baseId);
  await customer.getByLabel('Quantidade', { exact: true }).fill('1');
  await customer.getByRole('button', { name: 'Solicitar reserva', exact: true }).click();
  await customer.waitForURL('**/loja/carrinho/?reserva=1');
  await customer.getByLabel('Nome', { exact: true }).fill('Cliente cancelamento');
  await customer.getByLabel('WhatsApp ou telefone').fill('42999999998');
  await customer.getByRole('checkbox').check();
  await customer.getByRole('button', { name: 'Enviar pedido' }).click();
  await customer.getByText(/Pedido recebido. Referência/).waitFor();
  await open('orders');
  await page.getByLabel('Buscar pedido').fill('Cliente cancelamento');
  await button('Abrir pedido').click();
  await button('Confirmar e reservar').click();
  await page.getByText(/Reserva até/).waitFor();
  page.once('dialog', dialog => void dialog.accept());
  await button('Cancelar pedido').click();
  await page.getByRole('cell', { name: 'Cancelado', exact: true }).waitFor();
  await use(school, async db => {
    const { rows } = await db.query(`
      SELECT i.physical, i.reserved,
        (SELECT kind FROM platform.store_inventory_movements m
          WHERE m.organization_id=i.organization_id AND m.sellable_id=i.id
          ORDER BY m.created_at DESC LIMIT 1) AS last_movement
      FROM platform.store_sellables i WHERE i.organization_id=$1 AND i.sku='TESTE-13C'
    `, [org]);
    assert.deepEqual(rows, [{ physical: 1, reserved: 0, last_movement: 'release' }]);
  });
  await capture(page, 'painel-pedido-cancelado');
  await customer.goto(publicOrigin + '/loja/produto-sintetico/');
  await customer.getByRole('button',{name:'Consultar disponibilidade'}).click();
  await customer.locator('#unavailable-variation').selectOption(secondId);
  await customer.getByRole('dialog').getByRole('button', { name: 'Consultar disponibilidade' }).click();
  await customer.waitForURL('**/loja/carrinho/?consulta=1');
  await customer.getByLabel('Nome', { exact: true }).fill('Consulta sintética');
  await customer.getByLabel('WhatsApp ou telefone').fill('42999999997');
  await customer.getByRole('checkbox').check();
  await customer.getByRole('button', { name: 'Enviar consulta' }).click();
  await customer.getByText(/Consulta recebida. Referência/).waitFor();
  await open('orders');
  await page.getByLabel('Buscar pedido').fill('Consulta sintética');
  await page.getByRole('cell', { name: 'Consulta de disponibilidade' }).waitFor();
  await button('Abrir pedido').click();
  await button('Converter em pedido e reservar').waitFor();
  await capture(page, 'painel-consulta-disponibilidade');
  const denied = await login(restricted);
  assert.equal(await denied.getByRole('link', { name: 'Loja', exact: true }).count(), 0,
    'Instrutor sem permissões da loja não deve ver o módulo');
  const deniedCost = await denied.evaluate(async ({ organizationId, itemId }) =>
    (await fetch(`/admin/martial-arts/${organizationId}/store/products/${itemId}/costs`)).status,
  { organizationId: org, itemId: productId });
  assert.equal(deniedCost, 403, 'Instrutor sem permissão financeira não deve acessar custos');
  await denied.goto(origin + '/martial-arts/store/sales');
  await denied.getByText('Acesso negado', { exact: true }).waitFor();
  console.log('Chromium: categoria, produto, upload, miniatura, estoque, venda, pedidos concluído e cancelado, reserva liberada e acesso negado.');
  }
} finally {
  await browser?.close();
  for (const child of children) child.kill();
}
