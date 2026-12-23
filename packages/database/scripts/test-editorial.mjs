import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";

export async function checkEditorial({adminPage:page,adminCall,adminOrigin,publicOrigin,apiOrigin,org,otherOrg,combinedPlanId,disciplineId,secondDisciplineId,withSchool}){
 page.setDefaultTimeout(8000);
 await withSchool(async db=>{
   assert((await db.query("SELECT current_database() name")).rows[0].name.endsWith("_test"));
   await db.query("UPDATE platform.school_settings SET published=true,experimental_enabled=true WHERE organization_id=$1",[org]);
   await db.query("UPDATE platform.disciplines SET published=true WHERE organization_id=$1",[org]);
   await db.query("UPDATE platform.classes SET public_schedule=true WHERE organization_id=$1",[org]);
   await db.query("INSERT INTO platform.financial_plan_disciplines(organization_id,plan_id,discipline_id,weekly_lessons) VALUES ($1,$2,$3,1),($1,$2,$4,1)",[org,combinedPlanId,disciplineId,secondDisciplineId]);
 });
 await verifyContractChanges({page,org,adminCall,withSchool,combinedPlanId});
 const api="/admin/martial-arts/"+org+"/editorial";
 const content=async()=>{
   const res=await fetch(apiOrigin+"/public/martial-arts/content?organization="+org);
   assert.equal(res.status,200);
   return (await res.json()).editorial;
 };
 const item={id:randomUUID(),revision:0,state:"draft",approved:false,content:{kind:"guide",title:"Guia de teste",category:"Demonstração",body:"Conteúdo exclusivo do ambiente de teste.",audience:"",discipline:null,photo:null,video:null,plan:null,planRevision:null,day:null,starts:null,ends:null,order:1}};
 const put=(entry,expected=200)=>adminCall(page,api,"PUT",entry).then(r=>assert.equal(r.status,expected,JSON.stringify(r.json)));
 assert.equal((await adminCall(page,api.replace(org,otherOrg))).status,403);
 await put({...item,state:"published"},400);
 await put({...item,content:{...item.content,photo:randomUUID()}},409);
 const facultyId=randomUUID(),post=randomUUID();
 const events=api.replace("/editorial","/events");
 const when=n=>new Date(Date.now()+n*86400000).toISOString();
 const event={name:"Evento de teste editorial",revision:0,description:"",eventType:"workshop",startsAt:when(3),endsAt:when(4),registrationOpensAt:when(-1),registrationClosesAt:when(2),location:"Teste",capacity:null,paid:false,priceCents:0,disciplineId:null,graduationLevelId:null,classId:null,audience:"all",state:"published",websiteVisible:false};
 const create=await adminCall(page,events,"POST",event);
 assert.equal(create.status,201,JSON.stringify(create.json));
 const eventId=create.json.id;
 const publicEvents=async()=>{const res=await fetch(apiOrigin+"/public/martial-arts/"+org+"/events");assert.equal(res.status,200);return JSON.stringify(await res.json());};
 await withSchool(db=>db.query("INSERT INTO platform.instructors(organization_id,id,name,active,published) VALUES ($1,$2,'Docente editorial sintético',true,true)",[org,facultyId]));
 try{
   const article={...item,id:post,state:"published",approved:true,content:{...item.content,kind:"faculty",facultyId,eventId}};
   assert(!(await publicEvents()).includes(eventId));
   await put(article,409);
   const visible=await adminCall(page,events+"/"+eventId,"PUT",{...event,revision:1,websiteVisible:true});
   assert.equal(visible.status,200,JSON.stringify(visible.json));
   assert((await publicEvents()).includes(eventId));
   await put(article);
   assert.equal((await content()).find(p=>p.id===post).event.id,eventId);
   await page.goto(publicOrigin+"/professores/");
   await page.locator('a[href*="'+eventId+'"]').first().waitFor();
   await page.goto(adminOrigin+"/martial-arts/settings");
   assert.equal((await adminCall(page,events+"/"+eventId,"PUT",{...event,revision:2})).status,200);
   assert(!(await publicEvents()).includes(eventId));
   assert(!(await content()).some(p=>p.id===post));
   console.log("20C/20E event visibility, revocation and faculty OK");
 }finally{
   await withSchool(db=>db.query("DELETE FROM platform.instructors WHERE organization_id=$1 AND id=$2",[org,facultyId]));
 }
 const opening={...item,id:randomUUID(),state:"published",approved:true,content:{...item.content,kind:"hero",sections:["team","schedule"]}};
 await put({...opening,content:{...opening.content,sections:["team","team"]}},400);
 await put({...opening,content:{...opening.content,sections:["script"]}},400);
 await put(opening);
 await page.goto(publicOrigin+"/");
 assert.equal(await page.locator(".sports-about").count(),0);
 assert.equal(await page.locator("h1").first().textContent(),item.content.title);
 await page.goto(adminOrigin+"/martial-arts/settings");
 await put({...opening,state:"archived",revision:1});
 await put(item);
 assert.equal((await content()).length,0);
 await put({...item,revision:1,state:"published",approved:true});
 await put({...item,revision:2,content:{...item.content,title:"Rascunho privado"}});
 assert.equal((await content())[0].title,item.content.title);
 await put(item,409);
 const options=await adminCall(page,api+"?plans=yes");
 assert.equal(options.status,200);
 const plan=options.json.plans.find(p=>p.id===combinedPlanId);
 await put({...item,id:randomUUID(),state:"published",approved:true,content:{...item.content,title:"Plano sintético",kind:"offer",plan:combinedPlanId,planRevision:plan.revision}});
 assert.equal((await content()).find(c=>c.offer).offer.price,"30000");
 async function shot(name,width){
   await page.setViewportSize({width,height:width===390?844:940});
   await page.evaluate(()=>document.fonts.ready);
   await page.waitForTimeout(280);
   const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth?[...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(0,10).map(e=>[e.tagName,e.className,e.getBoundingClientRect().right]):[]);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+" overflow "+JSON.stringify(overflow));
   if(name==="guia"){
     const ratio=await page.locator("h1").first().evaluate(el=>{
       const luminance=color=>{
         const linear=color.match(/[0-9.]+/g).slice(0,3).map(v=>Number(v)/255).map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4);
         return linear[0]*0.2126+linear[1]*0.7152+linear[2]*0.0722;
       };
       let node=el;
       while(node&&getComputedStyle(node).backgroundColor==="rgba(0, 0, 0, 0)")node=node.parentElement;
       if(!node)return 0;
       const text=luminance(getComputedStyle(el).color),bg=luminance(getComputedStyle(node).backgroundColor);
       return (Math.max(text,bg)+0.05)/(Math.min(text,bg)+0.05);
     });
     assert(ratio>=4.5,"Contraste do título "+ratio);
     console.info("20F contraste h1",width,ratio.toFixed(2));
   }
   if(process.env.CURRICULUM_SHOTS)await page.screenshot({path:process.env.CURRICULUM_SHOTS+"/"+name+"-"+width+".png",animations:"disabled",style:"astro-dev-toolbar{display:none!important}"});
 }
 await page.emulateMedia({reducedMotion:"reduce"});
 await page.setViewportSize({width:1440,height:940});
 await page.goto(adminOrigin+"/martial-arts/reports");
 await page.getByText(/Resultado de caixa/).first().waitFor();
 await shot("caixa",1440);
 await shot("caixa",390);
 await page.setViewportSize({width:1440,height:940});
 await page.goto(adminOrigin+"/martial-arts/finance");
 await page.getByRole("button",{name:"Selecionar",exact:true}).first().click();
 await page.getByRole("button",{name:/Revisar recebimentos/}).click();
 await page.getByRole("dialog").waitFor();
 await shot("lote",390);
 await page.keyboard.press("Escape");
 await page.setViewportSize({width:1440,height:940});
 await page.getByText("Preferências da listagem").click();
 const columns=page.getByRole("switch",{name:"Ocultar valores originais e descontos"});
 await columns.click();
 await page.getByText("Salvar filtros",{exact:true}).click();
 await page.reload();
 await page.getByText("Preferências da listagem").click();
 assert.equal(await columns.getAttribute("aria-checked"),"true");
 await page.getByText("Aplicar filtros salvos",{exact:true}).click();
 await page.getByText("Filtros aplicados.").waitFor();
 console.log("20D preferences OK");
 await page.keyboard.press("Control+k");
 await page.getByRole("dialog").getByRole("searchbox").waitFor();
 await page.keyboard.press("Escape");
 await page.goto(adminOrigin+"/martial-arts/attendance");
 await page.getByLabel("Turma no período").selectOption({index:1});
 await page.getByText(/Histórico da turma selecionada/).click();
 const threshold=page.getByLabel("Faltas sem reposição no período");
 await threshold.fill("201");
 assert.equal(await threshold.inputValue(),"200");
 await page.getByText("Ninguém atingiu o limite selecionado.").waitFor();
 await threshold.fill("0");
 assert.equal(await threshold.inputValue(),"1");
 console.log("20B attendance OK");
 await withSchool(async db=>{
   assert((await db.query("SELECT current_database() name")).rows[0].name.endsWith("_test"));
   await db.query("INSERT INTO platform.fixed_modalities(organization_id,discipline_id,slug,name) SELECT organization_id,id,slug,name FROM platform.disciplines WHERE organization_id=$1 ON CONFLICT DO NOTHING",[org]);
   await db.query("UPDATE platform.progression_levels SET official_position=display_order WHERE organization_id=$1 AND official_position IS NULL",[org]);
 });
 await page.goto(publicOrigin+"/kung-fu-infantil/");
 const belt=page.locator("section").filter({has:page.getByText("O caminho das faixas")}).locator("ol summary").first();
 await belt.press("Enter");
 await page.getByText(/Etapa 1 de/).first().waitFor();
 await page.getByText(/Próxima faixa ·/).first().waitFor();
 await page.goto(publicOrigin+"/horarios/");
 const group=page.locator("button[data-group]").nth(1);
 await group.click();
 const id=await group.getAttribute("data-group");
 const times=page.locator("[data-class]:visible");
 assert(await times.count()>0);
 assert(await times.evaluateAll((slots,id)=>slots.every(slot=>slot.dataset.class===id),id));
 assert((await times.first().locator("a").getAttribute("href")).includes("turma="+id));
 console.log("20E belts and schedule OK");
 await page.goto(adminOrigin+"/martial-arts/settings");
 await page.getByText("Editor do site e revista").click();
 await page.getByRole("button",{name:"Revisar",exact:true}).first().click();
 await page.getByRole("dialog").getByText("Publicar",{exact:true}).waitFor();
 await shot("editorial",768);
 const campaign=randomUUID();
 await put({...item,id:campaign,approved:true,state:"published",content:{...item.content,kind:"campaign",title:"Campanha de teste"}});
 await page.goto(publicOrigin+"/comece-aqui/");
 await page.getByText(item.content.title,{exact:true}).waitFor();
 await page.locator("#times").selectOption("both");
 await page.getByText("Plano sintético",{exact:true}).waitFor();
 await shot("guia",1440);
 await page.locator(".sports-theme-toggle").first().click();
 await shot("guia",390);
 await page.locator("#who").selectOption("children");
 await page.locator("[data-empty]").waitFor();
 await page.goto(publicOrigin+"/campanhas/"+campaign+"/");
 await page.getByText("Campanha de teste",{exact:true}).waitFor();
 assert(await page.locator('a[href*="campanha='+campaign+'"]').count());
 const response=await page.evaluate(async body=>(await fetch("/api/public/inquiries",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)})).status,
   {submissionKey:randomUUID(),campaign,name:"Experiência sintética",phone:"+5511999990012",email:null,disciplineId:null,classId:null,preferredDate:null,preferredSchedule:null,message:null,guardianName:null,guardianPhone:null,privacyAccepted:true,honeypot:""});
 assert.equal(response,201);
 await page.goto(adminOrigin+"/martial-arts/settings");
 const leads=api.replace("/editorial","/inquiries");
 const lead=(await adminCall(page,leads+"?page=1")).json.items.find(i=>i.campaign===campaign);
 assert(lead);
 const quick=(await adminCall(page,leads+"?page=1&search="+encodeURIComponent("Experiência sintética"))).json.items;
 assert(quick.some(s=>s.id===lead.id));
 assert(quick.every(s=>Object.keys(s).sort().join(",")==="id,name"));
 assert.equal((await adminCall(page,leads+"/"+lead.id+"/manual-contact","POST",{})).status,201);
 for(const action of ["assigned","follow_up"])assert.equal((await adminCall(page,leads+"/"+lead.id+"/workflow","POST",{action})).status,201);
 assert.equal((await adminCall(page,leads+"?page=1&referral="+randomUUID())).json.items.length,0);
 const trail=(await adminCall(page,leads+"/"+lead.id)).json;
 assert.equal(trail.questionnaire,"Não solicitado");
 assert.deepEqual(trail.history.slice(0,3).map(e=>e.kind),["follow_up","assigned","whatsapp_open"]);
 await put({...item,id:campaign,revision:1,state:"archived",content:{...item.content,kind:"campaign",title:"Campanha de teste"}});
 await put({...item,revision:3,state:"archived"});
 await withSchool(db=>db.query("UPDATE platform.financial_plans SET revision=revision+1 WHERE organization_id=$1 AND id=$2",[org,combinedPlanId]));
 assert.equal((await content()).length,0);
 console.info("20E/20F editorial, visibility, price reapproval and responsive browser OK");
}

