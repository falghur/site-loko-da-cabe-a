// Isolated public frontend, deterministic loopback API, no commercial writes.
import assert from 'node:assert/strict';
import { videoChapters } from '../src/lib/video-chapters.ts';

const notes = '00:00 Geral\r\n[V1] 01:15 Primeiro\n[V2] 02:34 Segundo\n[V2] 00:60 Inválido';
assert.deepEqual(videoChapters(notes, 1).map(match=>match[3]), ['Geral','Primeiro']);
assert.deepEqual(videoChapters(notes, 2).map(match=>match.slice(1)), [['00','00','Geral'],['02','34','Segundo']]);
assert.equal(videoChapters(notes, 3).length, 1);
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
let photos=gallery;
const disciplines=[discipline],instructors=[],videos=[];
const images=[photo,...['events/krav-maga','events/kung-fu'].map(file=>readFileSync(new URL('../public/images/'+file+'.webp',import.meta.url)))];
const api = createServer((req,res)=>{
  const url = new URL(req.url,'http://127.0.0.1');
  const path = url.pathname;
  const json = value => res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(value));
  if (req.method !== 'GET') return res.writeHead(405).end();
  if (path.endsWith('/events')) return json({items:published});
  if (path.endsWith('/content')) return json({school,disciplines,instructors,schedule,sectionImages,gallery:photos,scheduleExceptions:[]});
  if (path.includes('/media/')) return res.writeHead(200,{'Content-Type':'image/webp'}).end(images[gallery.findIndex(i=>path.includes(i.id))]??photo);
  if (path.endsWith('/products')) {
    const start = (Number(url.searchParams.get('page'))-1)*20;
    return json({items:products.slice(start,start+20),hasNext:start+20<products.length});
  }
  if (path.endsWith('/products/teste-0')) return json(products[0]);
  if (path.endsWith('/videos')) return json({items:videos.filter(v=>!url.searchParams.has('category')||v.category===url.searchParams.get('category'))});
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
  // Keep the published texts and schedule around the new school presentation.
  school.history = 'História de teste da escola';
  school.philosophy = 'Filosofia de teste';
  school.valuesText = 'Valores de teste';
  await page.goto(origin+'/sobre/');
  const about = await page.locator('main').innerText();
  assert(!about.includes(school.history));
  assert(about.includes(school.philosophy) && about.includes(school.valuesText));
  discipline.history = 'História de teste da Shen Zhen Tao';
  discipline.summary = 'Resumo de teste da modalidade';
  await page.goto(origin+'/modalidades/shen-zhen-tao/');
  assert.equal(await page.locator('main h1').innerText(),discipline.name);
  assert((await page.locator('main').innerText()).includes(discipline.summary));
  assert(!(await page.locator('main').innerText()).includes(discipline.history));
  assert.equal(await page.locator('.lineage, .shen-history, [src*="masters-preview"], [href*="#shen-history"]').count(),0);
  assert.equal(await page.locator('.bukan-banner').count(),0);
  for (const theme of ['dark','light']) {
    if (await page.locator('html').getAttribute('data-school-theme') !== theme) await page.locator('.grouped-theme').click();
    const mark = page.locator('.shen-banner img:visible');
    assert.equal(await mark.getAttribute('src'),'/branding/shen-zhen-tao-'+theme+'.webp');
    await mark.evaluate(img=>img.decode());
    for (const width of [320,360,390,430,768,1024,1440,1920]) {
      await page.setViewportSize({width,height:900});
      const layout = await mark.evaluate(img=>{
        const box = img.getBoundingClientRect();
        return {
          centered: Math.abs(box.x + box.width/2 - innerWidth/2) < 1,
          proportional: Math.abs(box.height - box.width * img.naturalHeight/img.naturalWidth) < 1,
          fit: getComputedStyle(img).objectFit,
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      });
      assert(layout.proportional && layout.fit==='contain' && !layout.overflow,theme+' '+width);
      if (width<=430) assert(layout.centered);
    }
  }
  discipline.history = '';
  discipline.summary = '';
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
  // Synthetic content remains inside the loopback server.
  const second={...discipline,id:randomUUID(),slug:'krav-maga-bukan',name:'Krav Maga Bukan'};
  disciplines.push(second);
  discipline.name='Kung Fu Shen Zhen Tao';
  await page.goto(origin+'/modalidades/');
  const players=page.locator('[data-modality-media] video');
  assert.equal(await players.count(),2);
  for(const width of [360,390,768,1024,1440,1920]){
    await page.setViewportSize({width,height:900});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for(const media of await players.evaluateAll(nodes=>nodes.map(v=>({
      ratio:v.clientWidth/v.clientHeight,fit:getComputedStyle(v).objectFit,
      native:v.controls&&v.playsInline&&!v.autoplay, width:v.clientWidth,
    })))){
      assert(Math.abs(media.ratio-9/16)<0.002);
      assert.equal(media.fit,'contain');
      assert(media.native);
      if(width>=1024)assert(media.width>=380&&media.width<=440);
    }
  }
  await page.setViewportSize({width:1440,height:900});
  const local=players.last();
  await local.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>document.querySelectorAll('[data-modality-media] video')[1].readyState>=2);
  const beforeSwitch=await local.boundingBox();
  await page.getByRole('radio',{name:'Guarapuava'}).focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(()=>document.querySelectorAll('[data-modality-media] video')[1].currentSrc.endsWith('/krav-maga-bukan.mp4'));
  assert.equal((await local.boundingBox()).height,beforeSwitch.height);
  assert(await local.evaluate(v=>v.paused));

  const teacher={id:randomUUID(),name:'Perfil de teste',teachingTitle:'Professor',biography:'Biografia de teste para verificar a apresentação do perfil.',
    qualifications:'Qualificação de teste',graduation:'',photoMediaId:null,photoAlt:null,photoWidth:null,photoHeight:null,
    ranks:{[discipline.id]:'Graduação A'},classIds:[schedule[0].classId]};
  instructors.push(teacher);
  await page.goto(origin+'/professores/');
  assert.equal(await page.locator('.faculty .discipline').count(),1);
  assert.equal(await page.locator('.faculty .portrait-photo').count(),0);
  assert.match(await page.locator('.faculty').innerText(),/Turma de teste 0/);
  Object.assign(teacher,{photoMediaId:gallery[0].id,photoWidth:1536,photoHeight:1024});
  teacher.ranks[second.id]='Graduação B';
  instructors.push({...teacher,id:randomUUID(),name:'Segundo perfil de teste',photoMediaId:null});
  for(const path of ['/','/professores/']){
    await page.goto(origin+path);
    assert.equal(await page.locator('.faculty article').count(),2);
    assert.equal(await page.locator('.faculty .discipline').count(),4);
  }
  instructors.pop();
  // Use a real portrait aspect ratio in the lightbox, independent of source metadata.
  const vertical=await page.evaluate(async()=>{
    const img=new Image();
    img.src='/images/events/kung-fu.webp';
    await img.decode();
    const canvas=document.createElement('canvas');
    canvas.width=400; canvas.height=600;
    canvas.getContext('2d').drawImage(img,840,0,600,900,0,0,400,600);
    return canvas.toDataURL('image/webp').split(',')[1];
  });
  images[2]=Buffer.from(vertical,'base64');
  Object.assign(gallery[2],{width:400,height:600});
  for(const size of [0,1,2,3]){
    photos=gallery.slice(0,size);
    await page.goto(origin+'/');
    assert.equal(await page.locator('.moments .mosaic a').count(),size);
    if(size){
      const tile=page.locator('.moments .mosaic a').first();
      assert((await tile.boundingBox()).height>100);
      await tile.press('Enter');
      await page.locator('.moments dialog[open]').waitFor();
      await page.keyboard.press('Escape');
    }
    await page.goto(origin+'/galeria/');
    assert.equal(await page.locator('.mosaic a').count(),size);
    if(!size)await page.getByText('Nenhuma fotografia publicada.').waitFor();
    else{
      await page.locator('[data-stage]').click();
      await page.locator('dialog[open]').waitFor();
      if(size===3){
        await page.keyboard.press('ArrowLeft');
        const large=page.locator('[data-large]');
        await large.evaluate(img=>img.decode());
        assert(await large.evaluate(img=>img.naturalHeight>img.naturalWidth && getComputedStyle(img).objectFit==='contain'));
        const box=await large.boundingBox();
        await page.mouse.move(box.x+240,box.y+200);
        await page.mouse.down();
        await page.mouse.move(box.x+100,box.y+200);
        await page.mouse.up();
        assert.equal(await large.getAttribute('alt'),gallery[0].alt);
      }
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('dialog[open]').count(),0);
    }
  }
  gallery[0].album='Álbum de teste';
  gallery[0].modality=discipline.slug;
  await page.goto(origin+'/galeria/?filtro=kung-fu');
  await page.locator('.albums a').first().click();
  await page.locator('header h2').filter({hasText:'Álbum de teste'}).waitFor();
  assert.equal(await page.locator('.mosaic a').count(),1);
  published=events;
  await page.goto(origin+'/galeria/?filtro=eventos');
  await page.locator('.albums a').first().click();
  await page.getByText('Ver evento →').click();
  await page.getByText('Abrir álbum na galeria →').click();
  await page.locator('.mosaic').waitFor();
  assert.equal(await page.locator('.mosaic a').count(),3);
  const video={id:randomUUID(),title:'Vídeo de teste',sourceType:'youtube',category:'events',description:null,displayOrder:0,
    featured:true,width:null,height:null,posterAlt:null,posterUrl:'/images/events/kung-fu.webp',playbackUrl:null,
    embedUrl:'https://www.youtube-nocookie.com/embed/test',externalUrl:'https://www.youtube.com/watch?v=test'};
  videos.push(video,{...video,id:randomUUID(),sourceType:'upload',title:'Treino de teste',durationSeconds:73,featured:false,
    posterUrl:'/images/events/krav-maga.webp',embedUrl:null,externalUrl:null,playbackUrl:'/teste.mp4'},
    {...video,id:randomUUID(),title:'Registro de teste',sourceType:'instagram',category:'institutional',featured:false,
    posterUrl:'/images/turmas.webp',externalUrl:'https://www.instagram.com/p/test/',embedUrl:null});
  await page.route('https://www.youtube-nocookie.com/**',r=>r.fulfill({contentType:'text/html',body:'Teste'}));
  const sample=process.env.SCHOOL_TEST_MP4;
  await page.route('**/teste.mp4',r=>r.fulfill({contentType:'video/mp4',body:sample?readFileSync(sample):''}));
  await page.goto(origin+'/videos/');
  const videoStart=await page.evaluate(()=>performance.timeOrigin);
  assert.equal(await page.locator('.video-frame iframe,.video-frame video').count(),0);
  await page.locator('.video-play').first().click();
  await page.locator('.video-frame iframe').waitFor();
  await page.locator('.video-play').last().click();
  assert.equal(await page.locator('.video-frame iframe').count(),0);
  assert.equal(await page.locator('.video-frame video').count(),1);
  if(sample)await page.waitForFunction(()=>document.querySelector('.video-frame video')?.currentTime>0);
  else await page.locator('.video-error').waitFor();
  await page.locator('.media-filters a').nth(1).click();
  await page.locator('.no-videos').waitFor();
  assert.equal(await page.evaluate(()=>performance.timeOrigin),videoStart);
  await page.locator('.media-filters a').nth(4).click();
  await page.locator('.duration').waitFor();
  assert.equal(await page.locator('.video-card').count(),2);
  sectionImages.trialClass=gallery[0];
  await page.goto(origin+'/');
  await page.locator('.trial-banner img').evaluate(img=>{img.loading='eager';return img.decode()});
  await page.locator('.trial-banner .button').click();
  await page.waitForURL('**/contato/#aula-experimental');
  school.experimentalEnabled=false;
  await page.goto(origin+'/');
  assert.equal(await page.locator('.trial-banner .button').count(),0);
  school.experimentalEnabled=true;
  sectionImages.trialClass=null;
  if(process.env.SCHOOL_SCREENSHOTS){
    for(const path of ['/','/galeria/','/professores/','/videos/']){
      await page.goto(origin+path);
      const sections=path==='/'?{'docentes':'[aria-labelledby="home-instructors"]',momentos:'.moments',aula:'.invitation-wrap'}:{[path.split('/')[1]]:'main'};
      for(const width of [1440,1200,768,390,320]){
        await page.setViewportSize({width,height:960});
        for(const theme of ['light','dark']){
          if(await page.locator('html').getAttribute('data-school-theme')!==theme)await page.locator('.sports-theme-toggle').click();
          assert.equal(await page.locator('html').getAttribute('data-school-theme'),theme);
          await page.evaluate(()=>document.fonts.ready);
          for(const [name,selector] of Object.entries(sections)){
            const area=page.locator(selector);
            await area.scrollIntoViewIfNeeded();
            await area.evaluate(el=>Promise.all([...el.querySelectorAll('img[src]')].map(img=>img.decode())));
            assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,name+' '+width);
            if([1440,390].includes(width))await area.screenshot({path:process.env.SCHOOL_SCREENSHOTS+'/'+name+'-'+width+'-'+theme+'.png',animations:'disabled'});
          }
        }
      }
    }
  }
  assert.deepEqual(errors,[]);
  console.log('Navegação, tema, horário, aula, galeria, paginação, carrinho e modo offline OK');
} finally {
  await browser?.close();
  if(server.exitCode===null) server.kill('SIGTERM');
  api.close();
}
