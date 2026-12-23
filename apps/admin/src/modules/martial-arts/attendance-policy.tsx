import QRCode from 'qrcode';
import {useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {adminRequest,type Identity,type Organization} from '../../lib/auth-api';
import {z} from 'zod';

const schema=z.object({installed:z.boolean(),revision:z.number().optional(),enabled:z.boolean().optional(),before:z.number().optional(),after:z.number().optional()});
export function AttendancePolicy({org,user}:{org:Organization;user:Identity}){
 const root='/admin/martial-arts/'+org.id+'/attendance-policy';
 const q=useQuery({queryKey:['school',user.id,org.id,'attendance-policy'],queryFn:async({signal})=>schema.parse(await(await adminRequest(root,{signal})).json())});
 const [image,setImage]=useState(''),[message,tell]=useState(''),[pending,wait]=useState(false);
 const url=new URL('/portal/?presenca=1',import.meta.env.VITE_MARTIAL_ARTS_ORIGIN||'http://localhost:4322').href;
 useEffect(()=>{if(q.data?.enabled)QRCode.toDataURL(url,{width:360,margin:3}).then(setImage).catch(()=>tell('Não foi possível gerar o código.'))},[url,q.data?.enabled]);
 const current=q.data;
 return <details className="school-panel"><summary>Chamada automática · {q.isPending?'Carregando…':current?.installed?current.enabled?'Ativa':'Desativada':'Indisponível'}</summary>
 {current?.installed?<><p>Usa o horário da escola. Na abertura, o aluno confirma a presença com a própria conta. No encerramento, quem era esperado e ficou sem registro recebe falta.</p>
 <form className="school-form-grid" key={current.revision} onSubmit={async e=>{
   e.preventDefault();const fields=new FormData(e.currentTarget);
   if(!confirm('Aplicar a configuração às próximas aulas? Chamadas já iniciadas precisarão de conferência manual.'))return;
   wait(true);
   try{
    await adminRequest(root,{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':user.csrf},body:JSON.stringify({
     enabled:fields.has('enabled'),revision:current.revision,before:Number(fields.get('before')),after:Number(fields.get('after'))
    })});
    await q.refetch();tell('Configuração salva.');
   }catch{tell('Não foi possível salvar. Atualize a página e confira suas permissões.')}
   finally{wait(false)}
 }}>
 <label>Minutos antes do início<input name="before" required type="number" min="0" max="1440" defaultValue={current.before}/></label>
 <label>Minutos após o fim<input name="after" required type="number" min="0" max="1440" defaultValue={current.after}/></label>
 <label><input role="switch" type="checkbox" name="enabled" defaultChecked={current.enabled}/>Ativar chamada automática</label>
 <button className="button" disabled={pending}>Salvar configuração</button></form>
 {current.enabled&&image&&<><img width={190} height={190} alt="QR Code de check-in no Portal" src={image}/>
 <p><a href={image} download="presenca.png">Baixar QR Code</a> · <a href={url}>{url}</a></p>
 <p>O código fixo pode ser compartilhado. Confira a presença física em caso de dúvida.</p></>}
 </>:<p>{q.isPending?'Consultando política…':'Configuração indisponível neste ambiente. A chamada manual continua disponível.'}</p>}
 <p role="status">{message}</p></details>
}
