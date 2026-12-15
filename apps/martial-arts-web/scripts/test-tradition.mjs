// Isolated public frontend, deterministic loopback API, no commercial writes.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(process.env.BROWSER_PACKAGE ?? '/opt/browser/package.json')('playwright-core');
const discipline = {
  id:randomUUID(), slug:'shen-zhen-tao', name:'Modalidade de teste', summary:'', description:'', history:'',
  benefits:'', audience:'', displayOrder:0, photoMediaId:null, photoWidth:null, photoHeight:null, photoAlt:null,
};
const school = {
  name:'Escola de teste', introduction:'', history:'', philosophy:'', valuesText:'', homepageText:'',
  telephone:null, whatsapp:null, email:null, address:null, socialUrl:null, businessHours:'', experimentalEnabled:true,
};
const schedule = ['08:00','19:00'].map((startsAt,i)=>({
  classId:randomUUID(), disciplineId:discipline.id, class:'Turma de teste '+i, discipline:discipline.name,
  weekday:i+1, startsAt, endsAt:i?'20:00':'09:00', location:null,
}));
const gallery = [1,2,3].map(i=>({id:randomUUID(),alt:'Ilustração '+i,width:1536,height:1024}));
// Public event fixtures live only in this loopback API.
const publicEvent = (name, status, day, slug = null) => ({
  id:randomUUID(), name, status, discipline:slug, description:'Descrição de teste', eventType:'Seminário',
  startsAt:new Date(Date.UTC(2026,0,day,13)).toISOString(), endsAt:new Date(Date.UTC(2026,0,day,16)).toISOString(),
  timezone:'America/Sao_Paulo', audience:'all', paid:false, priceCents:0, location:'Local de teste',
  canRegister:status==='upcoming', participationNotes:'Orientações de teste', photoIds:[],videoIds:[],
});
const shared = publicEvent('Evento compartilhado','upcoming',24);
const kung = publicEvent('Evento específico','upcoming',20,'shen-zhen-tao');
// Ends at local midnight in São Paulo, so only the 20th and 21st are marked.
kung.endsAt = '2026-01-22T03:00:00Z';
const history = publicEvent('Histórico recente','past',10);
history.photoIds = gallery.map(image => image.id);
const events = [shared, kung, publicEvent('Histórico anterior','past',6), history, publicEvent('Em curso','ongoing',15)];
let published = events;
const sectionImages = {homepageHero:null,aboutSchool:null,trialClass:null};
const products = Array.from({length:49},(_,i)=>({
  name:'Item de teste '+i, slug:'teste-'+i, summary:'', description:'', priceCents:100, category:'Teste',
  disciplines:[], publicOrderable:true, photos:[], variations:[{id:randomUUID(),attributes:{},priceCents:100,status:'available'}],
}));
const photo = readFileSync(new URL('../public/images/tradicao.webp',import.meta.url));
const api = createServer((req,res)=>{
  const url = new URL(req.url,'http://127.0.0.1');
  const path = url.pathname;
  const json = value => res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(value));
  if (req.method !== 'GET') return res.writeHead(405).end();
  if (path.endsWith('/events')) return json({items:published});
  if (path.endsWith('/content')) return json({school,disciplines:[discipline],instructors:[],schedule,sectionImages,gallery,scheduleExceptions:[]});
  if (path.includes('/media/')) return res.writeHead(200,{'Content-Type':'image/webp'}).end(photo);
  if (path.endsWith('/products')) {
    const start = (Number(url.searchParams.get('page'))-1)*20;
    return json({items:products.slice(start,start+20),hasNext:start+20<products.length});
  }
  if (path.endsWith('/products/teste-0')) return json(products[0]);
  if (path.endsWith('/videos')) return json({items:[]});
  res.writeHead(404).end();
});
api.listen(0,'127.0.0.1');
await once(api,'listening');
const port = process.env.SCHOOL_TEST_PORT ?? '4386';
const origin = 'http://127.0.0.1:'+port;
const server = spawn(process.execPath,['dist/server/entry.mjs'],{
  cwd:new URL('../',import.meta.url),
  env:{...process.env, HOST:'127.0.0.1', PORT:port, MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID:randomUUID(),
    MARTIAL_ARTS_PUBLIC_API_ORIGIN:'http://127.0.0.1:'+api.address().port}, stdio:'ignore',
});
let browser;
try {
  for(let i=0;i<100;i++){
    if(server.exitCode!==null) throw new Error('Servidor de teste indisponível');
    if((await fetch(origin).catch(()=>null))?.ok) break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH ?? '/usr/bin/chromium'});
  const page = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on('pageerror', error=>errors.push(error.message));
  await page.goto(origin+'/');
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker?.controller));
  const start = await page.evaluate(()=>performance.timeOrigin);
  const link = path=>page.locator(`.grouped-primary > a[href="/${path}/"]`).click();
  await page.locator('.grouped-theme').click();
  await page.locator('.grouped-cta').click();
  await page.waitForURL('**/contato/#aula-experimental');
  await page.waitForFunction(() => document.querySelector('[name=message]')?.value === 'Gostaria de solicitar uma aula experimental.');
  assert.equal(await page.locator('[name=privacyAccepted]').isChecked(), false);
  await link('horarios');
  await page.getByRole('button',{name:'Noite'}).click();
  assert.equal(await page.locator('.schedule-card:visible').count(),1);
  await page.locator('.schedule-card:visible a').click();
  await page.locator('[data-inquiry-form]').waitFor();
  assert.equal(await page.locator('[name=disciplineId]').inputValue(), discipline.id);
  assert.equal(await page.locator('[name=classId]').inputValue(), schedule[1].classId);
  assert.match(await page.locator('[name=preferredSchedule]').inputValue(), /19:00/);
  assert.match(await page.locator('[name=message]').inputValue(), /Turma de teste 1/);
  assert.equal(await page.locator('[name=privacyAccepted]').isChecked(), false);
  assert.equal(await page.locator('html').getAttribute('data-school-theme'),'dark');
  await link('galeria');
  await page.locator('[data-stage]').click();
  await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator('[data-large]').getAttribute('alt'),gallery[1].alt);
  await page.locator('[data-close]').click();
  assert.equal(await page.evaluate(()=>performance.timeOrigin),start);
  await page.goto(origin+'/loja/?itens=10&vista=lista');
  assert.equal(await page.locator('.store-list .store-card').count(),10);
  await page.getByRole('link',{name:'Página 5'}).click();
  await page.waitForURL('**/*pagina=5*');
  assert.equal(await page.locator('.store-list .store-card').count(),9);
  await page.goto(origin+'/loja/?itens=40');
  assert.equal(await page.locator('.store-card').count(),40);
  await page.locator('.store-card h2 a').first().click();
  await page.getByRole('button',{name:'Escolher opção e quantidade'}).click();
  await page.getByRole('button',{name:'Adicionar ao carrinho'}).click();
  await page.locator('#cart-items li').waitFor();
  await page.context().setOffline(true);
  await page.goto(origin+'/horarios/');
  await page.getByRole('heading',{name:'Sem conexão'}).waitFor();
  await page.context().setOffline(false);
  await page.getByRole('button',{name:'Tentar novamente'}).click();
  await page.locator('[data-schedule]').waitFor();
  // Production must retain the two scheduled classes without shipping the uniform study.
  await page.goto(origin+'/modalidades/shen-zhen-tao/');
  assert.equal(await page.locator('.shen-banner li').count(),3);
  assert.equal(await page.locator('[src*="masters-preview"]').count(),0);
  assert.equal(await page.locator('.shen-history li').count(),4);
  assert.equal(await page.locator('.bukan-banner').count(),0);
  for (const slot of schedule) {
    const list = await page.locator('[data-schedule]').innerText();
    assert(list.includes(slot.class) && list.includes(slot.startsAt));
  }
  await page.locator('.public-actions a[href*="aula-experimental"]').click();
  await page.waitForFunction(id => document.querySelector('[name=disciplineId]')?.value === id, discipline.id);
  assert.equal(await page.locator('[name=privacyAccepted]').isChecked(), false);
  await page.goto(origin+'/eventos/');
  assert.equal(await page.locator('.event-choice').count(),2);
  assert.equal(await page.locator('.follow-school a').count(),3);
  await page.locator('.event-choice.kung-fu').click();
  await page.locator('#proximos h2').first().waitFor();
  assert.deepEqual(await page.locator('#proximos h2').allTextContents(),['Em curso','Evento específico','Evento compartilhado']);
  assert.match(await page.locator('#proximos .event-tag').first().innerText(),/em andamento/i);
  const calendar = page.locator('#proximos [data-calendar]');
  await calendar.getByRole('button',{name:'Filtrar por data'}).click();
  assert.equal(await calendar.locator('[data-marked]').count(),4);
  await calendar.locator('[data-day="2026-01-21"]').click();
  assert.deepEqual(await page.locator('#proximos article:visible h2').allTextContents(),['Evento específico']);
  await calendar.locator('[data-day="2026-01-22"]').click();
  assert.equal(await page.locator('#proximos article:visible').count(),0);
  await calendar.getByText(/Nenhum evento neste dia/).waitFor();
  await calendar.getByRole('button',{name:'Próximo mês'}).click();
  await calendar.locator('[data-day="2026-02-01"]').waitFor();
  await calendar.getByRole('button',{name:'Mês anterior'}).click();
  await calendar.getByRole('button',{name:'Limpar filtro'}).click();
  assert.equal(await page.locator('#proximos article:visible').count(),3);
  const timeOrigin = await page.evaluate(()=>performance.timeOrigin);
  await page.getByRole('tab',{name:/Próximos/}).press('ArrowRight');
  await page.locator('#realizados').waitFor();
  assert.equal(await page.evaluate(()=>performance.timeOrigin),timeOrigin);
  assert.deepEqual(await page.locator('#realizados h2').allTextContents(),['Histórico recente','Histórico anterior']);
  await page.locator('#realizados a').first().click();
  await page.locator('[data-photo-gallery]').waitFor();
  assert.equal(await page.locator('.participation').count(),0);
  await page.goto(origin+'/eventos/krav-maga/');
  assert.deepEqual(await page.locator('#proximos h2').allTextContents(),['Em curso','Evento compartilhado']);
  assert.equal((await page.goto(origin+'/eventos/krav-maga/'+kung.id+'/')).status(),404);
  await page.goto(origin+'/eventos/kung-fu/'+kung.id+'/');
  assert.equal(await page.locator('.participation a').getAttribute('href'),'/portal/');
  assert.match(await page.locator('main').innerText(),/Orientações de teste/);
  published=[];
  await page.goto(origin+'/eventos/kung-fu/');
  assert.match(await page.locator('#proximos').innerText(),/Nenhum evento programado/);
  await page.getByRole('tab',{name:/realizados/}).click();
  await page.getByText('Nenhum evento realizado publicado.').waitFor();
  assert.deepEqual(errors,[]);
  console.log('Navegação, tema, horário, aula, galeria, paginação, carrinho e modo offline OK');
} finally {
  await browser?.close();
  if(server.exitCode===null) server.kill('SIGTERM');
  api.close();
}
