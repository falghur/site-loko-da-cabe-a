import {useTrainingFilter} from "./context";
import {useLocation} from "react-router-dom";
import { Modal } from "../../components/modal";
import { useStudentSearch } from "./student-search";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Feedback, Input, Loading, PageHeading, Select, Textarea } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { SchoolBack, SchoolStatus, SchoolTable, SchoolTabPanel, SchoolTabs } from "./school-ui";

type Target = { disciplineId: string; graduationId: string; classId: string | null };
type MaterialTarget = Target & { disciplineName: string; graduationName: string; className: string | null };
type Asset = { id: string; assetType: "image" | "pdf" | "video"; displayName: string; mimeType: string; byteSize: number; revision: number; state?: string; videoState?: string; scanErrorMessage?: string | null };
type Material = { instructorId:string|null; instructorName:string|null; createdAt:string; id: string; title: string; description: string; contentMarkdown: string; categoryId: string; categoryName: string; audience: "all" | "adult" | "child"; state: "draft" | "published" | "archived"; displayOrder: number; revision: number; targets: MaterialTarget[]; assets: Asset[] };
type Preview = { material: Material; students: Array<{ id: string; name: string }>; studentCount: number };
type Category = { id: string; name: string; active: boolean };
type Options = {
  instructors:Array<{id:string;name:string}>;
  categories: Category[];
  disciplines: Array<{ id: string; name: string }>;
  graduations: Array<{ id: string; disciplineId: string; name: string }>;
  classes: Array<{ id: string; disciplineId: string; name: string }>;
  settings: { studentAccessEnabled: boolean; tuitionEnforcementEnabled: boolean; gracePeriodDays: number; policyConfigured: boolean; effectiveStudentAccess: boolean; revision: number };
};
type TuitionPreview = { modalities: Array<{ disciplineName: string; allowed: boolean; reason: string; dueDate?: string }> };

const path = (org: string) => `/admin/martial-arts/${encodeURIComponent(org)}/training-library`;
const stateLabels: Record<Material["state"], string> = { draft: "Rascunho", published: "Publicado", archived: "Arquivado" };
const stateTone = (state: Material["state"]) => state === "published" ? "positive" : state === "draft" ? "warning" : "neutral";
const audienceLabels = { all: "Todas as idades", adult: "Adultos", child: "Crianças" };
const assetTypeLabels = { image: "Imagem", pdf: "PDF", video: "Vídeo" };
const assetStateLabels: Record<string, string> = {
  queued: "Na fila", processing: "Processando", ready: "Disponível", failed: "Falhou",
  pending_scan: "Aguardando verificação", scanning: "Verificando", approved: "Aprovado para acesso",
  rejected: "Bloqueado", scan_failure: "Falha na verificação",
};

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await adminRequest(url, init);
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = data && typeof data === "object" && "erro" in data ? String(data.erro) : "A solicitação não foi concluída.";
    throw new Error(message);
  }
  return data as T;
}

