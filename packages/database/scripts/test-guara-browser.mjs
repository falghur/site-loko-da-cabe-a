import {createRequire} from "node:module";
import {once} from "node:events";
import {spawn} from "node:child_process";
import assert from "node:assert/strict";
const {chromium}=createRequire("/opt/browser/package.json")("playwright-core");
const launch=()=>chromium.launch({executablePath:"/usr/bin/chromium",args:["--no-sandbox"]});
const size=width=>({width,height:width===390?844:960});
const failures=[];
async function check(page,name,shot=false){
 await page.evaluate(()=>document.fonts.ready);
 await page.waitForTimeout(140);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
 console.log("GM visual",name,overflow);
 if(/^(estoque|funil)-390-/.test(name)){
   const contrast=await page.evaluate(()=>{
     const heading=document.querySelector("h1");
     const luminance=color=>color.match(/[0-9]+/g).slice(0,3).reduce((y,n,i)=>{
       const c=Number(n)/255;
       return y+[.2126,.7152,.0722][i]*(c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
     },0);
     for(let el=heading;el;el=el.parentElement){
       const color=getComputedStyle(el).backgroundColor;
       if(!color.startsWith("rgb("))continue;
       const a=luminance(getComputedStyle(heading).color),b=luminance(color);
       return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
     }
     return null;
   });
   console.log("GM contrast",name,contrast);
   if(contrast!==null)assert(contrast>=3);
 }
 if(overflow>1){
   failures.push(name);
   console.log("GM overflow",await page.evaluate(()=>[...document.querySelectorAll("main *")].filter(x=>x.getBoundingClientRect().right>innerWidth+1&&!x.closest("[hidden]")).slice(0,8).map(x=>x.tagName+"."+x.className+" "+Math.round(x.getBoundingClientRect().right)).join("|")));
 }
 if(shot||overflow>1)await page.screenshot({path:"/qa/"+name+".png",animations:"disabled"});

}
async function go(page,base,path){
 const res=await page.goto(base+path);
 assert(res?.ok(),path.split("#")[0]+" "+res?.status());
}
export async function beforeSale({publicSite,origin,email,password,bridge,org,id,offer,secret,lead,v,other}){
 const browser=await launch();
 const vite=spawn(process.execPath,["node_modules/vite/bin/vite.js"],{
  cwd:new URL("../../../apps/admin/",import.meta.url),
  env:{...process.env,ADMIN_AUTH_ORIGIN:origin,ADMIN_AUTH_BRIDGE_KEY:bridge,ADMIN_AUTH_API_TARGET:"http://localhost:3000"},stdio:"ignore"});
 try{
 if(!process.env.GM_ADMIN){
 const p=await browser.newPage({viewport:size(1440),reducedMotion:"reduce"});
 p.setDefaultTimeout(6500);
 p.on("pageerror",e=>console.log("GM pageerror",e.name));
 await go(p,publicSite,"/veiculos/");
 const card=p.locator('[data-id="teste-guara"][data-list=favoritos]');
 await card.focus();assert(await card.evaluate(x=>x===document.activeElement));await p.keyboard.press("Enter");
 for(const slug of [v.slug,other.slug])for(const name of ["comparar","visita"])await p.locator('[data-list="'+name+'"][data-id="'+slug+'"]').click();
 await go(p,publicSite,"/veiculos/teste-guara/");
 await p.locator("[data-enlarge]").click();
 const dialog=p.locator("dialog[data-dialog]");
 await dialog.locator("[data-zoom]").click();
 assert.equal(await dialog.locator("[data-zoom]").getAttribute("aria-pressed"),"true");
 const counter=dialog.locator("[data-modal-count]"),original=await counter.textContent();
 await p.mouse.move(800,400);await p.mouse.down();await p.mouse.move(460,400,{steps:10});await p.mouse.up();
 await p.waitForTimeout(500);
 assert.notEqual(await counter.textContent(),original);
 await p.keyboard.press("Escape");
 for(const width of [390,1440,768]){
   await p.setViewportSize(size(width));
   for(const theme of ["light","dark"]){
    await p.evaluate(t=>localStorage.setItem("guara-public-theme",t),theme);
    const dark=theme==="dark",suffix="-"+width+"-"+theme;
    await go(p,publicSite,"/");
    assert.equal(await p.evaluate(()=>document.documentElement.dataset.publicTheme==="dark"),dark);
    await check(p,"inicio"+suffix,width===1440&&!dark);
    await go(p,publicSite,"/veiculos/");
    await check(p,"estoque"+suffix,width===390||width===1440&&!dark);
    await p.locator(".gm-guide summary").click();
    await p.locator("[data-purpose]").selectOption({index:1});
    await p.getByText(/Confira as portas/).first().waitFor();
    await check(p,"busca"+suffix,width===768&&!dark);
    await go(p,publicSite,"/veiculos/teste-guara/");
    await check(p,"ficha"+suffix,width===1440&&dark);
    await p.locator(".detail-actions a[href='#interesse']").click();
    await p.locator("[name=requestTrade]").check();
    await p.locator("[name=tradeBrand]").waitFor();
    await check(p,"troca"+suffix,width===390&&!dark);
    for(const name of ["favoritos","comparar","visita"]){
      await go(p,publicSite,"/garagem/?lista="+name);
      await p.locator("[data-garage] article").first().waitFor();
      assert.equal(await p.locator("[data-garage] article").count(),name==="favoritos"?1:2);
      await check(p,name+suffix,name==="comparar"&&width===768&&dark||name==="favoritos"&&width===390&&dark);
    }
    await p.locator("[data-garage] a.market-button").click();
    await p.locator("[data-visit-form]").waitFor();
    assert.equal(await p.locator("[name=additional]").count(),1);
    await check(p,"agenda"+suffix,width===390&&!dark);
    for(const name of ["radar","guia","entregas"]){
      await go(p,publicSite,"/"+name+"/");
      await check(p,name+suffix,name==="guia"&&width===1440&&!dark||name==="radar"&&width===390&&dark);
    }
   }
 }
 await go(p,publicSite,"/garagem/?lista=recentes");
 await p.locator("[data-garage] article").first().waitFor();
 await p.locator("[data-history]").click();
 await p.getByText("Histórico desativado.").waitFor();
 for(const width of [390,768,1440])for(const theme of ["light","dark"]){
   await p.setViewportSize(size(width));
   await p.evaluate(t=>localStorage.setItem("guara-public-theme",t),theme);
   await p.goto("about:blank");
   await go(p,publicSite,"/proposta/#"+offer+"."+secret);
   await p.getByText("Imprimir ou salvar PDF").waitFor();
   await check(p,"proposta-"+width+"-"+theme,width===390&&theme==="dark");
 }
 const bytes=await p.pdf({format:"A4"});
 assert(bytes.length>1000);
 console.log("GM public + PDF OK");
 }
 const page=await browser.newPage({viewport:size(1440),reducedMotion:"reduce"});
 page.setDefaultTimeout(10000);
 for(let i=0; i<60;i++){if((await fetch("http://localhost:5173/").catch(()=>null))?.ok)break;await page.waitForTimeout(100)}
 page.on("pageerror",e=>console.log("GM admin error",e.name));
 await go(page,origin,"/automotive/vehicles");
 await page.getByLabel("E-mail").fill(email);
 await page.getByLabel("Senha",{exact:true}).fill(password);
 await page.getByRole("button",{name:"Entrar"}).click();
 await page.waitForURL(origin+"/automotive/vehicles");
 const trigger=page.getByRole("button",{name:"Trocar organização"});
 await trigger.click();
 const company=page.getByRole("menuitem",{name:"Estoque A de teste"});
 if(await company.isEnabled())await company.click();else await page.keyboard.press("Escape");
 await go(page,origin,"/automotive/vehicles");
 await page.getByRole("heading",{name:"Estoque de veículos"}).waitFor();
 for(const width of [390,1440,768]){
  await page.setViewportSize(size(width));
  for(const theme of ["light","dark"]){
   await page.evaluate(t=>localStorage.setItem("admin-theme",t),theme);
   for(const [name,path,wait] of [["painel","","Operação do estoque"],["funil","/leads","Negociação sintética"],["perfil","/leads/"+lead,"Usado na troca"],["presenca","/vehicles/"+id,"Apresentação e preparação"]]){
    await go(page,origin,"/automotive"+path);
    await page.getByText(wait,{exact:false}).first().waitFor();
    if(name==="presenca")await page.getByText("Presença, preparação e transparência").click();
    if(name==="funil")await page.getByText("Negociação sintética",{exact:false}).first().click();
    if(name==="funil"&&width===390&&theme==="light"){
      const deal=page.locator(".gm-board details.stock-card[open]").first();
      await deal.getByText("Propostas comerciais",{exact:true}).click();
      await deal.locator("summary").filter({hasText:"Finalizada"}).first().click();
      await deal.getByText("Link privado e PDF").click();
      await deal.getByLabel("Link privado",{exact:true}).waitFor();
      await deal.getByText("Propostas comerciais",{exact:true}).click();
      await deal.getByLabel("Observações internas").first().fill("Registro sintético de homologação");
      const saved=page.waitForResponse(r=>r.url().endsWith("/records/deal")&&r.request().method()==="PUT");
      await deal.getByRole("button",{name:"Salvar revisão",exact:true}).first().click();
      assert.equal((await saved).status(),200);
    }
    if(name==="perfil")await page.getByText("Histórico comercial",{exact:true}).first().click();
    await check(page,name+"-"+width+"-"+theme,width===1440&&theme==="light"||width===390&&name==="funil"&&theme==="dark");
   }
  }
 }
 assert.deepEqual(failures,[]);
 }finally{
   await browser.close();
   if(vite.exitCode===null&&vite.signalCode===null){
     const ended=once(vite,"exit");
     vite.kill("SIGTERM");
     await ended;
   }
 }
}
export async function afterSale(publicSite){
 const browser=await launch();
 try{
 const p=await browser.newPage({viewport:size(768)});
 await go(p,publicSite,"/entregas/");
 await p.getByText("Entrega de teste").waitFor({timeout:4000});
 await check(p,"entregas-768",true);
 }finally{await browser.close()}
}