async function verifyContractChanges({page,org,adminCall,withSchool,combinedPlanId}){
 const root="/admin/martial-arts/"+org;
 const post=(url,body)=>adminCall(page,root+url,"POST",body);
 const students=Array.from({length:3},()=>randomUUID());
 const checked=fn=>withSchool(async db=>{
   assert((await db.query("SELECT current_database() name")).rows[0].name.endsWith("_test"));
   return fn(db);
 });
 try{
  const {today,next,slots,revision}=await checked(async db=>{
   const {rows:[dates]}=await db.query(`SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date::text AS today,
     (date_trunc('month',now() AT TIME ZONE 'America/Sao_Paulo')+interval '1 month')::date::text AS next`);
   const {rows}=await db.query(`SELECT c.discipline_id AS discipline,w.id,c.revision FROM platform.class_weekly_sessions w
     JOIN platform.classes c ON c.organization_id=w.organization_id AND c.id=w.class_id WHERE c.organization_id=$1`,[org]);
   const {rows:[plan]}=await db.query("UPDATE platform.financial_plans SET available_for_enrollment=true WHERE organization_id=$1 AND id=$2 RETURNING revision",[org,combinedPlanId]);
   return {...dates,slots:rows,revision:plan.revision};
  });
  for(const [i,decision] of ["manual","no_extra","next"].entries()){
    const student=students[i],old=randomUUID();
    const modalities=await checked(async db=>{
      await db.query("INSERT INTO platform.students(organization_id,id,full_name,date_of_birth) VALUES ($1,$2,'Teste de ciclo','1990-01-01')",[org,student]);
      await db.query(`INSERT INTO platform.student_plans(organization_id,id,student_id,plan_id,agreed_cents,interval_months,starts_on,due_day)
       VALUES ($1,$2,$3,$4,24000,1,$5::date-90,10)`,[org,old,student,combinedPlanId,today]);
      const result=[];
      for(const slot of slots){
        await db.query("INSERT INTO platform.student_plan_modalities(organization_id,student_plan_id,discipline_id,discipline_name,weekly_lessons) SELECT organization_id,$2,id,name,1 FROM platform.disciplines WHERE organization_id=$1 AND id=$3",[org,old,slot.discipline]);
        const {rows:[e]}=await db.query("INSERT INTO platform.enrollments(organization_id,student_id,discipline_id,start_date,status) VALUES ($1,$2,$3,$4::date-90,'active') RETURNING id,revision",[org,student,slot.discipline,today]);
        await db.query("INSERT INTO platform.student_plan_enrollments(organization_id,student_plan_id,enrollment_id,student_id,discipline_id) VALUES($1,$2,$3,$4,$5)",[org,old,e.id,student,slot.discipline]);
        result.push({disciplineId:slot.discipline,enrollmentId:e.id,enrollmentRevision:e.revision,slots:[{weeklySessionId:slot.id,classRevision:slot.revision}]});
      }
      return result;
    });
    const revenue=async()=>BigInt((await adminCall(page,root+"/cash-summary?from="+today+"&to="+today)).json.contracted);
    const initial=await revenue();
    const body={studentId:student,planId:combinedPlanId,planRevision:revision,agreedCents:30000,priceOverrideReason:null,
      startsOn:decision==="next"?next:today,dueDay:10,modalities,replacesStudentPlan:{id:old,revision:1},cycleChange:{decision,reason:"Homologação isolada"}};
    const change=await post("/enrollments/agreements",body);
    assert.equal(change.status,201,JSON.stringify(change.json));
    assert.equal((await post("/enrollments/agreements",body)).status,409);
    assert.equal(change.json.enrollmentIds.length,2);
    assert.equal(await revenue(),initial+(decision==="next"?0n:6000n));
    const issue=periodStart=>post("/charges/generate",{studentPlanId:change.json.studentPlanId,periodStart,discountCents:0,discountReason:null});
    assert.equal((await issue(today.slice(0,7)+"-01")).status,409);
    if(decision==="manual")assert.equal((await post("/charges",{studentId:student,kind:"other",description:"Ajuste manual isolado",originalCents:123,discountCents:0,discountReason:null,dueDate:today})).status,201);
    const bill=await issue(next);
    assert.equal(bill.status,201,JSON.stringify(bill.json));
    assert.equal((await issue(next)).json.id,bill.json.id);
    await checked(async db=>{
      const {rows:[row]}=await db.query(`SELECT agreed_cents::int AS price,ends_on=$3::date-1 AS closed,
        (SELECT count(*)::int FROM platform.enrollments WHERE organization_id=$1 AND student_id=$4) AS enrollments,
        (SELECT sum(original_cents)::int FROM platform.charges WHERE organization_id=$1 AND student_id=$4) AS issued
        FROM platform.student_plans WHERE organization_id=$1 AND id=$2`,[org,old,body.startsOn,student]);
      assert.deepEqual(row,{price:24000,closed:true,enrollments:2,issued:decision==="manual"?30123:30000});
    });
  }
  console.info("20D cycle decisions OK");
 }finally{
  await checked(async db=>{
   for(const [table,where] of [
    ["charges","student_id=ANY($2)"],["student_plan_class_slots","student_plan_id IN (SELECT id FROM platform.student_plans WHERE organization_id=$1 AND student_id=ANY($2))"],
    ["student_plan_enrollments","student_id=ANY($2)"],["student_plan_modalities","student_plan_id IN (SELECT id FROM platform.student_plans WHERE organization_id=$1 AND student_id=ANY($2))"],
    ["student_plans","student_id=ANY($2)"],["enrollment_classes","enrollment_id IN (SELECT id FROM platform.enrollments WHERE organization_id=$1 AND student_id=ANY($2))"],
    ["enrollment_status_history","enrollment_id IN (SELECT id FROM platform.enrollments WHERE organization_id=$1 AND student_id=ANY($2))"],
    ["enrollments","student_id=ANY($2)"],["students","id=ANY($2)"]
   ])await db.query("DELETE FROM platform."+table+" WHERE organization_id=$1 AND "+where,[org,students]);
  });
 }
}
