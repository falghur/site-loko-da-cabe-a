import type { APIRoute } from "astro";
import { liveInventory } from "../../../features/catalog/live";
export const prerender=false;
export const GET:APIRoute=async({url})=>{
 const slug=url.searchParams.get("id")??"";
 if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)||slug.length>120)return new Response(null,{status:400});
 const result=await liveInventory.detail(slug);
 return Response.json(result.state==="ready"?result.data:null,{status:result.state==="ready"?200:result.state==="missing"?404:503,headers:{"Cache-Control":"private, no-store"}});
};
