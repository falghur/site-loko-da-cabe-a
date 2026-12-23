import {useEffect,useState} from "react";
import {Link,useLocation} from "react-router-dom";
import {useQuery} from "@tanstack/react-query";
import {z} from "zod";
import {Search} from "lucide-react";
import {Modal} from "../components/modal";
import {adminRequest} from "../lib/auth-api";
import {searchKey} from "./navigation-groups";

type Page={name:string;path:string};
const students=z.object({items:z.array(z.object({id:z.uuid(),fullName:z.string()}))});
export function SchoolSearch({pages,scope,org}:{pages:Page[];scope:string;org:string}){
 const [open,show]=useState(false),[text,set]=useState(""),[term,search]=useState("");
 const {pathname}=useLocation();
 const key="admin.quick."+scope;
 const [favorites,update]=useState(()=>new Set((localStorage.getItem(key)??"").split("|").filter(Boolean)));
 const [compact,density]=useState(localStorage.getItem(key+".compact")==="1");
 const [last,remember]=useState(localStorage.getItem(key+".last"));
 useEffect(()=>{
   const handle=(e:KeyboardEvent)=>{
     if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"&&!document.querySelector("dialog[open]")){
       e.preventDefault();show(true)
     }
   };
   window.addEventListener("keydown",handle);return ()=>window.removeEventListener("keydown",handle)
 },[]);
 useEffect(()=>{
   document.documentElement.classList.toggle("school-compact",compact);
   return ()=>document.documentElement.classList.remove("school-compact")
 },[compact]);
 const current=pages.find(p=>p.path===pathname)?.path;
 useEffect(()=>{show(false);set("");if(current){remember(localStorage.getItem(key+".last"));localStorage.setItem(key+".last",current)}},[current,key,pathname]);
 useEffect(()=>{const id=setTimeout(()=>search(text.trim()),250);return ()=>clearTimeout(id)},[text]);
 const ready=open&&term.length>=2&&term===text.trim();
 const groups=ready&&pages.some(p=>p.path==="/martial-arts/classes");
 const library=ready&&pages.some(p=>p.path==="/martial-arts/training-library");
 const endpoint="/admin/martial-arts/"+org;
 const trial=ready&&pages.some(p=>p.path==="/martial-arts/inquiries");
 const leads=useQuery({queryKey:["quick-trial",scope,term],enabled:trial,gcTime:0,queryFn:async({signal})=>z.object({items:z.array(z.object({id:z.uuid(),name:z.string()}))}).parse(await(await adminRequest(endpoint+"/inquiries?page=1&search="+encodeURIComponent(term),{signal})).json())});
 const classes=useQuery({queryKey:["quick-classes",scope,term],enabled:groups,gcTime:0,queryFn:async({signal})=>z.object({items:z.array(z.object({id:z.uuid(),name:z.string()}))}).parse(await(await adminRequest(endpoint+"/classes?page=1&search="+encodeURIComponent(term),{signal})).json())});
 const materials=useQuery({queryKey:["quick-materials",scope,term],enabled:library,gcTime:0,queryFn:async({signal})=>z.object({items:z.array(z.object({id:z.uuid(),title:z.string()}))}).parse(await(await adminRequest(endpoint+"/training-library/search?term="+encodeURIComponent(term),{signal})).json())});
 const enabled=ready&&pages.some(p=>p.path==="/martial-arts/students");
 const people=useQuery({queryKey:["quick",scope,term],enabled,gcTime:0,queryFn:async({signal})=>students.parse(await(await adminRequest("/admin/martial-arts/"+org+"/students?page=1&search="+encodeURIComponent(term),{signal})).json())});
 const matches=pages.filter(p=>searchKey(p.name).includes(searchKey(text))).sort((a,b)=>Number(favorites.has(b.path))-Number(favorites.has(a.path)));
 return <><button aria-label="Buscar no painel (Ctrl+K)" title="Buscar · Ctrl+K" onClick={()=>show(true)}><Search size={18}/></button>
 {open&&<Modal title="Busca e atalhos" busy={false} close={()=>{show(false);set("")}}>
 <div className="stock-form">
 <label>Buscar no painel<input autoFocus type="search" maxLength={80} value={text} onChange={e=>set(e.target.value)} placeholder="Página, aluno, turma, solicitação ou material"/></label>
 <button role="switch" aria-checked={compact} onClick={()=>{density(!compact);localStorage.setItem(key+".compact",compact?"0":"1")}}>Visualização compacta · {compact?"Sim":"Não"}</button>
 {!text&&pages.filter(p=>p.path===last).map(p=><Link key={p.path} to={p.path}>Última área · {p.name}</Link>)}
 {enabled&&(people.isError?<p role="alert">Consulta indisponível.</p>:people.data?.items.slice(0,8).map(s=><Link key={s.id} to={"/martial-arts/students/"+s.id}>{s.fullName} →</Link>))}
 {trial&&leads.data?.items.slice(0,8).map(s=><Link key={s.id} to={"/martial-arts/inquiries/"+s.id}>Experimental · {s.name}</Link>)}
 {groups&&classes.data?.items.slice(0,8).map(c=><Link key={c.id} to={"/martial-arts/classes/"+c.id}>Turma · {c.name}</Link>)}
 {library&&materials.data?.items.map(m=><Link onClick={()=>show(false)} key={m.id} to="/martial-arts/training-library" state={{material:m.id}}>Material · {m.title}</Link>)}
 {matches.map(p=><div key={p.path} className="stock-actions"><button aria-label={"Favorito · "+p.name} aria-pressed={favorites.has(p.path)} onClick={()=>{
   const next=new Set(favorites);if(!next.delete(p.path))next.add(p.path);
   update(next);localStorage.setItem(key,[...next].join("|"));
 }}>{favorites.has(p.path)?"★":"☆"}</button><Link to={p.path} onClick={()=>show(false)}>{p.name}</Link></div>)}
 {!matches.length&&!leads.data?.items.length&&!people.data?.items.length&&!classes.data?.items.length&&!materials.data?.items.length&&<p role="status">Nenhuma página encontrada.</p>}
 </div></Modal>}</>
}