export function TrainingLibraryPage({ org, user }: { org: Organization; user: Identity }) {
  const root = path(org.id);
  const client = useQueryClient();
  const key = ["school", user.id, org.id, "training-library"];
  const [activeTab, setActiveTab] = useState("materials");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Material | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [content, setContent] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [audience, setAudience] = useState<Material["audience"]>("all");
  const [targets, setTargets] = useState<Target[]>([]);
  const [discipline, setDiscipline] = useState("");
  const [graduation, setGraduation] = useState("");
  const [instructorId,setInstructorId]=useState("");
  const [notify,setNotify]=useState<string[]>([]);
  const [order,setOrder]=useState(0);
  const [classId, setClassId] = useState("");
  const filter=useTrainingFilter();
  const [stateFilter, setStateFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [search, setSearch] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [tuitionEnabled, setTuitionEnabled] = useState(true);
  const [graceDays, setGraceDays] = useState(0);
  const [libraryEnabled, setLibraryEnabled] = useState(false);
  const studentSearch = useStudentSearch();
  const [studentId, setStudentId] = useState("");
  const [tuitionPreview, setTuitionPreview] = useState<TuitionPreview | null>(null);
  const [exemptions, setExemptions] = useState<Array<{ id: string; disciplineName: string | null; startsOn: string; endsOn: string; reason: string; revokedAt: string | null }>>([]);
  const [exemptionReason, setExemptionReason] = useState("");
  const [exemptionEnd, setExemptionEnd] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploadingMaterialId, setUploadingMaterialId] = useState("");

  const list = useQuery({
    queryKey: [...key, stateFilter, categoryFilter],
    queryFn: () => request<{ items: Material[]; settings: { studentAccessEnabled: boolean; effectiveStudentAccess: boolean; revision: number } }>(
      `${root}?${new URLSearchParams({ ...(stateFilter ? { state: stateFilter } : {}), ...(categoryFilter ? { categoryId: categoryFilter } : {}) })}`,
    ),
  });
  const options = useQuery({ queryKey: [...key, "options"], queryFn: () => request<Options>(`${root}/options`) });
  const tuitionStudents = useQuery({
    queryKey: [...key, "tuition-students"],
    enabled: org.permissions.includes("martial_arts.charges.read"),
    queryFn: () => request<Array<{ id: string; name: string }>>(`${root}/students`),
  });
  const categories = options.data?.categories ?? [];
  const disciplines = options.data?.disciplines ?? [];
  const graduations = (options.data?.graduations ?? []).filter(item => item.disciplineId === discipline);
  const classes = (options.data?.classes ?? []).filter(item => item.disciplineId === discipline);
  const settings = options.data?.settings;
  const route=useLocation();
  useEffect(()=>{
    const match=list.data?.items.find(item=>item.id===route.state?.material);
    if(match){setActiveTab("materials");setSearch(match.title)}
  },[route.key,route.state,list.data]);
  const materials = (list.data?.items ?? []).filter(item => {
    if(filter.active&&!item.targets.some(t=>filter.match(t.disciplineId,t.graduationId)))return false;
    const query = search.trim().toLocaleLowerCase("pt-BR");
    return !query || [item.title, item.description, item.categoryName, ...item.targets.map(target => `${target.disciplineName} ${target.graduationName} ${target.className ?? ""}`)]
      .some(value => value.toLocaleLowerCase("pt-BR").includes(query));
  });

  useEffect(() => {
    if (settings) {
      setTuitionEnabled(settings.tuitionEnforcementEnabled);
      setGraceDays(settings.gracePeriodDays);
      setLibraryEnabled(settings.studentAccessEnabled);
    }
  }, [settings?.revision]);

  function csrfHeaders() { return { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }; }
  function resetEditor() {
    setInstructorId(""); setOrder(list.data?.items.length??0); setEditing(null); setTitle(""); setDescription(""); setContent("");
    setCategoryId(categories.find(item => item.active)?.id ?? ""); setAudience("all"); setTargets([]);
    setDiscipline(""); setGraduation(""); setClassId(""); setEditorOpen(false);
  }
  function edit(item: Material) {
    setInstructorId(item.instructorId??""); setOrder(item.displayOrder); setEditing(item); setTitle(item.title); setDescription(item.description); setContent(item.contentMarkdown);
    setCategoryId(item.categoryId); setAudience(item.audience);
    setTargets(item.targets.map(({ disciplineId, graduationId, classId: targetClassId }) => ({ disciplineId, graduationId, classId: targetClassId })));
    setNotice(""); setEditorOpen(true); setActiveTab("materials");
  }
  async function saveMaterial(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      const body = { title, description, contentMarkdown: content, categoryId, audience,
        displayOrder:order, instructorId:instructorId||null, targets, revision: editing?.revision ?? 0 };
      await request(`${root}/materials${editing ? `/${editing.id}` : ""}`, {
        method: editing ? "PUT" : "POST", headers: csrfHeaders(), body: JSON.stringify(body),
      });
      setNotice("Rascunho salvo."); resetEditor(); await client.invalidateQueries({ queryKey: key });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao salvar o material."); }
    finally { setBusy(false); }
  }
  async function savePolicy(enable = libraryEnabled) {
    if (!settings) return;
    setBusy(true); setNotice("");
    try {
      await request(`${root}/settings`, { method: "PUT", headers: csrfHeaders(), body: JSON.stringify({
        studentAccessEnabled: enable, tuitionEnforcementEnabled: tuitionEnabled, gracePeriodDays: graceDays, revision: settings.revision,
      }) });
      setNotice("Política salva.");
      await client.invalidateQueries({ queryKey: key }); await client.invalidateQueries({ queryKey: [...key, "options"] });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Configuração não alterada."); }
    finally { setBusy(false); }
  }
  async function loadTuitionStudent(id: string) {
    setStudentId(id); setTuitionPreview(null); setExemptions([]); setNotice("");
    if (!id) return;
    try {
      const [previewResult, history] = await Promise.all([
        request<TuitionPreview>(`${root}/students/${id}/tuition-preview`),
        request<typeof exemptions>(`${root}/students/${id}/exemptions`),
      ]);
      setTuitionPreview(previewResult); setExemptions(history);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível consultar a elegibilidade."); }
  }
  async function grantExemption() {
    if (!studentId) return;
    setBusy(true); setNotice("");
    try {
      const today = new Date().toLocaleDateString("en-CA");
      await request(`${root}/students/${studentId}/exemptions`, { method: "POST", headers: csrfHeaders(), body: JSON.stringify({
        disciplineId: null, startsOn: today, endsOn: exemptionEnd, reason: exemptionReason,
      }) });
      setExemptionReason(""); setNotice("Isenção registrada."); await loadTuitionStudent(studentId);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Isenção não registrada."); }
    finally { setBusy(false); }
  }
  async function revokeExemption(id: string) {
    setBusy(true); setNotice("");
    try {
      await request(`${root}/exemptions/${id}/revoke`, { method: "POST", headers: csrfHeaders(), body: JSON.stringify({ reason: "Revogada pelo painel administrativo" }) });
      setNotice("Isenção revogada."); await loadTuitionStudent(studentId);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Isenção não revogada."); }
    finally { setBusy(false); }
  }
  async function action(item: Material, actionName: "publish" | "unpublish" | "archive") {
    setBusy(true); setNotice("");
    try {
      await request(`${root}/materials/${item.id}/${actionName}`, { method: "POST", headers: csrfHeaders(), body: JSON.stringify({ revision: item.revision,notify:actionName==="publish"&&notify.includes(item.id) }) });
      setNotify(ids=>ids.filter(id=>id!==item.id));
      await client.invalidateQueries({ queryKey: key });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha na operação."); }
    finally { setBusy(false); }
  }
  async function upload(item: Material, type: "image" | "pdf" | "video", file: File) {
    const form = new FormData(); form.append("file", file); setUploadingMaterialId(item.id); setNotice(`Enviando ${file.name}…`);
    try {
      await request(`${root}/materials/${item.id}/assets/${type}?name=${encodeURIComponent(file.name)}`, {
        method: "POST", headers: { "X-CSRF-Token": user.csrf }, body: form,
      });
      setNotice(type === "pdf" ? "PDF recebido em quarentena. Ele ficará indisponível até ser aprovado." : "Arquivo recebido. O estado de processamento aparece junto ao material.");
      await client.invalidateQueries({ queryKey: key });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha no envio do arquivo."); }
    finally { setUploadingMaterialId(""); }
  }
  async function retryPdfScan(item: Material, asset: Asset) {
    setBusy(true); setNotice("");
    try {
      await request(`${root}/materials/${item.id}/assets/${asset.id}/retry-scan`, { method: "POST", headers: csrfHeaders() });
      setNotice("PDF reenviado para verificação."); await client.invalidateQueries({ queryKey: key });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível reenviar o PDF para verificação."); }
    finally { setBusy(false); }
  }
  async function removeAsset(item: Material, asset: Asset) {
    setBusy(true); setNotice("");
    try {
      await request(`${root}/materials/${item.id}/assets/${asset.id}/remove`, {
        method: "POST", headers: csrfHeaders(), body: JSON.stringify({ revision: asset.revision }),
      });
      setNotice("Arquivo removido do rascunho."); await client.invalidateQueries({ queryKey: key });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível remover o arquivo."); }
    finally { setBusy(false); }
  }
  async function createCategory(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setNotice("");
    try {
      await request(`${root}/categories`, { method: "POST", headers: csrfHeaders(), body: JSON.stringify({ name: categoryName }) });
      setCategoryName(""); setNotice("Categoria criada."); await client.invalidateQueries({ queryKey: [...key, "options"] });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Falha ao criar categoria."); }
    finally { setBusy(false); }
  }
  async function showPreview(item: Material) {
    setPreview(null); setNotice("");
    try {
      const [material, eligibility] = await Promise.all([
        request<Material>(`${root}/materials/${item.id}/preview`),
        request<{ students: Preview["students"]; studentCount: number }>(`${root}/materials/${item.id}/preview-students`),
      ]);
      setPreview({ material, ...eligibility });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Prévia indisponível."); }
  }
  async function move(item: Material, direction: -1 | 1) {
    const rows = list.data?.items ?? [], index = rows.findIndex(row => row.id === item.id), next = index + direction;
    if (next < 0 || next >= rows.length) return;
    const ids = rows.map(row => row.id); [ids[index], ids[next]] = [ids[next], ids[index]]; setNotice("");
    try {
      await request(`${root}/reorder`, { method: "POST", headers: csrfHeaders(), body: JSON.stringify({ ids }) });
      await client.invalidateQueries({ queryKey: key });
    } catch (error) { setNotice(error instanceof Error ? error.message : "Ordem não alterada."); }
  }

  if (list.isPending || options.isPending) return <Loading>Carregando biblioteca privada…</Loading>;
  if (list.isError || options.isError) return <Feedback title="Biblioteca indisponível" error>Não foi possível carregar os materiais e as opções de acesso.</Feedback>;

  const tabs = [
    { id: "materials", label: "Materiais", count: list.data.items.length },
    ...(org.permissions.includes("martial_arts.content.manage")?[{ id: "access", label: "Acesso e mensalidades" }]:[]),
    { id: "categories", label: "Categorias", count: categories.length },
  ];
  const openNewMaterial = () => { resetEditor(); setNotice(""); setEditorOpen(true); setActiveTab("materials"); };
  const assetState = (asset: Asset) => assetStateLabels[asset.assetType === "pdf" ? asset.state ?? "pending_scan" : asset.videoState ?? asset.state ?? "ready"] ?? (asset.state ?? "Disponível");

  return <main className="school-page">
    <SchoolBack to="/martial-arts">Voltar à escola</SchoolBack>
    <PageHeading title="Conteúdos de treinamento" description="Salve um rascunho para anexar a capa, os vídeos e os materiais complementares."
      actions={<Button className="primary" onClick={openNewMaterial}>Novo material</Button>} />
    {options.data&&filter.controls(options.data.disciplines,options.data.graduations)}
    <SchoolTabs label="Gestão da biblioteca" items={tabs} active={activeTab} onChange={setActiveTab} idPrefix="training-library" />
    {notice && <p role="status" aria-live="polite">{notice}</p>}

    <SchoolTabPanel id="training-library-panel-materials" tabId="training-library-tab-materials" active={activeTab === "materials"}>
      {editorOpen && <Modal drawer title={editing ? "Editar rascunho" : "Novo material"} busy={busy} close={resetEditor}>
        <p>Os arquivos permanecem privados e só são entregues após validar o acesso do aluno.</p>
        {notice && <p role="alert">{notice}</p>}
        <form onSubmit={event => void saveMaterial(event)}>
          <fieldset className="school-form-section"><legend>Identificação e conteúdo</legend>
            <div className="school-form-grid">
              <label>Título<Input required maxLength={160} value={title} onChange={event => setTitle(event.target.value)} /></label>
              <label>Professor responsável<Select value={instructorId} onChange={event=>setInstructorId(event.target.value)}>
                <option value="">Autor vinculado ao cadastro</option>
                {options.data.instructors.map(i=><option key={i.id} value={i.id}>{i.name}</option>)}
              </Select></label>
              <label>Ordem de apresentação<Input type="number" required min={0} max={10000} value={order} onChange={e=>setOrder(Number(e.target.value))}/></label>
              <label>Categoria<Select required value={categoryId} onChange={event => setCategoryId(event.target.value)}><option value="">Selecione</option>{categories.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
              <label>Público por idade<Select value={audience} onChange={event => setAudience(event.target.value as Material["audience"])}><option value="all">Todas as idades</option><option value="adult">Adultos</option><option value="child">Crianças</option></Select></label>
              <label className="school-form-wide">Descrição<Input maxLength={1000} value={description} onChange={event => setDescription(event.target.value)} /></label>
              <label className="school-form-wide">Orientações complementares<Textarea value={content} maxLength={20000} rows={7} onChange={event => setContent(event.target.value)} placeholder="Markdown seguro. Para capítulos, escreva MM:SS Título para todos os vídeos ou [V2] MM:SS Título apenas para o segundo vídeo, na ordem de exibição." /></label>
            </div>
          </fieldset>
          <fieldset className="school-form-section"><legend>Público autorizado</legend>
            <p className="school-inline-note">Defina combinações oficiais de modalidade e graduação. Uma turma específica pode restringir ainda mais o acesso.</p>
            <div className="school-form-grid">
              <label>Modalidade<Select value={discipline} onChange={event => { setDiscipline(event.target.value); setGraduation(""); setClassId(""); }}><option value="">Selecione</option>{disciplines.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
              <label>Graduação<Select value={graduation} onChange={event => setGraduation(event.target.value)}><option value="">Selecione</option>{graduations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
              <label>Turma<Select value={classId} onChange={event => setClassId(event.target.value)}><option value="">{org.permissions.includes("martial_arts.content.manage")?"Todas as turmas da modalidade":"Selecione a turma"}</option>{classes.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
              <div className="school-action-row"><Button type="button" disabled={!discipline || !graduation || (!classId&&!org.permissions.includes("martial_arts.content.manage")) || targets.some(target => target.disciplineId === discipline && target.graduationId === graduation && target.classId === (classId || null))}
                onClick={() => setTargets(current => [...current, { disciplineId: discipline, graduationId: graduation, classId: classId || null }])}>Adicionar combinação</Button></div>
            </div>
            {targets.length ? <ul className="school-record-list">{targets.map((target, index) => <li key={`${target.disciplineId}-${target.graduationId}-${target.classId}`}>
              <span><strong>{disciplines.find(item => item.id === target.disciplineId)?.name}</strong> · {options.data.graduations.find(item => item.id === target.graduationId)?.name} · {target.classId ? options.data.classes.find(item => item.id === target.classId)?.name : "todas as turmas"}</span>
              <Button type="button" onClick={() => setTargets(current => current.filter((_, position) => position !== index))}>Remover</Button>
            </li>)}</ul> : <p className="school-empty-state">Adicione ao menos uma combinação de modalidade e graduação.</p>}
          </fieldset>
          <div className="school-action-row">
            <Button className="primary" type="submit" disabled={busy || !title.trim() || !categoryId || !targets.length || editing?.state === "published"}>Salvar rascunho</Button>
            <Button type="button" onClick={resetEditor}>Cancelar</Button>
          </div>
        </form>
      </Modal>}

      {preview && <Modal drawer title={preview.material.title} close={()=>setPreview(null)} busy={busy}>
        <div className="school-section-heading"><div><h2>Prévia administrativa</h2><p>{preview.studentCount} aluno(s) atendem hoje aos critérios de <strong>{preview.material.title}</strong>.</p></div>
          <Button onClick={() => setPreview(null)}>Fechar prévia</Button></div>
        <p><strong>Faixa etária:</strong> {audienceLabels[preview.material.audience]} · <strong>Categoria:</strong> {preview.material.categoryName}</p>
        <ul>{preview.material.targets.map((target, index) => <li key={`${target.disciplineId}-${target.graduationId}-${target.classId}-${index}`}>{target.disciplineName} · {target.graduationName} · {target.className ?? "todas as turmas"}</li>)}</ul>
        <MaterialDiscussion key={preview.material.id} org={org} user={user} id={preview.material.id}/>
        <p>{preview.material.description}</p>
        <p style={{whiteSpace:"pre-wrap"}}>{preview.material.contentMarkdown}</p>
        {preview.material.instructorName && <p>{preview.material.instructorName}</p>}
        {preview.material.assets.map(asset=>{
          const path=root+"/materials/"+preview.material.id+"/assets/"+asset.id;
          return <div key={asset.id}>{asset.assetType==="image"?<img style={{width:"100%",borderRadius:14}} src={path+"/thumbnail"} alt={asset.displayName}/>:
            asset.assetType==="video" && asset.videoState==="ready"?<video style={{width:"100%"}} controls preload="none" src={path+"/content"}/>:
            asset.assetType==="pdf" && asset.state==="approved"?<a href={path+"/content"}>{asset.displayName}</a>:assetState(asset)}</div>;
        })}
        <details><summary>Ver alunos elegíveis ({preview.students.length})</summary>
          {preview.students.length ? <ul>{preview.students.map(student => <li key={student.id}>{student.name}</li>)}</ul> : <p>Nenhum aluno elegível no momento.</p>}
        </details>
      </Modal>}

      <section className="school-panel">
        <div className="school-section-heading"><div><h2>Materiais cadastrados</h2><p>Estado, público autorizado e arquivos privados.</p></div></div>
        <div className="school-filter-bar" aria-label="Filtros de materiais">
          <label>Buscar material<Input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Título, descrição ou público" /></label>
          <label>Estado<Select value={stateFilter} onChange={event => setStateFilter(event.target.value)}><option value="">Todos</option><option value="draft">Rascunhos</option><option value="published">Publicados</option><option value="archived">Arquivados</option></Select></label>
          <label>Categoria<Select value={categoryFilter} onChange={event => setCategoryFilter(event.target.value)}><option value="">Todas</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></label>
        </div>
        {materials.length ? <SchoolTable label="Materiais privados da biblioteca" columns={["Material", "Estado", "Público autorizado", "Arquivos", "Ações"]}>
          {materials.map((item, index) => <tr key={item.id}>
            <td><strong>{item.title}</strong><small>{item.categoryName}{item.description ? ` · ${item.description}` : ""}</small></td>
            <td><SchoolStatus tone={stateTone(item.state)}>{stateLabels[item.state]}</SchoolStatus></td>
            <td><span>{audienceLabels[item.audience]}</span><small>{item.targets.map(target => `${target.disciplineName} · ${target.graduationName}${target.className ? ` · ${target.className}` : " · todas as turmas"}`).join("; ")}</small></td>
            <td>{item.assets.length ? <ul className="school-asset-list">{item.assets.map(asset => <li key={asset.id}>
              <span>{assetTypeLabels[asset.assetType]} · {asset.displayName}
                {asset.assetType === "pdf" && asset.scanErrorMessage && <small role="status">{asset.scanErrorMessage}</small>}</span>
              <SchoolStatus tone={["Falhou", "Bloqueado", "Falha na verificação"].includes(assetState(asset)) ? "danger" : ["Disponível", "Aprovado para acesso"].includes(assetState(asset)) ? "positive" : "warning"}>{assetState(asset)}</SchoolStatus>
              {asset.assetType === "pdf" && asset.state === "scan_failure" && <Button type="button" disabled={busy} onClick={() => void retryPdfScan(item, asset)}>Tentar verificar novamente</Button>}
              {item.state === "draft" && <Button type="button" disabled={busy} onClick={() => void removeAsset(item, asset)}>Remover arquivo</Button>}
            </li>)}</ul> : <span>Texto</span>}
              {item.state === "draft" && <label className="school-upload-control">Adicionar arquivo
                <small>Primeira imagem como capa · Imagens até 12 MB · PDF até 20 MB · MP4 até 250 MB e 5 min</small>
                {uploadingMaterialId===item.id&&<progress aria-label="Envio em andamento"/>}
                <input aria-label={`Adicionar arquivo ao material ${item.title}`} type="file" accept="image/*,.pdf,video/mp4" disabled={uploadingMaterialId === item.id}
                  onChange={event => { const file = event.currentTarget.files?.[0]; if (file) { const type = file.type.startsWith("image/") ? "image" : file.type === "application/pdf" ? "pdf" : "video"; void upload(item, type, file); event.currentTarget.value = ""; } }} />
              </label>}
            </td>
            <td><div className="school-table-actions">
              <Button type="button" onClick={() => void showPreview(item)}>Prévia e elegíveis</Button>
              <Button type="button" aria-label={`Mover ${item.title} para cima`} onClick={() => void move(item, -1)} disabled={index === 0}>↑</Button>
              <Button type="button" aria-label={`Mover ${item.title} para baixo`} onClick={() => void move(item, 1)} disabled={index === materials.length - 1}>↓</Button>
              <Button type="button" onClick={() => edit(item)} disabled={item.state !== "draft"}>Editar</Button>
              {item.state==="draft"&&<label className="school-check-label"><input type="checkbox" role="switch" checked={notify.includes(item.id)}
                onChange={e=>setNotify(ids=>e.target.checked?[...ids,item.id]:ids.filter(id=>id!==item.id))}/>Notificar alunos elegíveis</label>}
              {item.state === "draft" && <Button type="button" className="primary" disabled={busy} onClick={() => void action(item, "publish")}>Publicar</Button>}
              {item.state === "published" && <Button type="button" disabled={busy} onClick={() => void action(item, "unpublish")}>Retirar</Button>}
              {item.state !== "archived" && <Button type="button" disabled={busy} onClick={() => void action(item, "archive")}>Arquivar</Button>}
            </div></td>
          </tr>)}
        </SchoolTable> : <p className="school-empty-state">{search || stateFilter || categoryFilter ? "Nenhum material corresponde a estes filtros." : "Nenhum material cadastrado."}</p>}
      </section>
    </SchoolTabPanel>

    <SchoolTabPanel id="training-library-panel-access" tabId="training-library-tab-access" active={activeTab === "access"}>
      <section className="school-panel">
        <h2>Disponibilidade no portal</h2>
        <p>Salve a regra financeira antes de liberar materiais e rotinas aos alunos.</p>
        <div className="school-form-grid">
          <label className="school-check-label"><input type="checkbox" checked={tuitionEnabled} onChange={event => setTuitionEnabled(event.target.checked)} /> Exigir plano e cobranças confirmados. Débitos vencidos após a carência sempre bloqueiam o acesso, salvo isenção.</label>
          <label>Carência após o vencimento (dias)<Input type="number" min={0} max={365} value={graceDays} onChange={event => setGraceDays(Math.max(0, Math.min(365, Number(event.target.value) || 0)))} /></label>
        </div>
        <div className="school-action-row"><Button disabled={busy} onClick={() => void savePolicy(false)}>Salvar política financeira</Button>
          <label className="school-check-label"><input type="checkbox" checked={libraryEnabled} disabled={!settings?.policyConfigured || busy} onChange={event => { setLibraryEnabled(event.target.checked); void savePolicy(event.target.checked); }} /> Biblioteca e rotinas disponíveis aos alunos</label>
        </div>
        <p role="status">Acesso efetivo: <SchoolStatus tone={settings?.effectiveStudentAccess ? "positive" : "neutral"}>{settings?.effectiveStudentAccess ? "Ativado" : "Desligado"}</SchoolStatus> {settings?.policyConfigured ? "Política financeira configurada." : "Salve a política antes de ativar."}</p>
      </section>

      {org.permissions.includes("martial_arts.charges.read") && <section className="school-panel">
        <h2>Elegibilidade financeira</h2>
        <p>Esta prévia consulta a elegibilidade real do aluno por modalidade; não altera cobranças.</p>
        {studentSearch.field()}<label>Aluno<Select value={studentId} onChange={event => void loadTuitionStudent(event.target.value)}><option value="">Selecione um aluno</option>{(tuitionStudents.data ?? []).filter(item => item.id === studentId || studentSearch.matches(item.name)).map(student => <option key={student.id} value={student.id}>{student.name}</option>)}</Select></label>
        {tuitionStudents.isError && <p role="alert">Não foi possível carregar a lista de alunos autorizada para esta consulta.</p>}
        {studentId && !tuitionPreview && !notice && <p role="status">Carregando elegibilidade…</p>}
        {tuitionPreview && <ul className="school-record-list">{tuitionPreview.modalities.map(item => <li key={item.disciplineName}>
          <span><strong>{item.disciplineName}</strong> · {item.reason}{item.dueDate ? ` · vencimento ${item.dueDate}` : ""}</span>
          <SchoolStatus tone={item.allowed ? "positive" : "warning"}>{item.allowed ? "Liberado" : "Restrito"}</SchoolStatus>
        </li>)}</ul>}
        {org.permissions.includes("martial_arts.charges.manage") && studentId && <>
          <h3>Isenção temporária</h3>
          <div className="school-form-grid">
            <label>Válida até<Input type="date" value={exemptionEnd} onChange={event => setExemptionEnd(event.target.value)} /></label>
            <label>Motivo<Input value={exemptionReason} minLength={5} maxLength={500} onChange={event => setExemptionReason(event.target.value)} /></label>
          </div>
          <Button disabled={busy || !exemptionEnd || exemptionReason.trim().length < 5} onClick={() => void grantExemption()}>Conceder para todas as modalidades</Button>
        </>}
        {exemptions.length > 0 && <><h3>Isenções registradas</h3><ul className="school-record-list">{exemptions.map(item => <li key={item.id}>
          <span>{item.disciplineName ?? "Todas as modalidades"} · {item.startsOn} a {item.endsOn} · {item.reason}</span>
          {item.revokedAt ? <SchoolStatus tone="neutral">Revogada</SchoolStatus> : org.permissions.includes("martial_arts.charges.manage") && <Button disabled={busy} onClick={() => void revokeExemption(item.id)}>Revogar</Button>}
        </li>)}</ul></>}
      </section>}
    </SchoolTabPanel>

    <SchoolTabPanel id="training-library-panel-categories" tabId="training-library-tab-categories" active={activeTab === "categories"}>
      <section className="school-panel">
        <h2>Categorias de materiais</h2>
        <form className="school-form-grid" onSubmit={event => void createCategory(event)}>
          <label>Nova categoria<Input value={categoryName} onChange={event => setCategoryName(event.target.value)} maxLength={80} required /></label>
          <div className="school-action-row"><Button className="primary" type="submit" disabled={busy || !categoryName.trim()}>Criar categoria</Button></div>
        </form>
        {categories.length ? <SchoolTable label="Categorias da biblioteca" columns={["Categoria", "Disponibilidade"]}>{categories.map(item => <tr key={item.id}><td>{item.name}</td><td><SchoolStatus tone={item.active ? "positive" : "neutral"}>{item.active ? "Ativa" : "Arquivada"}</SchoolStatus></td></tr>)}</SchoolTable>
          : <p className="school-empty-state">Nenhuma categoria cadastrada.</p>}
      </section>
    </SchoolTabPanel>
  </main>;
}

type Replies={history:{revision:number;version:number;document:boolean;title:string;date:string;instructions:string}[];eventId?:string|null;revision:number;total:number;questions:boolean;acknowledge:boolean;messages:Array<{id:string;question:string;answer:string|null}>};
function MaterialDiscussion({user,org,id}:{user:Identity;org:Organization;id:string}){
  const events=org.permissions.includes("martial_arts.events.read")&&org.permissions.includes("martial_arts.events.manage");
  const options=useQuery({queryKey:["school-events",org.id,user.id,"placement"],enabled:events,queryFn:()=>request<{id:string;name:string}[]>("/admin/martial-arts/"+org.id+"/events")});
  const url=path(org.id)+"/materials/"+id+"/discussion";

  const [feedback,notify]=useState("");
  const [busy,set]=useState(false);
  const query=useQuery({queryKey:["school",user.id,org.id,"discussion",id,events],queryFn:()=>request<Replies>(url+(events?"?events=1":""))});
  const data=query.data;
  async function save(body:unknown){
    set(true);
    try{
      await request(url,{method:"POST",headers:{"Content-Type":"application/json","X-CSRF-Token":user.csrf},body:JSON.stringify(body)});
      await query.refetch();notify("Atualizado.");
    }catch{notify("Não foi possível registrar a mudança. Confira a versão e as permissões.")}
    finally{set(false)}
  }
  if(!data)return <p role="status">{query.isError?"Dúvidas indisponíveis.":"Consultando dúvidas…"}</p>;
  const last=data.history[0];
  return <section className="school-panel">
    {org.permissions.includes("martial_arts.content.manage")&&<details><summary>Documentos e eventos</summary>
      <p>Vincule a versão publicada. Após editar o material, revise o vínculo. O acesso continua sujeito às regras da biblioteca.</p>
      <form key={last?.revision??0} onSubmit={e=>{
        e.preventDefault();const f=new FormData(e.currentTarget);
        void save({action:"placement",document:f.has("document"),revision:last?.revision??0,...(events?{eventId:f.get("event")||null}:{})});
      }}>
        <label className="school-check-label"><input type="checkbox" role="switch" name="document" defaultChecked={last?.document}/>Exibir em documentos e orientações</label>
        {events&&options.data&&<label>Evento para inscritos confirmados<select name="event" defaultValue={data.eventId??""}><option value="">Sem evento</option>{options.data.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}</select></label>}
        <button disabled={busy||events&&!options.data}>Salvar vínculo</button>
      </form>
      {data.history.map(h=><details key={h.revision}><summary>{new Date(h.date).toLocaleDateString("pt-BR")} · {h.title} · v{h.version} · {h.document?"Documento":"Biblioteca"}</summary><p style={{whiteSpace:"pre-wrap"}}>{h.instructions||"Sem orientações complementares."}</p></details>)}
    </details>}
    <h3>Dúvidas e leitura</h3>
    {org.permissions.includes("martial_arts.content.manage")&&<div className="stock-actions">
      <button role="switch" aria-checked={data.questions} disabled={busy} onClick={()=>void save({action:"preferences",revision:data.revision,questions:!data.questions,acknowledge:data.acknowledge})}>Dúvidas de adultos · {data.questions?"Sim":"Não"}</button>
      <button role="switch" aria-checked={data.acknowledge} disabled={busy} onClick={()=>void save({action:"preferences",revision:data.revision,questions:data.questions,acknowledge:!data.acknowledge})}>Solicitar leitura · {data.acknowledge?"Sim":"Não"}</button>
    </div>}
    {data.acknowledge&&<p>{data.total} confirmações nesta versão.</p>}
    {data.questions&&!data.messages.length&&<p>Nenhuma dúvida recebida.</p>}
    {data.messages.map(m=><article key={m.id}><strong>{m.answer?"Respondida":"Pendente"}</strong><p>{m.question}</p>{m.answer?<p>{m.answer}</p>:<form onSubmit={e=>{e.preventDefault();void save({action:"answer",id:m.id,answer:new FormData(e.currentTarget).get("answer")})}}>
      <label>Resposta privada<textarea maxLength={1600} required name="answer"/></label><button disabled={busy}>Responder</button></form>}</article>)}
    <p role="status">{feedback}</p>
  </section>
}
