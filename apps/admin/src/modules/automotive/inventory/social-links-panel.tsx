import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button, Loading } from "../../../components/ui";
import { useInventory } from "./context";
import { Problem } from "./ui";

export function SocialLinksPanel({ vehicleId, revision, disabled }: { vehicleId:string; revision:number; disabled:boolean }) {
  const {api,key,allowed,invalidate,setDirty}=useInventory(); const enabled=allowed("vehicles.read");
  const query=useQuery({queryKey:[...key,"social-links",vehicleId],queryFn:({signal})=>api.socialLinks(vehicleId,signal),enabled});
  const [url,setUrl]=useState(""); const [title,setTitle]=useState(""); const [editing,setEditing]=useState<string|null>(null);
  const mutation=useMutation({mutationFn:(body:{kind:"create"|"update"|"delete"|"reorder";id?:string;url?:string;title?:string;ids?:string[]})=>{
    const common={revision}; if(body.kind==="create")return api.saveSocialLink(vehicleId,{...common,url:body.url,title:body.title||null});
    if(body.kind==="update")return api.updateSocialLink(vehicleId,body.id!,{...common,url:body.url,title:body.title||null});
    if(body.kind==="delete")return api.deleteSocialLink(vehicleId,body.id!,revision);
    return api.reorderSocialLinks(vehicleId,{...common,ids:body.ids});
  },onSuccess:async()=>{setUrl("");setTitle("");setEditing(null);setDirty(false);await Promise.all([query.refetch(),invalidate()]);}});
  const items=query.data?.items??[]; const editable=(allowed("social_links.manage")||allowed("vehicles.update"))&&!disabled;
  function edit(id:string){const item=items.find(x=>x.id===id);if(!item)return;setEditing(id);setUrl(item.url);setTitle(item.title??"");}
  return <section className="stock-section"><h2>Publicações do Instagram</h2>
    <p>Links HTTPS de publicações e Reels associados ao veículo. A existência ou autoria da publicação não é verificada.</p>
    {query.isPending&&<Loading>Carregando links…</Loading>}{query.isError&&<Problem error={query.error} retry={()=>void query.refetch()}/>}
    {query.data&&<ol>{items.map((item,index)=><li key={item.id}>
      <strong>{item.contentType==="reel"?"Reel":"Publicação"}</strong> · {item.title||"Sem título"} · <a href={item.url} target="_blank" rel="noopener noreferrer">Abrir link</a>
      {editable&&<div className="stock-actions"><Button disabled={index===0||mutation.isPending} onClick={()=>{const ids=items.map(x=>x.id);[ids[index-1],ids[index]]=[ids[index],ids[index-1]];mutation.mutate({kind:"reorder",ids});}}>Mover para cima</Button>
      <Button disabled={index===items.length-1||mutation.isPending} onClick={()=>{const ids=items.map(x=>x.id);[ids[index],ids[index+1]]=[ids[index+1],ids[index]];mutation.mutate({kind:"reorder",ids});}}>Mover para baixo</Button>
      <Button disabled={mutation.isPending} onClick={()=>edit(item.id)}>Editar</Button><Button disabled={mutation.isPending} onClick={()=>mutation.mutate({kind:"delete",id:item.id})}>Remover</Button></div>}
    </li>)}</ol>}
    {editable&&<form className="stock-form" onSubmit={event=>{event.preventDefault();mutation.mutate({kind:editing?"update":"create",id:editing??undefined,url,title});}}>
      <label className="field">URL do Instagram<input className="input" type="url" required maxLength={2048} value={url} onChange={e=>{setUrl(e.target.value);setDirty(true);}} placeholder="https://www.instagram.com/p/.../" /></label>
      <label className="field">Título opcional<input className="input" maxLength={120} value={title} onChange={e=>{setTitle(e.target.value);setDirty(true);}} /></label>
      <div className="stock-actions"><Button type="submit" disabled={mutation.isPending||(!editing&&items.length>=20)}>{editing?"Salvar link":"Adicionar link"}</Button>{editing&&<Button type="button" onClick={()=>{setEditing(null);setUrl("");setTitle("");setDirty(false);}}>Cancelar edição</Button>}</div>
    </form>}
    {mutation.isError&&<Problem error={mutation.error}/>} {query.data&&!items.length&&<p>Nenhum link associado.</p>}
  </section>;
}
