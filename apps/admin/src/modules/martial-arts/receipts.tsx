import {useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {z} from 'zod';
import {adminRequest,type Identity,type Organization} from '../../lib/auth-api';
import {PageHeading,Feedback,Loading} from '../../components/ui';
import {useScope} from './context';

const pageSchema=z.object({hasNext:z.boolean(),items:z.array(z.object({
 studentId:z.uuid(),id:z.uuid(),kind:z.enum(['event','exam']),result:z.string(),title:z.string(),name:z.string(),date:z.string(),
 belt:z.string().nullable(),revision:z.number(),issuer:z.string().nullable(),received:z.boolean().nullable(),recordedAt:z.string().nullable()
}))});
const labels:Record<string,string>={present:'Participação confirmada',approved:'Aprovado',not_approved:'Não aprovado',absent:'Ausente',pending:'Resultado pendente'};
export function SchoolCertificatesPage({org,user,canManage}:{org:Organization;user:Identity;canManage:boolean}){
 const {studentId}=useScope();
 const [page,go]=useState(1),[term,search]=useState(''),[busy,wait]=useState(false),[notice,tell]=useState('');
 const url='/admin/martial-arts/'+org.id+'/certificates/receipts';
 const params=new URLSearchParams({term,page:String(page),...(studentId?{studentId}:{})});
 const q=useQuery({queryKey:['school',user.id,org.id,'receipts',params.toString()],queryFn:async({signal})=>pageSchema.parse(await(await adminRequest(url+'?'+params,{signal})).json())});
 return <div className="school-page stock-page">
 <PageHeading title="Participação e certificados" description="O recebimento precisa ser confirmado pela equipe, inclusive em exames aprovados."/>
 {!studentId&&<label>Buscar aluno<input type="search" maxLength={100} value={term} onChange={e=>{go(1);search(e.target.value)}}/></label>}
 <p role="status">{notice}</p>
 {q.isPending?<Loading>Carregando histórico…</Loading>:q.isError?<Feedback title="Não foi possível consultar os recebimentos" error/>:<>
 {!q.data.items.length&&<p>Sem participações ou exames para exibir.</p>}
 {q.data.items.map(r=><details key={r.kind+r.id+r.studentId+r.revision} className="school-panel">
 <summary>{r.name} · {r.title} · {new Date(r.date).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})} · {labels[r.result]}{r.belt?' · '+r.belt:''} · {r.received?'Recebido':'Sem confirmação'}</summary>
 {r.recordedAt&&<p>{r.issuer||'Instituição não informada'} · Atualizado em {new Date(r.recordedAt).toLocaleString('pt-BR')}</p>}
 {canManage&&!['pending','absent'].includes(r.result)&&<form className="school-form-grid" onSubmit={async e=>{
  e.preventDefault();const data=new FormData(e.currentTarget);
  if(!confirm('Confirmar a situação de recebimento deste aluno?'))return;
  wait(true);
  try{
   await adminRequest(url,{method:'POST',headers:{'X-CSRF-Token':user.csrf,'Content-Type':'application/json'},
    body:JSON.stringify({studentId:r.studentId,kind:r.kind,id:r.id,received:data.has('received'),issuer:data.get('issuer'),revision:r.revision})});
   tell('Situação registrada.');await q.refetch();
  }catch{tell('Registro indisponível ou alterado. Atualize a página.')}
  finally{wait(false)}
 }}>
 <label>Instituição emissora<input name="issuer" maxLength={160} defaultValue={r.issuer??''}/></label>
 <label><input type="checkbox" role="switch" name="received" defaultChecked={!!r.received}/>Certificado recebido</label>
 <button className="button" disabled={busy}>Registrar situação</button></form>}
 </details>)}
 <div className="stock-actions"><button disabled={page===1} onClick={()=>go(page-1)}>Anterior</button>
 Página {page}<button disabled={!q.data.hasNext} onClick={()=>go(page+1)}>Próxima</button></div></>}
 </div>
}
