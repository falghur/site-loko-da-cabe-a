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
 await page.goto('http://admin.localhost:5173/martial-arts/training-library');
 await page.getByRole('tab',{name:/Categorias/}).click();
 await page.getByLabel('Nova categoria').fill(title);
 const categoryResponse=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/categories'));
 await page.getByRole('button',{name:'Criar categoria',exact:true}).click();assert.equal((await categoryResponse).status(),201);
 const categories=await db.query('SELECT id FROM platform.training_library_categories WHERE organization_id=$1 AND name=$2',[org,title]);assert.equal(categories.rowCount,1);
 await page.getByRole('button',{name:'Novo material',exact:true}).click();
 await page.getByLabel('Título',{exact:true}).fill(title);
 await page.getByLabel('Categoria').first().selectOption(categories.rows[0].id);
 await page.getByLabel('Texto do material').fill('Synthetic private instructions');
 const levels=await db.query('SELECT p.discipline_id,p.id FROM platform.progression_levels p JOIN platform.disciplines d ON d.organization_id=p.organization_id AND d.id=p.discipline_id WHERE p.organization_id=$1 AND d.active ORDER BY p.id LIMIT 1',[org]);assert.equal(levels.rowCount,1);
 await page.getByLabel('Modalidade').first().selectOption(levels.rows[0].discipline_id);await page.getByLabel('Graduação',{exact:false}).first().selectOption(levels.rows[0].id);
 await page.getByRole('button',{name:'Adicionar combinação',exact:true}).click();
 const saved=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/materials'));
 await page.getByRole('button',{name:'Salvar rascunho',exact:true}).click();const response=await saved;assert.equal(response.status(),201);announcement=(await response.json()).id;assert.ok(announcement);
 const row=page.getByRole('row').filter({hasText:title});await row.waitFor();
 for(const [button,action] of [['Publicar','publish'],['Retirar','unpublish'],['Arquivar','archive']]){
 const pending=page.waitForResponse(r=>r.url().endsWith(`/${announcement}/${action}`));await row.getByRole('button',{name:button,exact:true}).click();assert.equal((await pending).status(),201);
 }
 console.log('PASS actual local Chromium: category and targeted text material draft 201; publish/unpublish/archive 201; access policy untouched');
}finally{
 if(page){await page.evaluate(async()=>{const me=await fetch('/auth/me');if(!me.ok)return;const user=await me.json();await fetch('/auth/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:'{}'});}).catch(()=>{});}
 if(browser)await browser.close();if(proxy)await new Promise(r=>proxy.close(r));
 if(org){const rows=await db.query('SELECT id FROM platform.training_materials WHERE organization_id=$1 AND title=$2',[org,title]);for(const {id} of rows.rows)await db.query('DELETE FROM platform.training_materials WHERE organization_id=$1 AND id=$2 AND title=$3',[org,id,title]);await db.query('DELETE FROM platform.training_library_categories WHERE organization_id=$1 AND name=$2',[org,title]);assert.equal((await db.query('SELECT count(*)::int AS n FROM platform.training_materials WHERE organization_id=$1 AND title=$2',[org,title])).rows[0].n,0);}
 await db.end();await identity.end();console.log('Exact synthetic cleanup completed');
}
