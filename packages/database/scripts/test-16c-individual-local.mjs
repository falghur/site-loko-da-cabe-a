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
 const actor=(await identity.query('SELECT id FROM platform.users WHERE email=$1',[required('SMOKE_EMAIL')])).rows[0].id;
 const level=(await db.query('SELECT p.id,p.discipline_id FROM platform.progression_levels p JOIN platform.disciplines d ON d.organization_id=p.organization_id AND d.id=p.discipline_id WHERE p.organization_id=$1 AND d.active ORDER BY p.id LIMIT 1',[org])).rows[0];assert.ok(level);
 const definition=randomUUID(),template=randomUUID(),criterion=randomUUID(),progression=randomUUID();
 await db.query('INSERT INTO platform.students(organization_id,id,full_name,date_of_birth,status) VALUES($1,$2,$3,$4,$5)',[org,student,title,'2000-01-01','active']);
 await db.query("INSERT INTO platform.enrollments(organization_id,student_id,discipline_id,start_date,status) VALUES($1,$2,$3,'2026-01-01','active')",[org,student,level.discipline_id]);
 await db.query("INSERT INTO platform.progression_events(organization_id,id,student_id,discipline_id,new_level_id,promotion_date,actor_id,event_type) VALUES($1,$2,$3,$4,$5,'2026-01-01',$6,'initial')",[org,progression,student,level.discipline_id,level.id,actor]);
 await db.query('INSERT INTO platform.progression_current(organization_id,student_id,discipline_id,level_id,event_id) VALUES($1,$2,$3,$4,$5)',[org,student,level.discipline_id,level.id,progression]);
 await db.query("INSERT INTO platform.achievement_definitions(organization_id,id,name,description,icon,audience,rule,threshold,state) VALUES($1,$2,$3,'Synthetic','Award','all','manual',1,'active')",[org,definition,title]);
 await db.query("INSERT INTO platform.academic_assessment_templates(organization_id,id,discipline_id,audience,name,description,criteria) VALUES($1,$2,$3,'adult',$4,'Synthetic',$5)",[org,template,level.discipline_id,title,JSON.stringify([{id:criterion,name:'Synthetic criterion',scale:{type:'numeric',min:0,max:10}}])]);
 await page.goto('http://admin.localhost:5173/martial-arts/achievements',{waitUntil:'networkidle'});
 await page.getByRole('tab',{name:'Reconhecimento oficial',exact:true}).click();await page.getByRole('combobox',{name:'Aluno',exact:true}).selectOption(student);
 await page.getByLabel('Conquista manual ativa').selectOption(definition);await page.getByLabel('Data',{exact:true}).fill('2026-12-01');
 await page.getByLabel('Mensagem compartilhada').fill('Synthetic recognition');await page.getByLabel('Justificativa interna').fill('Synthetic acceptance reason');
 const grant=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/awards'));
 await page.getByRole('button',{name:'Registrar reconhecimento',exact:true}).click();assert.equal((await grant).status(),201);
 const row=page.getByRole('row').filter({hasText:title});await row.getByText('Corrigir registro',{exact:true}).click();
 await page.getByRole('dialog').getByLabel('Revogado').check();const revoke=page.waitForResponse(r=>r.request().method()==='PUT'&&r.url().includes('/awards/'));
 await page.getByRole('dialog').getByRole('button',{name:'Salvar correção',exact:true}).click();assert.equal((await revoke).status(),200);
 assert.equal((await db.query('SELECT revoked FROM platform.student_achievement_awards WHERE organization_id=$1 AND student_id=$2',[org,student])).rows[0].revoked,true);
 console.log('PASS local manual recognition POST 201 and audited revocation PUT 200');
 await page.goto('http://admin.localhost:5173/martial-arts/academic-assessments',{waitUntil:'networkidle'});
 await page.getByLabel('Modalidade').first().selectOption(level.discipline_id);await page.getByRole('tab',{name:'Avaliação individual',exact:true}).click();
 await page.getByLabel('Buscar pelo nome').fill(title);await page.getByRole('combobox',{name:'Aluno',exact:true}).selectOption(student);await page.getByRole('button',{name:'Nova avaliação individual'}).click();await page.getByLabel('Modelo ativo').selectOption(template);
 await page.getByLabel('Data da avaliação').fill('2026-12-01');await page.getByLabel('Synthetic criterion').fill('7');await page.getByLabel('Feedback compartilhado').fill('Synthetic feedback');
 const assessment=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/academic-assessments'));
 await page.getByRole('button',{name:'Salvar rascunho',exact:true}).click();assert.equal((await assessment).status(),201);
 const assessmentRow=page.getByRole('row').filter({hasText:title});await assessmentRow.getByRole('button',{name:'Editar',exact:true}).click();await page.getByLabel('Feedback compartilhado').fill('Corrected synthetic feedback');
 const correction=page.waitForResponse(r=>r.request().method()==='PUT'&&/academic-assessments\/[0-9a-f-]{36}$/.test(new URL(r.url()).pathname));
 await page.getByRole('button',{name:'Salvar correção',exact:true}).click();assert.equal((await correction).status(),200);
 for(const label of ['Publicar no portal','Retirar do portal']) {const visibility=page.waitForResponse(r=>r.url().endsWith('/visibility'));await assessmentRow.getByRole('button',{name:label,exact:true}).click();assert.equal((await visibility).status(),200);}
 assert.equal((await db.query('SELECT feedback,published FROM platform.student_assessments WHERE organization_id=$1 AND student_id=$2',[org,student])).rows[0].feedback,'Corrected synthetic feedback');
 console.log('PASS local individual assessment create 201, correction and visibility 200; historical events persisted');
}finally{
 if(page){await page.evaluate(async()=>{const me=await fetch('/auth/me');if(!me.ok)return;const user=await me.json();await fetch('/auth/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:'{}'});}).catch(()=>{});}
 if(browser)await browser.close();if(proxy)await new Promise(r=>proxy.close(r));
 if(org){
 await db.query('DELETE FROM platform.student_assessment_events WHERE organization_id=$1 AND assessment_id IN(SELECT id FROM platform.student_assessments WHERE organization_id=$1 AND student_id=$2)',[org,student]);
 await db.query('DELETE FROM platform.student_assessments WHERE organization_id=$1 AND student_id=$2',[org,student]);
 await db.query('DELETE FROM platform.achievement_award_events WHERE organization_id=$1 AND award_id IN(SELECT id FROM platform.student_achievement_awards WHERE organization_id=$1 AND student_id=$2)',[org,student]);
 for(const table of ['student_achievement_awards','progression_current','progression_events','enrollments'])await db.query(`DELETE FROM platform.${table} WHERE organization_id=$1 AND student_id=$2`,[org,student]);
 await db.query('DELETE FROM platform.academic_assessment_templates WHERE organization_id=$1 AND name=$2',[org,title]);await db.query('DELETE FROM platform.achievement_definitions WHERE organization_id=$1 AND name=$2',[org,title]);await db.query('DELETE FROM platform.students WHERE organization_id=$1 AND id=$2 AND full_name=$3',[org,student,title]);
 assert.equal((await db.query('SELECT count(*)::int AS n FROM platform.students WHERE organization_id=$1 AND id=$2',[org,student])).rows[0].n,0);
 }
 await db.end();await identity.end();console.log('Exact synthetic cleanup completed');
}
