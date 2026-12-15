import { Modal } from "../components/modal";
import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { adminRequest, type Identity, type Organization } from "../lib/auth-api";
import { Button, Loading, PageHeading } from "../components/ui";

const itemSchema = z.object({ id: z.string().uuid(), sourceType: z.enum(["upload", "youtube", "instagram"]), externalUrl: z.string().nullable(),
  title: z.string(), description: z.string().nullable(), transcript: z.string().nullable(), posterAlt: z.string().nullable(), state: z.string(),
  category: z.enum(["testimonials","vehicles","upcoming_arrivals","krav_maga_bukan","shen_zhen_tao","events","institutional"]),
  galleryVisible: z.boolean(), homepageVisible: z.boolean(), featured: z.boolean(), displayOrder: z.number().int(),
  publicationAuthorized: z.boolean(), published: z.boolean(), durationSeconds: z.number().nullable(), width: z.number().nullable(), height: z.number().nullable(),
  sourceBytes: z.number().nullable(), outputBytes: z.number().nullable(), failureMessage: z.string().nullable(), revision: z.number(),
  posterUrl: z.string().nullable(), playbackUrl: z.string().nullable(), embedUrl: z.string().nullable() });
type Item = z.infer<typeof itemSchema>;
type Props = { business: "automotive" | "martial-arts"; organization: Organization; user: Identity; canManage: boolean };
const formatSize = (n: number | null) => n === null ? "—" : `${(n / 1024 / 1024).toFixed(1)} MiB`;

