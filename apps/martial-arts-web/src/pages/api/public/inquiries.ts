import type {APIRoute} from 'astro';import {z} from 'zod';import {organization} from '../../../lib/live';
const schema=z.strictObject({submissionKey:z.uuid(),campaign:z.uuid().optional(),referral:z.uuid().optional(),name:z.string().max(150),phone:z.string().max(32),email:z.string().max(254).nullable(),disciplineId:z.uuid().nullable(),classId:z.uuid().nullable(),preferredDate:z.iso.date().nullable(),preferredSchedule:z.string().max(300).nullable(),message:z.string().max(2000).nullable(),guardianName:z.string().max(150).nullable(),guardianPhone:z.string().max(32).nullable(),privacyAccepted:z.boolean(),honeypot:z.string().max(500)});
export const POST:APIRoute=async({request})=>{
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 const respond=(erro:string,status:number)=>Response.json({erro},{status,headers});
 if(!process.env.MARTIAL_ARTS_APP_ORIGIN||request.headers.get('origin')!==process.env.MARTIAL_ARTS_APP_ORIGIN||request.headers.get('content-type')?.split(';')[0].trim()!=='application/json')return respond('Solicitação inválida.',403);
 const org=organization();if(!org)return respond('Canal ainda não configurado.',503);
 const reader=request.body?.getReader();if(!reader)return respond('Formulário inválido.',400);const chunks:Uint8Array[]=[];let length=0;
 while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>10000){await reader.cancel();return respond('Formulário muito longo.',413);}chunks.push(value);}
 let body:unknown;try{const bytes=new Uint8Array(length);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}body=JSON.parse(new TextDecoder().decode(bytes));}catch{return respond('Formulário inválido.',400);}
 const parsed=schema.safeParse(body);if(!parsed.success)return respond('Revise os campos do formulário.',400);
 const bridge=process.env.AUTH_BRIDGE_KEY,origin=process.env.MARTIAL_ARTS_APP_ORIGIN;if(!bridge||!/^[A-Za-z0-9_-]{43}$/.test(bridge)||!origin)return respond('Canal temporariamente indisponível.',503);
 try{const response=await fetch(new URL('/public/martial-arts/inquiries',process.env.MARTIAL_ARTS_PUBLIC_API_ORIGIN??'http://api:3000'),{method:'POST',redirect:'error',signal:AbortSignal.timeout(5000),headers:{'Content-Type':'application/json','x-auth-bridge':bridge,Origin:origin},body:JSON.stringify({...parsed.data,organizationId:org})});const result:unknown=await response.json().catch(()=>({erro:'Solicitação temporariamente indisponível.'}));return Response.json(result,{status:response.status,headers});}catch{return respond('Não foi possível enviar agora. Tente novamente.',503);}
};
