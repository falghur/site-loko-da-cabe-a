import type {APIRoute} from "astro";
import {publicOrganization} from "../../../features/catalog/live";
export const prerender=false;
export const POST:APIRoute=async({request})=>{
 const org=publicOrganization();
 if(!org||request.headers.get("origin")!==process.env.APP_ORIGIN||Number(request.headers.get("content-length")??1000)>200)return new Response(null,{status:403});
 const [id,token]=(await request.text()).split(".");
 if(!/^[a-f0-9-]{36}$/.test(id)||!/^[-_a-zA-Z0-9]{43}$/.test(token))return new Response(null,{status:400});
 const res=await fetch(new URL("/public/automotive/"+org+"/offer/"+id,process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN??"http://api:3000"),{method:"PUT",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify({token}),signal:AbortSignal.timeout(5000)});
 return new Response(res.ok?res.body:null,{status:res.ok?200:404,headers:{"Content-Type":"application/json","Cache-Control":"private, no-store"}});
};
