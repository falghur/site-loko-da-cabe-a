import { z } from "zod";
import { lazy, Suspense, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "react-router-dom";
import { Button, Loading } from "../../../components/ui";
import { ApiError } from "../../../lib/auth-api";
import { fuels, publications, statuses, transmissions, type Status, type Vehicle, type VehicleAction } from "./api";
import {Costs} from "./operations";
import { Showroom } from "./records";
import { useInventory } from "./context";
import { date, formatPrice } from "./format";
import { blockers, VehicleForm } from "./form";
import { vehicleName } from "./list";
import { Badges, Modal, PageButtons, Problem } from "./ui";
import { SocialLinksPanel } from "./social-links-panel";
import { VehicleLeadsPanel, VehicleVideosPanel } from "../../video-manager";

const VehicleGallery = lazy(() => import("./gallery"));

const base = "/automotive/vehicles";
const events: Record<string, string> = {
  created: "Rascunho criado", updated: "Dados editados", published: "Veículo publicado", hidden: "Veículo ocultado",
  status_changed: "Situação comercial alterada", status_corrected: "Venda corrigida", archived: "Veículo arquivado",
  social_links_changed: "Links do Instagram alterados",
};
type Action = { name: VehicleAction; label: string; status?: Status; description: string };

export function VehicleRoute({ edit = false, duplicate = false }: { edit?: boolean; duplicate?: boolean }) {
  const { id = "" } = useParams();
  const { api, key } = useInventory();
  const valid = z.uuid().safeParse(id).success;
  const detail = useQuery({
    queryKey: [...key, "vehicle", id], queryFn: ({ signal }) => api.detail(id, signal), enabled: valid,
  });
  if (!valid) return <section className="stock-empty"><h1>Veículo não encontrado</h1><Link to={base}>Voltar ao estoque</Link></section>;
  if (detail.isError && (!detail.data || (detail.error instanceof ApiError && [401, 403].includes(detail.error.status)))) return <div className="stock-page"><h1>Ficha do veículo</h1><Problem error={detail.error}
    retry={() => void detail.refetch()} /><Link className="button" to={base}>Voltar ao estoque</Link></div>;
  if (!detail.data) return <Loading>Carregando veículo…</Loading>;
  if (duplicate) return <VehicleForm key={`duplicate-${id}`} duplicateFrom={detail.data} />;
  return edit ? <VehicleForm key={`edit-${id}`} entry={detail.data} /> : <VehicleDetail key={id} entry={detail.data} />;
}

function VehicleDetail({ entry }: { entry: Vehicle }) {
  const { api, key, allowed, categories, invalidate, organization, user } = useInventory();
  const navigation = useLocation();
  const [selected, setSelected] = useState<Action | null>(null);
  const [notice, setNotice] = useState(typeof navigation.state?.notice === "string" ? navigation.state.notice : "");
  const [page, setPage] = useState(1);
  const [conflict, setConflict] = useState(false);
  const history = useQuery({ queryKey: [...key, "vehicle-history", entry.id, page], queryFn: ({ signal }) => api.history(entry.id, page, signal) });
  const mutation = useMutation({ mutationFn: (body: { action: Action; revision: number; reason?: string }) =>
    api.action(entry.id, body.action.name, { revision: body.revision,
      ...(body.action.status ? { status: body.action.status } : {}), ...(body.reason ? { reason: body.reason } : {}) }),
  onSuccess: () => { void invalidate(); setSelected(null); setNotice("Alteração salva."); },
  onError: (error) => {
    if (error instanceof ApiError && error.status === 409 && error.message === "Versão desatualizada.") {
      setSelected(null); setConflict(true); void invalidate();
    }
  } });
  const category = categories.data?.find(({ key }) => key === entry.category);
  const missing = blockers(entry, category);
  const actions: Action[] = [];
  if (!entry.archivedAt) {
    if (allowed("vehicles.status.manage") && entry.status !== "sold") {
      actions.push({ name: "status", label: entry.status === "available" ? "Marcar como reservado" : "Voltar a disponível",
        status: entry.status === "available" ? "reserved" : "available", description: "A situação comercial será alterada. A publicação será preservada." });
      actions.push({ name: "status", label: "Marcar como vendido", status: "sold",
        description: "A data da venda será registrada. Se estiver publicado, o veículo continuará visível como vendido." });
    }
    if (allowed("vehicles.status.correct") && entry.status === "sold") {
      actions.push({ name: "correct-status", label: "Corrigir venda", description: "Informe a situação correta e a justificativa que ficará no histórico." });
    }
    if (allowed("vehicles.publish")) {
      actions.push(entry.publication === "published"
        ? { name: "hide", label: "Ocultar publicação", description: "O veículo deixará de aparecer no catálogo público." }
        : { name: "publish", label: entry.publication === "hidden" ? "Voltar a exibir no site" : "Publicar veículo",
          description: entry.status === "sold" ? "O veículo voltará ao catálogo com a indicação de vendido." : "O veículo ficará visível no catálogo público com a situação comercial atual." });
    }
    if (allowed("vehicles.archive")) actions.push({ name: "archive", label: "Arquivar veículo", description: "O veículo sairá da visão pública e da edição. Seus dados e histórico serão preservados." });
  }
  const facts: [string, string | number | null][] = [
    ["Categoria", category?.label ?? entry.category], ["Marca", entry.brand], ["Modelo", entry.model], ["Versão", entry.version],
    ["Slug público", entry.slug], ["Ano de fabricação", entry.manufactureYear], ["Ano-modelo", entry.modelYear],
    ["Quilometragem", entry.mileage?.toLocaleString("pt-BR") ?? null], ["Cor", entry.color],
    ["Combustível", entry.fuel ? fuels[entry.fuel as keyof typeof fuels] : null],
    ["Câmbio", entry.transmission ? transmissions[entry.transmission as keyof typeof transmissions] : null],
    ["Motor", entry.engine], ["Carroceria (interna)", entry.bodyType], ["Portas", entry.doors], ["Cilindrada (cm³)", entry.displacementCc],
    ["Preço", formatPrice(entry.price)], ["Destaque", entry.featured ? "Sim" : "Não"],
    ["Criado em", date(entry.createdAt)], ["Atualizado em", date(entry.updatedAt)], ["Publicado em", date(entry.publishedAt)],
    ["Vendido em", date(entry.soldAt)], ["Arquivado em", date(entry.archivedAt)], ["Placa (privada)", entry.licensePlate],
  ];
  return <div className="stock-page">
    <header className="stock-header"><div><p>{entry.stockCode}</p><h1>{vehicleName(entry)}</h1><Badges entry={entry} />
      <p><strong className="automotive-price">{formatPrice(entry.price)}</strong></p></div>
      <div className="stock-actions"><Link className="button" to={base}>Voltar ao estoque</Link>
        {allowed("vehicles.create") && <Link className="button" to={`${base}/${entry.id}/duplicate`}>Duplicar veículo</Link>}
        {allowed("vehicles.update") && !entry.archivedAt && <Link className="button primary" to={`${base}/${entry.id}/edit`}>Editar veículo</Link>}</div>
    </header>
    {notice && <p role="status" className="loading">{notice}</p>}
    {conflict && <div className="stock-conflict" role="alert">Outra operação alterou este veículo. Revise a versão atual antes de tentar novamente.
      <Button onClick={() => { setConflict(false); mutation.reset(); void invalidate(); }}>Revisar ações</Button></div>}
    <section className="stock-section"><h2>Publicação e ações</h2>
      {missing.length ? <><p><strong>Faltam {missing.length} requisitos para publicar</strong></p>
        <ul className="stock-missing">{missing.map((field) => <li key={field}>{field}</li>)}</ul>
        {allowed("vehicles.update") && !entry.archivedAt && <p><Link className="stock-record" to={`${base}/${entry.id}/edit`}>Completar dados e foto de capa</Link></p>}</> : <p>Campos de publicação preenchidos.</p>}
      <div className="stock-actions">{actions.map((action) => <Button key={action.label} disabled={conflict || (action.name === "publish" && !!missing.length)}
        onClick={() => { mutation.reset(); setNotice(""); setSelected(action); }}>{action.label}</Button>)}</div>
    </section>
    <Suspense fallback={<Loading>Carregando galeria…</Loading>}><VehicleGallery vehicle={entry} /></Suspense>
    <div id="videos" className="automotive-form-target"><VehicleVideosPanel organization={organization} user={user} vehicleId={entry.id} canManage={allowed("videos.manage") && !entry.archivedAt} /></div>
    {allowed("leads.read") && <VehicleLeadsPanel organization={organization} vehicleId={entry.id} />}
    <Showroom entry={entry}/>
    {allowed("costs.manage")&&<Costs id={entry.id}/>}
    <SocialLinksPanel vehicleId={entry.id} revision={entry.revision} disabled={!!entry.archivedAt} />
    <section className="stock-section"><h2>Dados do veículo</h2>
      <dl className="stock-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "—"}</dd></div>)}</dl>
      <h3>Equipamentos</h3><p>{entry.equipment.map(({ name }) => name).join(", ") || "Nenhum equipamento associado."}</p>
      <h3>Descrição comercial</h3><p className="stock-description">{entry.description ?? "—"}</p>
    </section>
    <section className="stock-section automotive-history"><h2>Histórico</h2>
      {history.isPending && <Loading>Carregando histórico…</Loading>}
      {history.isError && <Problem error={history.error} retry={() => void history.refetch()} />}
      {history.data && <>
        {history.data.items.length ? <ol className="stock-history">{history.data.items.map((event) => <li key={event.id}>
          <strong>{events[event.event] ?? "Alteração registrada"}</strong><time dateTime={event.createdAt}>{date(event.createdAt)}</time>
          <p>Por {event.actorName ?? "usuário não identificado"}</p>
          <p>{event.previous && <>{statuses[event.previous.status]} / {publications[event.previous.publication]} → </>}
            {statuses[event.current.status]} / {publications[event.current.publication]}{event.current.archived ? " / Arquivado" : ""}
            {" · "}revisão {event.current.revision}</p>
          {event.current.socialLinks && <p>{event.previous?.socialLinks?.length ?? 0} → {event.current.socialLinks.length} links associados</p>}
          {event.reason && <p>Justificativa: {event.reason}</p>}
        </li>)}</ol> : <p role="status">{history.data.page === 1 ? "Nenhum histórico registrado para este veículo." : "Nenhum evento nesta página."}</p>}
        {(history.data.page > 1 || history.data.hasMore) && <PageButtons page={history.data.page} hasMore={history.data.hasMore} setPage={setPage} />}
      </>}
    </section>
    {selected && <ActionDialog key={selected.label} action={selected} revision={entry.revision} pending={mutation.isPending}
      error={mutation.error} close={() => setSelected(null)} submit={(value) => mutation.mutate(value)} />}
  </div>;
}

function ActionDialog({ action, revision, pending, error, close, submit }: {
  action: Action; revision: number; pending: boolean; error: unknown; close: () => void;
  submit: (body: { action: Action; revision: number; reason?: string }) => void;
}) {
  const [expected] = useState(revision);
  return <Modal title={action.label} close={close} busy={pending}>
    <p>{action.description}</p>
    <form className="stock-dialog-form" onSubmit={(event) => {
      event.preventDefault();
      if (pending) return;
      const data = new FormData(event.currentTarget);
      const reason = String(data.get("reason") ?? "").trim();
      if (action.name === "correct-status" && !reason) return;
      submit({ action: action.name === "correct-status" ? { ...action, status: data.get("status") === "reserved" ? "reserved" : "available" } : action,
        revision: expected, reason });
    }}>
      {action.name === "correct-status" && <>
        <label className="field">Situação correta<select name="status"><option value="available">Disponível</option><option value="reserved">Reservado</option></select></label>
        <label className="field">Justificativa<textarea className="input" name="reason" required maxLength={500} rows={3} /></label>
      </>}
      {error != null && <Problem error={error} />}
      <div className="stock-actions"><Button onClick={close} disabled={pending}>Cancelar</Button>
        <Button className="primary" type="submit" disabled={pending}>{pending ? "Confirmando…" : "Confirmar"}</Button></div>
    </form>
  </Modal>;
}
