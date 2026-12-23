import type {LiveVehicle} from "../catalog/live";
import {vehicleSpecs,statusLabels,vehiclePath} from "../catalog/presentation";
import {browserPhoto} from "../catalog/photo-path";
import {onPage} from "../../scripts/page";

const limits={favoritos:60,comparar:3,recentes:12,visita:10};
type List=keyof typeof limits;
const isList=(name:string):name is List=>Object.hasOwn(limits,name);
function load(name:List):string[]{
 try{
 const ids:unknown=JSON.parse(localStorage.getItem("gm."+name)||"[]");
 return Array.isArray(ids)?Array.from(new Set(ids.filter((x):x is string=>typeof x==="string"&&x.length<=120&&/^[a-z0-9]+(-[a-z0-9]+)*$/.test(x)))).slice(0,limits[name]):[];
 }catch{return []}
}
function el<K extends keyof HTMLElementTagNameMap>(tag:K,text=""){
 const node=document.createElement(tag);node.textContent=text;return node;
}
const names={favoritos:["Favoritar","Salvo"],comparar:["Comparar","✓ Comparar"],visita:["+ Visita","✓ Visita"],recentes:["",""]};
onPage(signal=>{
 const notice=el("div");notice.className="gm-toast";notice.setAttribute("role","status");
 document.body.append(notice);
 let timer=0;
 function inform(message:string){
   notice.replaceChildren(message);
   const link=el("a","Minha garagem →");link.href="/garagem/";notice.append(link);
   clearTimeout(timer);timer=window.setTimeout(()=>notice.replaceChildren(),4000);
 }
 function write(key:string,value:string){
   try{localStorage.setItem("gm."+key,value)}catch{inform("Armazenamento indisponível.")}
 }
 function enabled(){try{return localStorage.getItem("gm.privado")!=="1"}catch{return false}}
 const viewed=document.querySelector<HTMLElement>("[data-viewed]")?.dataset.viewed;
 if(enabled()&&viewed)write("recentes",JSON.stringify([viewed,...load("recentes").filter(s=>s!==viewed)].slice(0,12)));
 const root=document.querySelector<HTMLElement>("[data-garage]");
 const tab=new URLSearchParams(location.search).get("lista")||"favoritos";
 const list=isList(tab)?tab:"favoritos";
 function sync(){
   for(const button of document.querySelectorAll<HTMLButtonElement>("button[data-list]")){
     const {list="",id=""}=button.dataset;
     if(!isList(list))continue;
     const active=load(list).includes(id);
     button.setAttribute("aria-pressed",String(active));button.textContent=names[list][Number(active)];
   }
   for(const link of document.querySelectorAll<HTMLElement>("[data-count]")){
     const key=link.dataset.count||"";
     if(isList(key))link.textContent=String(load(key).length);
   }
 }
 let version=0;
 async function show(){
   sync();if(!root)return;
   const run=++version;
   const history=document.querySelector<HTMLButtonElement>("[data-history]");
   if(history)history.textContent=enabled()?"Desativar histórico":"Ativar histórico";
   root.replaceChildren();
   const ids=load(list);
   if(!ids.length){root.append(el("p",list==="recentes"&&!enabled()?"Histórico desativado.":"Nenhum veículo nesta lista. Explore o estoque para começar."));return}
   root.append(el("p","Consultando estoque…"));
   const rows:LiveVehicle[]=[];let unavailable=false;
   for(let i=0;i<ids.length;i+=4){
     if(signal.aborted||run!==version)return;
     await Promise.all(ids.slice(i,i+4).map(async id=>{
       try{
        const res=await fetch("/api/public/ficha?id="+id,{cache:"no-store",signal});
        if(res.ok)rows.push(await res.json());else if(res.status!==404)unavailable=true;
       }catch{unavailable=true}
     }));
   }
   if(signal.aborted||run!==version)return;
   rows.sort((a,b)=>ids.indexOf(a.slug)-ids.indexOf(b.slug));
   root.replaceChildren();
   if(rows.length!==ids.length){
     root.append(el("p",unavailable?"Algumas fichas não carregaram. Tente novamente.":"Anúncios retirados não aparecem aqui."));
     if(!unavailable)write(list,JSON.stringify(rows.map(v=>v.slug)));
   }
   const selected=rows.filter(v=>v.status!=="sold").map(v=>v.slug);
   if(list==="visita"&&selected.length&&root.dataset.schedule){
     const visit=el("a","Solicitar visita →");visit.className="market-button";visit.href="/agendar-visita/?veiculo="+selected.join("&veiculo=");root.append(visit);
   }
   const grid=el("div");grid.className="gm-grid";root.append(grid);
   function specs(v:LiveVehicle):Record<string,string|undefined>{
     return {"Versão":v.version??undefined,"Categoria":v.category==="car"?"Carro":v.category==="motorcycle"?"Moto":"Outro",
      ...Object.fromEntries(vehicleSpecs(v).map(s=>[s.label,s.value])),
      "Motor":v.engine??undefined,"Carroceria":v.bodyType??undefined,"Cilindrada":v.displacementCc?v.displacementCc+" cm³":undefined,
      "Equipamentos":v.features.join(", "),"Situação":statusLabels[v.status],"Apresentação":v.visit??"Localização a confirmar"};
   }
   for(const v of rows){
     const card=el("article");const link=el("a");link.href=vehiclePath(v.slug);
     const src=browserPhoto(v.cover.src,"medium");
     if(src){const img=el("img");img.src=src;img.alt=v.cover.alt;img.loading="lazy";link.append(img)}
     link.append(el("h2",v.brand+" "+v.model));card.append(link,el("strong",new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"}).format(v.price/100)));
     const fields=el("dl");
     for(const [key,value] of Object.entries(specs(v))){
       if(!value)continue;
       const dd=el("dd",value);if(list==="comparar"&&rows.some(r=>specs(r)[key]!==value))dd.className="gm-diff";
       fields.append(el("dt",key),dd);
     }
     const tools=el("div");tools.className="gm-tools";
     for(const action of ["favoritos","comparar","visita"]){
       if(action==="visita"&&v.status==="sold")continue;
       const button=el("button");button.dataset.list=action;button.dataset.id=v.slug;tools.append(button);
     }
     card.append(fields,tools);grid.append(card);
   }
   sync();
 }
 document.addEventListener("click",event=>{
   const button=event.target instanceof Element?event.target.closest<HTMLButtonElement>("button[data-list],button[data-history],button[data-clear]"):null;
   if(!button)return;
   const {id,list:key=""}=button.dataset;
   if(id&&isList(key)){
     const ids=load(key),remove=ids.includes(id);
     if(!remove&&ids.length>=limits[key]){inform("Limite de "+limits[key]+" veículos.");return}
     write(key,JSON.stringify(remove?ids.filter(x=>x!==id):[id,...ids]));
     if(!root)inform(remove?"Removido.":"Adicionado à lista.");
     if(key!==list){sync();return}
   }else{
     if(button.hasAttribute("data-history"))write("privado",enabled()?"1":"0");
     write("recentes","[]");
   }
   void show();
 },{signal});
 window.addEventListener("pageshow",e=>{if(e.persisted)void show()},{signal});
 window.addEventListener("storage",()=>void show(),{signal});
 void show();
});
