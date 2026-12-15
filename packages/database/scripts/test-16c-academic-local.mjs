import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {createRequire} from 'node:module';
import {networkInterfaces} from 'node:os';
import http from 'node:http';
import {connect,domains,settings,required,verifyTarget} from './config.mjs';
assert.equal(process.env.PLATFORM_DB_CLUSTER,'development');
assert.notEqual(process.env.PORTAL_PUSH_ENABLED,'true');
const school=settings(domains[2]),core=settings(domains[0]);
const db=connect(school.database,school.migrator,required('PLATFORM_MARTIAL_ARTS_MIGRATOR_PASSWORD'));
const identity=connect(core.database,core.migrator,required('PLATFORM_CORE_MIGRATOR_PASSWORD'));
const {chromium}=createRequire('/opt/browser/package.json')('playwright-core');
const student=randomUUID(),title='SYNTHETIC 16C '+randomUUID();let org,announcement,browser,page,proxy;
await db.connect();await identity.connect();await verifyTarget(db,school.database);await verifyTarget(identity,core.database);
try{
 const association=await identity.query(`SELECT m.organization_id,m.role_key FROM platform.memberships m JOIN platform.users u ON u.id=m.user_id JOIN platform.organizations o ON o.id=m.organization_id WHERE u.email=$1 AND o.name='Martial Arts Smoke' AND m.is_active`,[required('SMOKE_EMAIL')]);
 assert.equal(association.rowCount,1);assert.equal(association.rows[0].role_key,'martial_arts_owner');org=association.rows[0].organization_id;
 const addresses=Object.values(networkInterfaces()).flat().filter(v=>v&&v.family==='IPv4'&&!v.internal).flatMap(v=>[v.address,'::ffff:'+v.address]);
 const keys=[`email:${required('SMOKE_EMAIL').toLowerCase()}`,...addresses.map(v=>'address:'+v)].map(v=>createHmac('sha256',Buffer.from(required('AUTH_SECRET'),'base64url')).update(v).digest('hex'));
 const limits=await identity.query("SELECT attempts FROM platform.login_limits WHERE key_hash=ANY($1::text[]) AND opened_at>now()-interval '15 minutes'",[keys]);assert.ok(limits.rows.every(v=>v.attempts<9),'Wait for normal limiter expiry');

 proxy=http.createServer((req,res)=>{const up=http.request({hostname:'admin',port:5173,path:req.url,method:req.method,headers:req.headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});up.on('error',()=>{res.writeHead(502);res.end();});req.pipe(up);});
 await new Promise(resolve=>proxy.listen(5173,'0.0.0.0',resolve));
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});page=await browser.newPage();
 await page.goto('http://admin.localhost:5173/login',{waitUntil:'networkidle'});await page.getByLabel('E-mail').fill(required('SMOKE_EMAIL'));await page.getByLabel('Senha',{exact:true}).fill(required('SMOKE_PASSWORD'));await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(u=>u.pathname!='/login');
 await page.getByRole('button',{name:'Trocar organização'}).click();await page.getByRole('menuitem',{name:'Martial Arts Smoke',exact:true}).click();
 await page.waitForFunction(async expected=>{const r=await fetch('/auth/me');return r.ok&&(await r.json()).organization?.id===expected;},org);
 await page.goto('http://admin.localhost:5173/martial-arts/achievements',{waitUntil:'networkidle'});
 console.log(JSON.stringify({path:new URL(page.url()).pathname,headings:await page.locator('h1,h2').allTextContents(),alerts:await page.getByRole('alert').allTextContents()}));
 await page.getByRole('button',{name:'Nova conquista',exact:true}).click();await page.getByLabel('Nome',{exact:true}).fill(title);
 await page.locator('form').getByLabel('Regra').selectOption('manual');
 const saved=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/definitions'));
 await page.getByRole('button',{name:'Salvar conquista',exact:true}).click();const response=await saved;assert.equal(response.status(),201);
 announcement=(await db.query('SELECT id FROM platform.achievement_definitions WHERE organization_id=$1 AND name=$2',[org,title])).rows[0]?.id;assert.ok(announcement);
 for(const state of ['active','archived']){
 const row=page.getByRole('row').filter({hasText:title});await row.getByRole('button',{name:'Editar',exact:true}).click();
 await page.locator('form').getByLabel('Estado').selectOption(state);
 const update=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().endsWith('/'+announcement));
 await page.getByRole('button',{name:'Salvar conquista',exact:true}).click();assert.equal((await update).status(),200);
 assert.equal((await db.query('SELECT state FROM platform.achievement_definitions WHERE organization_id=$1 AND id=$2',[org,announcement])).rows[0].state,state);
 }
 console.log('PASS actual local Chromium: achievement definition draft 201, active/archive updates 200; no student awards created');
 {
 await page.goto('http://admin.localhost:5173/martial-arts/academic-assessments');
 const discipline=await db.query('SELECT id FROM platform.disciplines WHERE organization_id=$1 AND active ORDER BY id LIMIT 1',[org]);assert.equal(discipline.rowCount,1);
 await page.getByLabel('Modalidade').first().selectOption(discipline.rows[0].id);
 await page.getByRole('button',{name:'Novo modelo',exact:true}).click();
 await page.getByLabel('Nome',{exact:true}).fill(title);
 await page.getByRole('button',{name:'Adicionar critério',exact:true}).click();
 await page.locator('.assessment-criterion').getByLabel('Nome',{exact:true}).fill('Synthetic criterion');
 const saved=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/templates'));
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();assert.equal((await saved).status(),201);
 const row=page.getByRole('row').filter({hasText:title});await row.waitFor();await row.getByRole('button',{name:'Editar',exact:true}).click();
 await page.getByLabel('Modelo disponível para novas avaliações').uncheck();
 const updated=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/templates/'));
 await page.getByRole('button',{name:'Salvar modelo',exact:true}).click();assert.equal((await updated).status(),200);
 const result=await db.query('SELECT active,criteria FROM platform.academic_assessment_templates WHERE organization_id=$1 AND name=$2',[org,title]);assert.equal(result.rowCount,1);assert.equal(result.rows[0].active,false);assert.equal(result.rows[0].criteria[0].name,'Synthetic criterion');
 console.log('PASS actual local Chromium: assessment template creation 201, criterion persisted, archive update 200');
 }
}finally{
 if(page){await page.evaluate(async()=>{const me=await fetch('/auth/me');if(!me.ok)return;const user=await me.json();await fetch('/auth/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:'{}'});}).catch(()=>{});}
 if(browser)await browser.close();if(proxy)await new Promise(r=>proxy.close(r));
 if(org){await db.query('DELETE FROM platform.academic_assessment_templates WHERE organization_id=$1 AND name=$2',[org,title]);await db.query('DELETE FROM platform.achievement_definitions WHERE organization_id=$1 AND name=$2',[org,title]);assert.equal((await db.query('SELECT count(*)::int AS n FROM platform.achievement_definitions WHERE organization_id=$1 AND name=$2',[org,title])).rows[0].n,0);}
 await db.end();await identity.end();console.log('Exact synthetic cleanup completed');
}