export function VehicleVideosPanel({ organization, user, vehicleId, canManage }: { organization: Organization; user: Identity; vehicleId: string; canManage: boolean }) {
  const root = `/admin/automotive/${encodeURIComponent(organization.id)}/vehicles/${vehicleId}/videos`;
  const libraryRoot = `/admin/automotive/${encodeURIComponent(organization.id)}/videos`;
  const client = useQueryClient(), key = ["vehicle-videos", organization.id, vehicleId], libraryKey = ["video-library", "automotive", organization.id];
  const [selected, setSelected] = useState(""), [notice, setNotice] = useState("");
  const videos = useQuery({ queryKey: key, queryFn: async ({ signal }) => itemSchema.array().parse((await (await adminRequest(root, { signal })).json()).items) });
  const library = useQuery({ queryKey: libraryKey, queryFn: async ({ signal }) => itemSchema.array().parse((await (await adminRequest(libraryRoot, { signal })).json()).items), enabled: canManage });
  async function mutate(path: string, method: string, body?: unknown) {
    const response = await adminRequest(path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), "X-CSRF-Token": user.csrf }, body: body ? JSON.stringify(body) : undefined });
    const data = await response.json(); if (!response.ok) throw new Error(data.erro || "Não foi possível atualizar os vídeos.");
    await client.invalidateQueries({ queryKey: key }); setNotice("Vídeos do veículo atualizados.");
  }
  const attach = useMutation({ mutationFn: () => mutate(`${root}/${selected}`, "POST"), onSuccess: () => setSelected("") });
  const changeOrder = useMutation({ mutationFn: (ids: string[]) => mutate(`${root}/order`, "PUT", { videoIds: ids }) });
  const detach = useMutation({ mutationFn: (id: string) => mutate(`${root}/${id}`, "DELETE") });
  return <section className="stock-section"><h2>Vídeos do veículo</h2><p>Associe vídeos já cadastrados na biblioteca Automotive.</p>
    {videos.isPending ? <Loading>Carregando vídeos…</Loading> : videos.isError ? <p role="alert">Não foi possível carregar os vídeos.</p> : videos.data.length === 0 ? <p>Nenhum vídeo associado.</p> :
      <div className="commercial-cards">{videos.data.map((item, index) => <article className="stock-card" key={item.id}>{item.posterUrl && <img src={item.posterUrl} alt={item.posterAlt || "Capa do vídeo"} loading="lazy" />}
        {item.playbackUrl && <video controls preload="none" poster={item.posterUrl || undefined} src={item.playbackUrl} />}<h3>{item.title}</h3><p>{item.published ? "Publicado" : "Rascunho"} · posição {index + 1}</p>
        {canManage && <div className="stock-actions"><Button className="secondary" disabled={index===0} onClick={()=>{const ids=videos.data.map(x=>x.id);[ids[index-1],ids[index]]=[ids[index],ids[index-1]];changeOrder.mutate(ids);}}>↑</Button>
          <Button className="secondary" disabled={index===videos.data.length-1} onClick={()=>{const ids=videos.data.map(x=>x.id);[ids[index+1],ids[index]]=[ids[index],ids[index+1]];changeOrder.mutate(ids);}}>↓</Button>
          <Button className="secondary" onClick={()=>{if(window.confirm(`Desvincular “${item.title}” deste veículo?`))detach.mutate(item.id);}}>Desvincular</Button></div>}
      </article>)}</div>}
    {canManage && <div className="stock-actions"><label>Adicionar vídeo<select className="input" value={selected} onChange={e=>setSelected(e.target.value)}><option value="">Selecione um vídeo publicado</option>
      {(library.data??[]).filter(item=>item.published&&item.state==="ready"&&!videos.data?.some(linked=>linked.id===item.id)).map(item=><option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      <Button className="primary" disabled={!selected||attach.isPending} onClick={()=>attach.mutate()}>Vincular vídeo</Button></div>}
    {notice&&<p role="status">{notice}</p>}{attach.isError&&<p role="alert">{attach.error.message}</p>}{changeOrder.isError&&<p role="alert">{changeOrder.error.message}</p>}{detach.isError&&<p role="alert">{detach.error.message}</p>}
  </section>;
}

export function VehicleLeadsPanel({ organization, vehicleId }: { organization: Organization; vehicleId: string }) {
  const query = useQuery({ queryKey: ["vehicle-leads", organization.id, vehicleId], queryFn: async ({ signal }) => {
    const params = new URLSearchParams({ vehicleId, page: "1", pageSize: "50" });
    const response = await adminRequest(`/admin/automotive/${encodeURIComponent(organization.id)}/leads?${params}`, { signal });
    if (!response.ok) throw new Error("Não foi possível carregar os interessados deste veículo.");
    return z.object({ items: z.array(z.object({ id: z.string().uuid(), name: z.string(), phone: z.string(), email: z.string().nullable(),
      status: z.string(), source: z.string(), arrivalTitle: z.string().nullable(), createdAt: z.string() })), total: z.number() }).parse(await response.json());
  } });
  return <section className="stock-section"><h2>Interessados</h2>
    {query.isPending ? <Loading>Carregando interessados…</Loading> : query.isError ? <p role="alert">Não foi possível carregar interessados.</p> : query.data.items.length === 0 ? <p>Nenhum interessado associado.</p> :
      <div className="commercial-cards">{query.data.items.map(lead => <article className="stock-card" key={lead.id}><h3>{lead.name}</h3>
        <p>{lead.source === "upcoming_arrival" ? `Origem: chegada “${lead.arrivalTitle || "anúncio de chegada"}”` : "Origem: anúncio do veículo"} · {lead.status}</p>
        <p><a href={`https://wa.me/${lead.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">{lead.phone} · conversar ↗</a>
          {lead.email && <> · <a href={`mailto:${encodeURIComponent(lead.email)}`}>{lead.email}</a></>}</p>
        <a className="stock-record" href={`/automotive/leads/${lead.id}`}>Abrir interessado</a>
      </article>)}</div>}
    {query.isSuccess && query.data.total > query.data.items.length && <p>Mostrando {query.data.items.length} de {query.data.total} interessados. Veja a listagem para acessar os demais.</p>}
  </section>;
}

export function VideoManager({ business, organization, user, canManage }: Props) {
  const root = `/admin/${business}/${encodeURIComponent(organization.id)}/videos`;
  const cache = useQueryClient(), key = ["video-library", business, organization.id];
  const [title, setTitle] = useState(""), [description, setDescription] = useState(""), [transcript, setTranscript] = useState("");
  const [url, setUrl] = useState(""), [file, setFile] = useState<File | null>(null), [authorized, setAuthorized] = useState(false);
  const [progress, setProgress] = useState(0), [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<string | null>(null), [editTitle, setEditTitle] = useState(""), [editDescription, setEditDescription] = useState(""), [editTranscript, setEditTranscript] = useState("");
  const [editCategory, setEditCategory] = useState<Item["category"]>("institutional"), [editGalleryVisible, setEditGalleryVisible] = useState(true);
  const [editHomepageVisible, setEditHomepageVisible] = useState(false), [editFeatured, setEditFeatured] = useState(false), [editDisplayOrder, setEditDisplayOrder] = useState("0");
  const [replaceFile, setReplaceFile] = useState<File | null>(null), [posterFile, setPosterFile] = useState<File | null>(null), [posterAlt, setPosterAlt] = useState("");
  const [adding, setAdding] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  useEffect(() => { if (!file) { setPreviewUrl(null); return; } const objectUrl = URL.createObjectURL(file); setPreviewUrl(objectUrl); return () => URL.revokeObjectURL(objectUrl); }, [file]);
  const list = useQuery({ queryKey: key, queryFn: async ({ signal }) => itemSchema.array().parse((await (await adminRequest(root, { signal })).json()).items) });
  const categoryOptions = business === "automotive"
    ? [{ id: "testimonials", label: "Depoimentos" }, { id: "vehicles", label: "Veículos" }, { id: "upcoming_arrivals", label: "O que vem por aí" }, { id: "institutional", label: "Institucional" }]
    : [{ id: "testimonials", label: "Depoimentos" }, { id: "krav_maga_bukan", label: "Krav Maga Bukan" }, { id: "shen_zhen_tao", label: "Shen Zhen Tao" }, { id: "events", label: "Eventos" }, { id: "institutional", label: "Institucional" }];
  const beginEdit = (item: Item) => { setEditing(item.id); setEditTitle(item.title); setEditDescription(item.description ?? ""); setEditTranscript(item.transcript ?? "");
    setEditCategory(item.category); setEditGalleryVisible(item.galleryVisible); setEditHomepageVisible(item.homepageVisible); setEditFeatured(item.featured); setEditDisplayOrder(String(item.displayOrder)); };
  async function send(path: string, method: string, body: unknown) {
    const response = await adminRequest(root + path, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify(body) });
    const json = await response.json(); if (!response.ok) throw new Error(typeof json.erro === "string" ? json.erro : "Não foi possível salvar o vídeo.");
    return json;
  }
  async function upload() {
    if (!file || !title.trim()) throw new Error("Escolha um MP4 e informe o título.");
    const params = new URLSearchParams({ title: title.trim(), description, transcript, authorized: String(authorized) });
    await new Promise<void>((resolve, reject) => {
      const request = new XMLHttpRequest(); request.open("POST", `${root}/upload?${params}`); request.setRequestHeader("X-CSRF-Token", user.csrf);
      request.upload.onprogress = event => { if (event.lengthComputable) setProgress(Math.round(event.loaded * 100 / event.total)); };
      request.onerror = () => reject(new Error("O envio foi interrompido.")); request.onload = () => {
        let result: unknown; try { result = JSON.parse(request.responseText); } catch { result = null; }
        if (request.status < 200 || request.status >= 300) reject(new Error(result && typeof result === "object" && "erro" in result ? String(result.erro) : "Falha ao enviar o vídeo."));
        else resolve();
      };
      const data = new FormData(); data.append("video", file); request.send(data);
    });
  }
  function multipart(path: string, field: string, selectedFile: File, onProgress?: (percent: number) => void) {
    return new Promise<void>((resolve, reject) => {
      const request = new XMLHttpRequest(); request.open("POST", root + path); request.setRequestHeader("X-CSRF-Token", user.csrf);
      request.upload.onprogress = event => { if (event.lengthComputable) onProgress?.(Math.round(event.loaded * 100 / event.total)); };
      request.onerror = () => reject(new Error("O envio foi interrompido.")); request.onload = () => {
        let result: unknown; try { result = JSON.parse(request.responseText); } catch { result = null; }
        if (request.status < 200 || request.status >= 300) reject(new Error(result && typeof result === "object" && "erro" in result ? String(result.erro) : "Falha ao enviar o arquivo."));
        else resolve();
      };
      const data = new FormData(); data.append(field, selectedFile); request.send(data);
    });
  }
  const mutation = useMutation({ mutationFn: upload, onSuccess: async () => {
    setAdding(false); setUrl(""); setTitle(""); setDescription(""); setTranscript(""); setFile(null); setAuthorized(false); setProgress(0); setNotice("Vídeo recebido e encaminhado para processamento.");
    await cache.invalidateQueries({ queryKey: key });
  } });
  const external = useMutation({ mutationFn: () => send("/external", "POST", { url, title, description: description || null, transcript: transcript || null }),
    onSuccess: async () => { setAdding(false); setTitle(""); setFile(null); setUrl(""); setDescription(""); setTranscript(""); setNotice("Link adicionado à biblioteca."); await cache.invalidateQueries({ queryKey: key }); } });
  const itemAction = useMutation({ mutationFn: ({ item, action, body }: { item: Item; action: string; body: unknown }) => send(`/${item.id}/${action}`, "POST", body),
    onSuccess: async () => { setNotice("Alterações salvas."); await cache.invalidateQueries({ queryKey: key }); } });
  const remove = useMutation({ mutationFn: (item: Item) => {
    const query = new URLSearchParams({ revision: String(item.revision) });
    return adminRequest(`${root}/${item.id}?${query}`, { method: "DELETE", headers: { "X-CSRF-Token": user.csrf } }).then(async r => { const data = await r.json(); if (!r.ok) throw new Error(data.erro || "Falha ao remover."); });
  }, onSuccess: async () => { setNotice("Vídeo removido da biblioteca."); await cache.invalidateQueries({ queryKey: key }); } });
  const update = useMutation({ mutationFn: ({ item, body }: { item: Item; body: object }) => send(`/${item.id}`, "PATCH", { revision: item.revision, ...body }),
    onSuccess: async () => { setEditing(null); setNotice("Dados do vídeo atualizados."); await cache.invalidateQueries({ queryKey: key }); } });
  const replace = useMutation({ mutationFn: async (item: Item) => {
    if (!replaceFile) throw new Error("Selecione o novo arquivo MP4.");
    const params = new URLSearchParams({ revision: String(item.revision), title: editTitle.trim() || item.title,
      description: editDescription, transcript: editTranscript, authorized: String(authorized) });
    await multipart(`/${item.id}/replace?${params}`, "video", replaceFile, setProgress);
  }, onSuccess: async () => { setReplaceFile(null); setProgress(0); setNotice("Substituição recebida e encaminhada para processamento."); await cache.invalidateQueries({ queryKey: key }); } });
  const customPoster = useMutation({ mutationFn: async (item: Item) => {
    if (!posterFile || !posterAlt.trim()) throw new Error("Selecione a capa e informe o texto alternativo.");
    const params = new URLSearchParams({ revision: String(item.revision), alt: posterAlt.trim() });
    await multipart(`/${item.id}/poster?${params}`, "poster", posterFile);
  }, onSuccess: async () => { setPosterFile(null); setPosterAlt(""); setNotice("Capa personalizada salva."); await cache.invalidateQueries({ queryKey: key }); } });
  function submit(event: FormEvent) { event.preventDefault(); setNotice(""); mutation.mutate(); }
  return <main className={business === "automotive" ? "stock-page automotive-media" : "school-page stock-page school-media-page"}>
    {business === "automotive" ? <header className="stock-header"><div><h1>Vídeos</h1><p>Arquivos MP4 são otimizados em segundo plano; links aceitos do YouTube e Instagram.</p></div></header>
      : <PageHeading title="Vídeos da escola" description="Arquivos enviados são processados em segundo plano; links aceitos do YouTube e Instagram." />}
    {canManage && <div><Button className="primary" onClick={() => { setNotice(""); setAdding(true); }}>Adicionar vídeo</Button></div>}
    {canManage && adding && <Modal drawer title="Adicionar vídeo" busy={mutation.isPending || external.isPending}
      close={() => { setAdding(false); setTitle(""); setFile(null); setDescription(""); setUrl(""); setTranscript(""); setAuthorized(false); mutation.reset(); external.reset(); }}>
    <form className={`stock-form${business === "martial-arts" ? " school-panel" : ""}`} onSubmit={submit}>
      <fieldset><legend>Adicionar vídeo</legend>
        <label className="field">Título<input className="input" required maxLength={160} value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label className="field">Descrição (opcional)<textarea className="input" maxLength={2000} value={description} onChange={e => setDescription(e.target.value)} /></label>
        <label className="field">Legenda ou transcrição (opcional)<textarea className="input" maxLength={10000} value={transcript} onChange={e => setTranscript(e.target.value)} /></label>
        <label className="field">Arquivo MP4 (até 250 MiB)<input className="input" type="file" accept="video/mp4,.mp4" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
        {previewUrl && <video controls preload="metadata" aria-label="Prévia do vídeo selecionado" src={previewUrl} />}
        <label className="field">ou link público YouTube / Reel<input className="input" type="url" placeholder="https://youtu.be/... ou instagram.com/reel/..." value={url} onChange={e => setUrl(e.target.value)} /></label>
        <label><input type="checkbox" checked={authorized} onChange={e => setAuthorized(e.target.checked)} /> Confirmo que tenho autorização para publicar pessoas identificáveis neste vídeo.</label>
        {mutation.isPending && <progress max={100} value={progress}>{progress}%</progress>}
        <div className="stock-actions"><Button className="primary" type="submit" disabled={mutation.isPending || !file || !title.trim()}>Enviar MP4</Button>
          <Button className="secondary" type="button" disabled={external.isPending || !url || !title.trim()} onClick={() => external.mutate()}>Adicionar link</Button></div>
      </fieldset>
    </form>
    {mutation.isError && <p role="alert">{mutation.error.message}</p>}{external.isError && <p role="alert">{external.error.message}</p>}
    </Modal>}
    {canManage && !adding && Boolean(list.data?.length) && <label><input type="checkbox" checked={authorized} onChange={e => setAuthorized(e.target.checked)} /> Confirmo que tenho autorização para publicar pessoas identificáveis neste vídeo.</label>}
    {notice && <p role="status">{notice}</p>}
    {itemAction.isError && <p role="alert">{itemAction.error.message}</p>}{remove.isError && <p role="alert">{remove.error.message}</p>}
    {list.isPending ? <Loading>Carregando vídeos…</Loading> : list.isError ? <p role="alert">Não foi possível carregar a biblioteca de vídeos.</p> : list.data.length === 0 ? <p>Nenhum vídeo cadastrado.</p> :
      <section className="commercial-cards" aria-label="Biblioteca de vídeos">{list.data.map(item => <article className={business === "martial-arts" ? "stock-card school-panel" : "stock-card"} key={item.id}>
        {item.posterUrl && <img src={`${item.posterUrl}?revision=${item.revision}`} alt={item.posterAlt || "Capa do vídeo"} loading="lazy" />}
        {item.playbackUrl && <video controls preload="none" poster={item.posterUrl || undefined} src={item.playbackUrl} />}
        {item.embedUrl && <a href={item.externalUrl || undefined} target="_blank" rel="noopener noreferrer">Abrir vídeo externo</a>}
        <h2>{item.title}</h2><p>{item.description || "Sem descrição."}</p>
        {business === "martial-arts" ? <p>Status: <span className="school-status" data-tone={item.state === "failed" ? "danger" : item.state === "queued" || item.state === "processing" ? "warning" : item.published ? "positive" : "neutral"}>{item.state === "queued" || item.state === "processing" ? "Processando" : item.state === "failed" ? "Falha" : item.published ? "Publicado" : "Rascunho"}</span></p>
          : <p>Status: {item.state === "queued" || item.state === "processing" ? "Processando" : item.state === "failed" ? "Falha" : item.published ? "Publicado" : "Rascunho"}</p>}
        <p>Galeria: {item.galleryVisible ? "habilitada" : "oculta"} · Página inicial: {item.homepageVisible || item.featured ? "habilitada" : "oculta"} · Categoria: {categoryOptions.find(option => option.id === item.category)?.label ?? item.category}</p>
        {item.state === "failed" ? <small>O processamento falhou. Confira a mensagem e tente novamente antes de exibir este vídeo.</small>
          : item.state !== "ready" ? <small>Este vídeo só poderá aparecer depois que o processamento terminar com sucesso.</small>
          : !item.published ? <small>Este vídeo ainda é rascunho; publique com autorização confirmada para liberar sua exibição pública.</small>
          : !item.publicationAuthorized ? <small>A autorização de publicação ainda não está confirmada.</small>
          : !item.galleryVisible && !item.homepageVisible && !item.featured ? <small>Habilite a galeria ou a página inicial para exibir este vídeo no site.</small> : null}
        <small>{item.sourceType === "upload" ? `${formatSize(item.outputBytes ?? item.sourceBytes)} · ${item.durationSeconds ?? "Aguardando"} s · ${item.width && item.height ? `${item.width}×${item.height}` : "resolução pendente"}` : item.sourceType}</small>
        {item.failureMessage && <p role="alert">{item.failureMessage}</p>}
        {canManage && <div className="stock-actions">
          {item.state === "failed" && <Button className="secondary" onClick={() => itemAction.mutate({ item, action: "retry", body: { revision: item.revision } })}>Tentar novamente</Button>}
          {item.state === "ready" && <Button className="secondary" disabled={!item.published && !authorized} onClick={() => itemAction.mutate({ item, action: "publication", body: { revision: item.revision, published: !item.published, authorized } })}>{item.published ? "Retirar do site" : "Publicar"}</Button>}
          <Button className="secondary" onClick={() => { if (window.confirm(`Remover “${item.title}” da biblioteca?`)) remove.mutate(item); }}>Remover</Button>
        </div>}
        {canManage && <Button onClick={() => {
          setNotice(""); update.reset(); replace.reset(); customPoster.reset();
          setReplaceFile(null); setPosterFile(null); setPosterAlt(item.posterAlt ?? ""); beginEdit(item);
        }}>Editar vídeo, substituir arquivo ou capa</Button>}
        {canManage && editing === item.id && <Modal drawer title="Editar vídeo" busy={update.isPending || replace.isPending || customPoster.isPending} close={() => setEditing(null)}>
          <div className="stock-form">
          {notice && <p role="status">{notice}</p>}
          {(update.error || replace.error || customPoster.error) && <p role="alert">{(update.error ?? replace.error ?? customPoster.error)?.message}</p>}
          <form className="stock-form" onSubmit={event => { event.preventDefault(); const active = editing === item.id;
            update.mutate({ item, body: { title: (active ? editTitle : item.title).trim(), description: (active ? editDescription : item.description ?? "") || null,
              transcript: (active ? editTranscript : item.transcript ?? "") || null, category: active ? editCategory : item.category,
              galleryVisible: active ? editGalleryVisible : item.galleryVisible, homepageVisible: active ? editHomepageVisible : item.homepageVisible,
              featured: active ? editFeatured : item.featured, displayOrder: Number(active ? editDisplayOrder : item.displayOrder) } }); }}>
            <label className="field">Título<input className="input" required maxLength={160} value={editing===item.id?editTitle:item.title} onFocus={()=>{if(editing!==item.id)beginEdit(item);}} onChange={e=>setEditTitle(e.target.value)}/></label>
            <label className="field">Descrição<textarea className="input" maxLength={2000} value={editing===item.id?editDescription:item.description??""} onFocus={()=>{if(editing!==item.id)beginEdit(item);}} onChange={e=>setEditDescription(e.target.value)}/></label>
            <label className="field">Legenda ou transcrição<textarea className="input" maxLength={10000} value={editing===item.id?editTranscript:item.transcript??""} onFocus={()=>{if(editing!==item.id)beginEdit(item);}} onChange={e=>setEditTranscript(e.target.value)}/></label>
            <label className="field">Categoria<select className="input" value={editing===item.id?editCategory:item.category} onFocus={()=>{if(editing!==item.id)beginEdit(item);}} onChange={e=>setEditCategory(e.target.value as Item["category"])}>{categoryOptions.map(option=><option key={option.id} value={option.id}>{option.label}</option>)}</select></label>
            <label className="field">Ordem na galeria<input className="input" type="number" min="0" max="10000" value={editing===item.id?editDisplayOrder:item.displayOrder} onFocus={()=>{if(editing!==item.id)beginEdit(item);}} onChange={e=>setEditDisplayOrder(e.target.value)}/></label>
            <label className="stock-checks"><input type="checkbox" checked={editing===item.id?editGalleryVisible:item.galleryVisible} onFocus={()=>{if(editing!==item.id)beginEdit(item);}} onChange={e=>setEditGalleryVisible(e.target.checked)}/> Exibir na galeria pública</label>
            <label className="stock-checks"><input type="checkbox" checked={editing===item.id?editHomepageVisible:item.homepageVisible} onFocus={()=>{if(editing!==item.id)beginEdit(item);}} onChange={e=>setEditHomepageVisible(e.target.checked)}/> Permitir na página inicial</label>
            <label className="stock-checks"><input type="checkbox" checked={editing===item.id?editFeatured:item.featured} onFocus={()=>{if(editing!==item.id)beginEdit(item);}} onChange={e=>setEditFeatured(e.target.checked)}/> Marcar como destaque</label>
            <small>Vídeos independentes podem aparecer na galeria sem vínculo. Os vínculos com veículo, depoimento, chegada e promoção continuam sendo configurados em suas respectivas áreas. A exibição sempre exige processamento concluído, publicação e autorização.</small>
            <Button className="secondary" type="submit" disabled={update.isPending}>Salvar dados e exibição</Button>
          </form>
          {item.sourceType==="upload" && <><label className="field">Substituir MP4<input className="input" type="file" accept="video/mp4,.mp4" onChange={e=>setReplaceFile(e.target.files?.[0]??null)}/></label>
            <label><input type="checkbox" checked={authorized} onChange={e=>setAuthorized(e.target.checked)}/> Confirmo autorização para publicar pessoas identificáveis no arquivo substituto.</label>
            {replace.isPending&&<progress max={100} value={progress}>{progress}%</progress>}<Button className="secondary" disabled={!replaceFile||replace.isPending} onClick={()=>replace.mutate(item)}>Substituir arquivo</Button>
            <label className="field">Capa personalizada (JPEG, PNG ou WebP)<input className="input" type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setPosterFile(e.target.files?.[0]??null)}/></label>
            <label className="field">Texto alternativo da capa<input className="input" maxLength={250} value={posterAlt} onChange={e=>setPosterAlt(e.target.value)}/></label>
            <Button className="secondary" disabled={!posterFile||!posterAlt.trim()||customPoster.isPending} onClick={()=>customPoster.mutate(item)}>Salvar capa</Button></>}
          </div>
        </Modal>}
      </article>)}</section>}
  </main>;
}

const testimonialSchema = z.object({ id: z.string().uuid(), videoId: z.string().uuid(), title: z.string(), displayName: z.string().nullable(),
  description: z.string().nullable(), displayOrder: z.number(), featured: z.boolean(), published: z.boolean(), publicationAuthorized: z.boolean().optional(), revision: z.number(),
  sourceType: z.enum(["upload", "youtube", "instagram"]), externalUrl: z.string().nullable(), posterUrl: z.string().nullable(), playbackUrl: z.string().nullable() });
type Testimonial = z.infer<typeof testimonialSchema>;

export function TestimonialManager({ organization, user, canManage }: Omit<Props, "business">) {
  const root = `/admin/automotive/${encodeURIComponent(organization.id)}`;
  const cache = useQueryClient(), key = ["automotive-testimonials", organization.id], videoKey = ["video-library", "automotive", organization.id];
  const [creating, setCreating] = useState(false);
  const [videoId, setVideoId] = useState(""), [title, setTitle] = useState(""), [displayName, setDisplayName] = useState(""),
    [description, setDescription] = useState(""), [authorized, setAuthorized] = useState(false), [notice, setNotice] = useState("");
  const videos = useQuery({ queryKey: videoKey, queryFn: async ({ signal }) => z.array(itemSchema).parse((await (await adminRequest(`${root}/videos`, { signal })).json()).items) });
  const query = useQuery({ queryKey: key, queryFn: async ({ signal }) => testimonialSchema.array().parse((await (await adminRequest(`${root}/testimonials`, { signal })).json()).items) });
  async function send(path: string, method: string, body?: unknown) {
    const headers = new Headers({ "X-CSRF-Token": user.csrf });
    if (body !== undefined) headers.set("Content-Type", "application/json");
    const response = await adminRequest(root + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.erro || "Não foi possível salvar o depoimento."); return data;
  }
  const refresh = async () => { await cache.invalidateQueries({ queryKey: key }); await cache.invalidateQueries({ queryKey: videoKey }); };
  const create = useMutation({ mutationFn: () => send("/testimonials", "POST", { videoId, title, displayName: displayName || null, description: description || null }),
    onSuccess: async () => { setCreating(false); setTitle(""); setDisplayName(""); setDescription(""); setVideoId(""); setNotice("Depoimento criado como rascunho."); await refresh(); } });
  const change = useMutation({ mutationFn: ({ item, body }: { item: Testimonial; body: object }) => send(`/testimonials/${item.id}`, "PATCH", { revision: item.revision, ...body }),
    onSuccess: refresh });
  const remove = useMutation({ mutationFn: (item: Testimonial) => send(`/testimonials/${item.id}?revision=${item.revision}`, "DELETE"), onSuccess: refresh });
  const reorder = useMutation({ mutationFn: (ids: string[]) => send("/testimonials/order", "PUT", { ids }), onSuccess: refresh });
  return <main className="stock-page automotive-media">
    <header className="stock-header"><div><h1>Depoimentos</h1><p>Use somente relatos reais. A autorização é exigida antes de publicar pessoas identificáveis.</p></div></header>
    {canManage && <div><Button className="primary" onClick={() => { create.reset(); setCreating(true); }}>Novo depoimento</Button></div>}
    {canManage && creating && <Modal drawer title="Novo depoimento" busy={create.isPending} close={() => {
      setCreating(false); setTitle(""); setDisplayName(""); setDescription(""); setVideoId("");
    }}>
    <form className="stock-form" onSubmit={event => { event.preventDefault(); create.mutate(); }}><fieldset><legend>Dados do depoimento</legend>
      <label className="field">Vídeo<select className="input" required value={videoId} onChange={event => setVideoId(event.target.value)}><option value="">Selecione um vídeo pronto</option>
        {(videos.data ?? []).filter(video => video.state === "ready").map(video => <option key={video.id} value={video.id}>{video.title} {video.published ? "(publicado)" : "(rascunho)"}</option>)}</select></label>
      <label className="field">Título<input className="input" maxLength={160} required value={title} onChange={event => setTitle(event.target.value)} /></label>
      <label className="field">Nome público (opcional)<input className="input" maxLength={120} value={displayName} onChange={event => setDisplayName(event.target.value)} /></label>
      <label className="field">Descrição<textarea className="input" maxLength={2000} value={description} onChange={event => setDescription(event.target.value)} /></label>
      <Button className="primary" type="submit" disabled={create.isPending || !videoId || !title.trim()}>Criar rascunho</Button>
    </fieldset></form>
    {create.isError && <p role="alert">{create.error.message}</p>}
    </Modal>}
    {notice && <p role="status">{notice}</p>}{change.isError && <p role="alert">{change.error.message}</p>}
    {query.isPending ? <Loading>Carregando depoimentos…</Loading> : query.isError ? <p role="alert">Não foi possível carregar os depoimentos.</p> : query.data.length === 0 ? <p>Nenhum depoimento cadastrado.</p> :
      <section className="commercial-cards">{query.data.map((item, index) => <article className="stock-card" key={item.id}>
        {item.posterUrl && <img src={item.posterUrl} alt="Capa do vídeo associado" loading="lazy" />}{item.playbackUrl && <video controls preload="none" poster={item.posterUrl || undefined} src={item.playbackUrl} />}
        <h2>{item.title}</h2><p>{item.displayName || "Nome não informado"} · ordem {item.displayOrder + 1} · {item.featured ? "Destaque" : "Padrão"}</p>
        <p>{item.published ? "Publicado" : "Rascunho"}</p>
        {canManage && <div className="stock-actions">
          <Button className="secondary" disabled={index === 0 || reorder.isPending} onClick={() => { const ids = query.data.map(x => x.id); [ids[index - 1], ids[index]] = [ids[index], ids[index - 1]]; reorder.mutate(ids); }}>↑</Button>
          <Button className="secondary" disabled={index === query.data.length - 1 || reorder.isPending} onClick={() => { const ids = query.data.map(x => x.id); [ids[index + 1], ids[index]] = [ids[index], ids[index + 1]]; reorder.mutate(ids); }}>↓</Button>
          <Button className="secondary" disabled={change.isPending || (!item.published && !authorized)} onClick={() => change.mutate({ item, body: { published: !item.published, authorized } })}>{item.published ? "Retirar do site" : "Publicar"}</Button>
          <Button className="secondary" onClick={() => change.mutate({ item, body: { featured: !item.featured } })}>{item.featured ? "Tirar destaque" : "Destacar"}</Button>
          <Button className="secondary" onClick={() => { if (window.confirm(`Excluir o depoimento “${item.title}”?`)) remove.mutate(item); }}>Excluir</Button>
        </div>}
      </article>)}</section>}
    {canManage && <label className="stock-checks"><input type="checkbox" checked={authorized} onChange={event => setAuthorized(event.target.checked)} /> Confirmo autorização explícita de publicação das pessoas identificáveis</label>}
  </main>;
}

const martialPromotionSchema = z.object({ enabled: z.boolean(), eyebrow: z.string(), heading: z.string(), description: z.string().nullable(),
  destinationUrl: z.string().url(), ctaLabel: z.string(), videoId: z.string().uuid().nullable(), revision: z.number(),
  videoTitle: z.string().nullable().optional(), videoState: z.string().nullable().optional(), videoPublished: z.boolean().nullable().optional(), posterUrl: z.string().nullable().optional(), playbackUrl: z.string().nullable().optional() });
const automotivePromotionSchema = martialPromotionSchema.extend({
  videoTitle: z.string().optional(), videoState: z.string().optional(), videoPublished: z.boolean().optional(),
});
type Promotion = z.infer<typeof martialPromotionSchema>;
export function CrossPromotionSettings({ business, organization, user, canManage }: Props) {
  const root = `/admin/${business}/${encodeURIComponent(organization.id)}/cross-promotion`, videosRoot = `/admin/${business}/${encodeURIComponent(organization.id)}/videos`;
  const cache = useQueryClient(), key = ["cross-promotion", business, organization.id], videoKey = ["video-library", business, organization.id];
  const query = useQuery({ queryKey: key, queryFn: async ({ signal }) => {
    const response = await adminRequest(root, { signal }); if (!response.ok) throw new Error("Não foi possível carregar a promoção.");
    const data: unknown = await response.json(); return data === null ? null : business === "martial-arts" ? martialPromotionSchema.parse(data) : automotivePromotionSchema.parse(data);
  } });
  const videos = useQuery({ queryKey: videoKey, queryFn: async ({ signal }) => itemSchema.array().parse((await (await adminRequest(videosRoot, { signal })).json()).items) });
  const [form, setForm] = useState<Promotion>({ enabled: false, eyebrow: "CONHEÇA TAMBÉM", heading: "", description: null, destinationUrl: "", ctaLabel: "Conheça", videoId: null, revision: 0 });
  const [notice, setNotice] = useState("");
  useEffect(() => { if (query.isSuccess && query.data) setForm(query.data); }, [query.data, query.isSuccess]);
  async function save() {
    const response = await adminRequest(root, { method: "PUT", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
      body: JSON.stringify({ revision: form.revision, enabled: form.enabled, eyebrow: form.eyebrow, heading: form.heading,
        description: form.description || null, destinationUrl: form.destinationUrl, ctaLabel: form.ctaLabel, videoId: form.videoId }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.erro || "Não foi possível salvar.");
    return business === "martial-arts" ? martialPromotionSchema.parse(data) : automotivePromotionSchema.parse(data);
  }
  const mutation = useMutation({ mutationFn: save, onSuccess: async data => { setForm(data); setNotice("Configuração salva."); await cache.invalidateQueries({ queryKey: key }); } });
  const change = <K extends keyof Promotion>(field: K, value: Promotion[K]) => setForm(current => ({ ...current, [field]: value }));
  return <main className={business === "automotive" ? "stock-page automotive-media" : "school-page stock-page school-cross-promotion"}>
    {business === "automotive" ? <header className="stock-header"><div><h1>Promoção institucional</h1><p>A seção fica desativada até você configurar e habilitar conteúdo autorizado.</p></div></header>
      : <PageHeading title="Promoção institucional" description="Configure a seção de conteúdo autorizado com a organização parceira." />}
    {query.isPending ? <Loading>Carregando configuração…</Loading> : query.isError ? <p role="alert">{query.error.message}</p> : <form className={`stock-form${business === "martial-arts" ? " school-panel" : ""}`} onSubmit={event => { event.preventDefault(); mutation.mutate(); }}>
      <label className="stock-checks"><input type="checkbox" checked={form.enabled} onChange={event => change("enabled", event.target.checked)} disabled={!canManage} /> Exibir esta seção no site</label>
      <label className="field">Texto de abertura<input className="input" maxLength={80} required value={form.eyebrow} onChange={e => change("eyebrow", e.target.value)} disabled={!canManage} /></label>
      <label className="field">Título<input className="input" maxLength={160} required value={form.heading} onChange={e => change("heading", e.target.value)} disabled={!canManage} /></label>
      <label className="field">Descrição<textarea className="input" maxLength={1000} value={form.description ?? ""} onChange={e => change("description", e.target.value || null)} disabled={!canManage} /></label>
      <label className="field">Destino do botão<input className="input" type="url" maxLength={500} placeholder="https://..." required value={form.destinationUrl} onChange={e => change("destinationUrl", e.target.value)} disabled={!canManage} /></label>
      <label className="field">Texto do botão<input className="input" maxLength={80} required value={form.ctaLabel} onChange={e => change("ctaLabel", e.target.value)} disabled={!canManage} /></label>
      <label className="field">Vídeo institucional<select className="input" value={form.videoId ?? ""} onChange={e => change("videoId", e.target.value || null)} disabled={!canManage}>
        <option value="">Selecione vídeo publicado</option>{(videos.data ?? []).filter(v => v.state === "ready" && v.published).map(v => <option key={v.id} value={v.id}>{v.title}</option>)}</select></label>
      <small>A promoção só será mostrada quando houver vídeo pronto, publicado e autorizado. Vídeos entre empresas precisam ser enviados com autorização pela organização proprietária.</small>
      {notice && <p role="status">{notice}</p>}{mutation.isError && <p role="alert">{mutation.error.message}</p>}
      {canManage && <Button className="primary" type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Salvando…" : "Salvar promoção"}</Button>}
    </form>}
  </main>;
}
