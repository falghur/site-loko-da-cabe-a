import {useSearchParams, Link} from 'react-router-dom';
import {useQuery} from '@tanstack/react-query';
import {z} from 'zod';
import {adminRequest, type Organization} from '../../lib/auth-api';
import {schoolLinks} from './navigation';

export function useScope(){
 const [query]=useSearchParams();
 const id=(key:string)=>z.uuid().safeParse(query.get(key)).data??'';
 return {studentId:id("aluno"),classId:id("turma")};
}

export function Actions({org,student,group}:{org:Organization;student?:string;group?:string}){
 const targets=student?['enrollments','academic-assessments','achievements','graduation','certificates','store/sales']:
 group?['enrollments','attendance','curricula']:['store/categories','store/inventory','store/overview'];
 const suffix=student?'?aluno='+student:group?'?turma='+group:'';
 return <div className="stock-actions">{schoolLinks(org).filter(p=>targets.includes(p.path.slice('/martial-arts/'.length))).map(p=>
 <Link key={p.path} className="button" to={p.path+suffix}>{p.path.endsWith('/sales')?'Compras':group&&p.path.endsWith('/curricula')?'Avaliação por turma':p.name}</Link>)}</div>
}

const option=z.object({id:z.string(),name:z.string()});
export function Filters({org,user,value,update}:{org:Organization;user:string;value:Record<string,string>;update:(next:Record<string,string>)=>void}){
 const can=(p:string)=>org.permissions.includes('martial_arts.'+p);
 const root='/admin/martial-arts/'+org.id;
 const groups=useQuery({queryKey:['school',user,org.id,'classes','filters'],enabled:can('enrollments.read')&&can('classes.read'),queryFn:async({signal})=>{
   const items:z.infer<typeof option>[]=[];
   for(let page=1;;page++){
     const data=z.object({items:z.array(option),hasNext:z.boolean()}).parse(await(await adminRequest(root+'/classes?page='+page,{signal})).json());
     items.push(...data.items);
     if(!data.hasNext)return items;
   }
 }});
 const disciplines=useQuery({queryKey:['school',user,org.id,'disciplines','filters'],enabled:can('enrollments.read')&&can('disciplines.read'),queryFn:async({signal})=>z.array(option).parse(await(await adminRequest(root+'/disciplines',{signal})).json())});
 function field(key:string,label:string,items?:z.infer<typeof option>[]){
   return items&&<label>{label}<select value={value[key]??''} onChange={e=>{
     const next={...value,[key]:e.target.value};if(!next[key])delete next[key];update(next)
   }}><option value="">Todas</option>{items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
 }
 return <details className="school-panel"><summary>Filtros de alunos{Object.keys(value).length?` · ${Object.keys(value).length} ativos`:""}</summary><div className="stock-actions">{field('status','Situação',Object.entries({active:'Ativo',inactive:'Inativo',former:'Ex-aluno',suspended:'Suspenso'}).map(([id,name])=>({id,name})))}
 {field('disciplineId','Modalidade',disciplines.data)}{field('classId','Turma',groups.data)}
 {(groups.isError||disciplines.isError)&&<p role="alert">Alguns filtros estão indisponíveis.</p>}</div></details>
}

export function StudentAttendance({root,id,user}:{root:string;id:string;user:string}){
 const to=new Date().toISOString().slice(0,10);
 const from=to.slice(0,4)+'-01-01';
 const q=useQuery({queryKey:['school',user,root,'student-attendance',id,from,to],queryFn:async({signal})=>z.object({
   summary:z.object({present:z.number(),counted:z.number(),percentage:z.number().nullable()}),
   items:z.array(z.object({class:z.string(),date:z.string(),status:z.string(),sessionStatus:z.string()}))
 }).parse(await(await adminRequest(`${root}/students/${id}/attendance?from=${from}&to=${to}`,{signal})).json())});
 const labels:Record<string,string>={present:'Presença',absent:'Falta',late:'Atraso',excused:'Justificada'};
 return <details className="stock-section"><summary>Frequência geral · {q.data?.summary.percentage!=null?q.data.summary.percentage+'%':q.isPending?'Carregando…':q.isError?'Indisponível':'Sem frequência calculada'}</summary>
 {q.data&&<><p>{q.data.summary.present} presenças em {q.data.summary.counted} aulas contabilizadas</p>
 <h3>Registros deste ano · até 200</h3><ul>{q.data.items.map((r,i)=><li key={i}>{r.date.split('-').reverse().join('/')} · {r.class} · {r.sessionStatus==='cancelled'?'Cancelada':labels[r.status]}</li>)}</ul></>}</details>
}

type Choice={id:string;name:string}
export function useTrainingFilter(){
 const [params,set]=useSearchParams();
 const subject=params.get('modalidade')||'',level=params.get('faixa')||'';
 function change(key:string,value:string){
  const next=new URLSearchParams(params);
  if(key==='modalidade')next.delete('faixa');
  if(value)next.set(key,value);else next.delete(key);
  set(next,{replace:true});
 }
 function match(id:string,belt:string){return (!subject||id===subject)&&(!level||level===belt)}
 function controls(subjects:Choice[],levels:(Choice&{disciplineId:string})[]){
   return <div className="school-filter-bar">
    <label>Modalidade<select value={subject} onChange={e=>change('modalidade',e.target.value)}><option value="">Todas</option>
    {subjects.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
    <label>Faixa<select value={level} disabled={!subject} onChange={e=>change('faixa',e.target.value)}><option value="">Todas</option>
    {levels.filter(o=>o.disciplineId===subject).map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
   </div>
 }
 return {match,controls,active:!!subject||!!level};
}
