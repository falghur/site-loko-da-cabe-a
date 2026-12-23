import { Fragment } from "react";
import { CalendarDays, ClipboardList, Dumbbell, Globe, GraduationCap, LayoutDashboard, Megaphone, Settings, ShoppingBag, Users, Wallet, Contact, ArrowRight } from "lucide-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { searchKey } from "../../app/navigation-groups";
import { Feedback, PageHeading } from "../../components/ui";
import type { Organization } from "../../lib/auth-api";
import { schoolAreas, schoolArea, schoolLinks, type SchoolPage } from "./navigation";
import {useScope} from "./context";
import "./areas.css";

const icons = {
  Alunos:Users, Turmas:GraduationCap, Presenças:ClipboardList, Treinamento:Dumbbell, Eventos:CalendarDays,
  Financeiro:Wallet, Loja:ShoppingBag, Comunicação:Megaphone, "Site institucional":Globe,
  "Portal do aluno":Contact, Configurações:Settings
};
export function SchoolMenu({pages,filter,close}:{pages:SchoolPage[];filter:string;close:()=>void}) {
  const {pathname}=useLocation();
  const active=schoolArea(pages,pathname);
  const home={name:"Início",path:"/martial-arts",Icon:LayoutDashboard,group:"",current:pathname.replace(/\/$/,"")==="/martial-arts"};
  const links=[home,...schoolAreas(pages).flatMap(area=>{
    const matches=filter&&!searchKey(area.name).includes(filter)
      ? area.entries.filter(entry=>searchKey(entry.name).includes(filter))
      : [area];
    return matches.map(item=>({name:item.name,path:item.path,Icon:icons[area.name],group:area.group,
      current:item===area?active?.name===area.name:pathname===item.path}));
  })].filter(item=>!filter||searchKey(item.name).includes(filter));
  if(!links.length)return <p role="status" className="menu-empty">Nenhuma página encontrada.</p>;
  return <>{links.map(({name,group,Icon,path,current},i)=><Fragment key={path}>
    {!filter&&group&&group!==links[i-1]?.group&&<span className="menu-heading">{group}</span>}
    <Link to={path} aria-current={current?"page":undefined} aria-label={name} title={name} onClick={close}>
      <Icon size={19} aria-hidden="true"/><span>{name}</span>
    </Link>
  </Fragment>)}</>;
}

const contextual=["students/import","achievements","academic-assessments","store/categories","store/inventory","store/overview"];
export function SchoolTabs({pages}:{pages:SchoolPage[]}) {
  const {pathname,search}=useLocation();
  const {studentId,classId}=useScope();
  const area=schoolArea(pages,pathname);
  if(!area)return null;
  const config=area.name==="Configurações";
  const visible=area.entries.filter(p=>!contextual.includes(p.path.slice("/martial-arts/".length))||p.path===area.path||!area.entries.some(page=>page.path.endsWith("/students")||page.path.endsWith("/store/products")));
  const allowed=(key:string)=>pages.some(p=>p.path==="/martial-arts/"+key);
  if(studentId&&allowed("students")&&["enrollments","graduation","academic-assessments","achievements","certificates","store/sales","finance"].includes(pathname.slice("/martial-arts/".length)))
    return <Link className="button school-return" to={"/martial-arts/students/"+studentId}>← Ficha do aluno</Link>;
  if(classId&&allowed("classes")&&["enrollments","curricula","attendance"].includes(pathname.slice("/martial-arts/".length)))
    return <Link className="button school-return" to={"/martial-arts/classes/"+classId}>← Turma</Link>;
  if(config)return pathname===area.path?null:<nav className="school-tabs" aria-label="Configurações">
    <Link to={area.path}>← Configurações</Link>
    {pathname.endsWith("/disciplines")&&allowed("graduation")&&<Link to="/martial-arts/graduation">Faixas e graduações</Link>}
  </nav>;
  if(visible.length<2)return null;
  const current=area.entries.filter(p=>pathname===p.path||pathname.startsWith(p.path+"/")).sort((x,y)=>y.path.length-x.path.length)[0];
  return <nav className="school-tabs" aria-label={area.name}>
    {visible.map(page=><Link to={page.path+(area.name==="Treinamento"?search:"")} key={page.path} aria-current={page===current?"page":undefined}>{page.name}</Link>)}
  </nav>;
}

export function Configuration({org}:{org:Organization}) {
  const pages=schoolLinks(org);
  const cards=[
    ["settings","Geral","Dados da escola e horário de atendimento"],
    ["disciplines","Modalidades","Cadastro e organização das modalidades"],
    ["graduation","Modalidades · Graduações","Faixas e progressão por modalidade"],
    ["instructors","Equipe","Professores e vínculos"],
    ["portal-access","Acessos","Contas do Portal do aluno"],
    ["attendance","Presenças","Aulas, calendário e frequência"],
    ["announcements","Notificações","Avisos e preferências automáticas"]
  ].filter(([path])=>pages.some(p=>p.path==="/martial-arts/"+path));
  if(!pages.some(p=>p.path.endsWith("/configuration")))return <Feedback title="Acesso negado" error/>;
  return <div className="stock-page"><PageHeading title="Configurações" description="Escolha a área que deseja administrar."/>
    <div className="school-tiles">{cards.map(([path,name,info])=><Link to={"/martial-arts/"+path} className="stock-section" key={path}>
      <h2>{name}<ArrowRight size={17}/></h2><p>{info}</p></Link>)}</div>
  </div>;
}

export function StoreLanding({org}:{org:Organization}) {
  const page=schoolAreas(schoolLinks(org)).find(a=>a.name==="Loja");
  return page?<Navigate replace to={page.path}/>:<Feedback title="Acesso negado" error/>;
}
