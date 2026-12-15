import assert from 'node:assert/strict';
import {randomUUID,createHmac} from 'node:crypto';
import {createRequire} from 'node:module';
import {networkInterfaces} from 'node:os';
import http from 'node:http';
import {unlink} from 'node:fs/promises';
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
 browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});page=await browser.newPage();page.setDefaultTimeout(15000);
 await page.goto('http://admin.localhost:5173/login',{waitUntil:'networkidle'});await page.getByLabel('E-mail').fill(required('SMOKE_EMAIL'));await page.getByLabel('Senha',{exact:true}).fill(required('SMOKE_PASSWORD'));await page.getByRole('button',{name:'Entrar',exact:true}).click();await page.waitForURL(u=>u.pathname!='/login');
 await page.getByRole('button',{name:'Trocar organização'}).click();await page.getByRole('menuitem',{name:'Martial Arts Smoke',exact:true}).click();
 await page.waitForFunction(async expected=>{const r=await fetch('/auth/me');return r.ok&&(await r.json()).organization?.id===expected;},org);
 await page.goto('http://admin.localhost:5173/martial-arts/gallery',{waitUntil:'networkidle'});
 const sharp=createRequire('/workspace/apps/api/package.json')('sharp');const image=await sharp({create:{width:48,height:48,channels:3,background:'#557788'}}).png().toBuffer();
 await page.getByRole('button',{name:'Adicionar imagem'}).click();
 await page.getByLabel('Imagem JPEG, PNG ou WebP').setInputFiles({name:'synthetic.png',mimeType:'image/png',buffer:image});await page.getByLabel('Texto alternativo').first().fill(title);await page.getByLabel('Confirmei autorização').check();
 const upload=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/media'));
 await page.getByRole('button',{name:'Enviar imagem',exact:true}).click();const response=await upload;assert.equal(response.status(),201);announcement=(await db.query('SELECT id FROM platform.school_media WHERE organization_id=$1 AND alt=$2',[org,title])).rows[0]?.id;assert.ok(announcement);console.log('Upload status 201 and exact synthetic row confirmed');
 const card=page.locator('article').filter({has:page.locator(`img[alt="${title}"]`)});await card.waitFor();
 await card.getByRole('button',{name:'Editar imagem'}).click();
 await card.getByLabel('Publicar imagem autorizada').check();const update=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith('/'+announcement));await card.getByRole('button',{name:'Salvar',exact:true}).click();assert.equal((await update).status(),200);
 assert.equal((await db.query('SELECT published FROM platform.school_media WHERE organization_id=$1 AND id=$2',[org,announcement])).rows[0].published,true);
 await card.getByRole('button',{name:'Editar imagem'}).click();
 page.once('dialog',d=>d.accept());const remove=page.waitForResponse(r=>r.request().method()==='PATCH'&&r.url().endsWith('/'+announcement));await card.getByRole('button',{name:'Remover',exact:true}).click();assert.equal((await remove).status(),200);
 assert.ok((await db.query('SELECT removed_at FROM platform.school_media WHERE organization_id=$1 AND id=$2',[org,announcement])).rows[0].removed_at);
 console.log('PASS actual local gallery: upload 201, authorized publication 200, confirmed removal 200');
}finally{
 if(page){await page.evaluate(async()=>{const me=await fetch('/auth/me');if(!me.ok)return;const user=await me.json();await fetch('/auth/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:'{}'});}).catch(()=>{});}
 if(browser)await browser.close();if(proxy)await new Promise(r=>proxy.close(r));
 if(org){const records=await db.query('SELECT id FROM platform.school_media WHERE organization_id=$1 AND alt=$2',[org,title]);for(const {id} of records.rows){const files=await db.query('SELECT storage_key FROM platform.school_media_variants WHERE organization_id=$1 AND media_id=$2',[org,id]);await db.query("DELETE FROM platform.school_content_events WHERE organization_id=$1 AND resource_type='media' AND resource_id=$2",[org,id]);await db.query('DELETE FROM platform.school_media_variants WHERE organization_id=$1 AND media_id=$2',[org,id]);await db.query('DELETE FROM platform.school_media WHERE organization_id=$1 AND id=$2 AND alt=$3',[org,id,title]);for(const {storage_key} of files.rows){assert.ok(storage_key.startsWith(id.replaceAll('-','')));await unlink('/var/lib/platform/media/martial-arts/'+storage_key);}}
 assert.equal((await db.query('SELECT count(*)::int AS n FROM platform.school_media WHERE organization_id=$1 AND alt=$2',[org,title])).rows[0].n,0);}
 await db.end();await identity.end();console.log('Exact synthetic cleanup completed');
}
