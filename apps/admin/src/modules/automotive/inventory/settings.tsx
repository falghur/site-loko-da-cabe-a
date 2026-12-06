import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button, Loading } from "../../../components/ui";
import { useInventory } from "./context";
import { Problem } from "./ui";

type FormValue = {
  headline: string; supportingText: string; institutionalDescription: string;
  commercialName: string; whatsappNumber: string; telephone: string; email: string; address: string;
  businessHours: string; instagramProfile: string; whatsappTemplate: string; interestEnabled: boolean; revision: number;
};
const empty: FormValue = { headline: "", supportingText: "", institutionalDescription: "", commercialName: "", whatsappNumber: "", telephone: "", email: "", address: "", businessHours: "",
  instagramProfile: "", whatsappTemplate: "", interestEnabled: false, revision: 0 };
function nullable(value: string) { return value.trim() || null; }

export function CommercialSettingsPage() {
  const { api, key, allowed, setDirty, invalidate } = useInventory();
  const canRead = allowed("settings.read") || allowed("settings.manage");
  const manage = allowed("settings.manage");
  const query = useQuery({ queryKey: [...key, "commercial-settings"], queryFn: ({ signal }) => api.settings(signal), enabled: canRead });
  const [form, setForm] = useState<FormValue>(empty);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (!query.isSuccess) return;
    setForm(query.data ? { commercialName: query.data.commercialName, whatsappNumber: query.data.whatsappNumber ?? "",
      headline: query.data.branding.headline ?? "", supportingText: query.data.branding.supportingText ?? "",
      institutionalDescription: query.data.branding.institutionalDescription ?? "",
      telephone: query.data.telephone ?? "", email: query.data.email ?? "", address: query.data.address ?? "",
      businessHours: query.data.businessHours, instagramProfile: query.data.instagramProfile ?? "",
      whatsappTemplate: query.data.whatsappTemplate ?? "", interestEnabled: query.data.interestEnabled, revision: query.data.revision } : empty);
  }, [query.data, query.isSuccess]);
  const mutation = useMutation({ mutationFn: () => {
    const { headline, supportingText, institutionalDescription, ...contacts } = form;
    return api.saveSettings({ ...contacts,
    branding: { headline: nullable(headline), supportingText: nullable(supportingText), institutionalDescription: nullable(institutionalDescription) },
    whatsappNumber: nullable(form.whatsappNumber), telephone: nullable(form.telephone), email: nullable(form.email), address: nullable(form.address),
    instagramProfile: nullable(form.instagramProfile), whatsappTemplate: nullable(form.whatsappTemplate) }); },
    onSuccess: async (saved) => { setForm({ ...form, revision: saved.revision }); setDirty(false); setNotice("Dados comerciais salvos."); await invalidate(); } });
  function change<K extends keyof FormValue>(field: K, value: FormValue[K]) {
    setForm((current) => ({ ...current, [field]: value })); setDirty(true); setNotice("");
  }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (!manage || mutation.isPending) return; mutation.mutate(); }
  return <div className="stock-page">
    <header className="stock-header"><div><h1>Dados comerciais</h1><p>Informações públicas e canais de atendimento da organização.</p></div></header>
    {query.isPending && <Loading>Carregando configurações…</Loading>}
    {query.isError && <Problem error={query.error} retry={() => void query.refetch()} />}
    {query.isSuccess && <>
    <form className="stock-form automotive-commercial-form" onSubmit={submit} onChange={() => { if (manage) setDirty(true); }}>
      <label className="field">Nome comercial<input className="input" value={form.commercialName} onChange={(event) => change("commercialName", event.target.value)} maxLength={120} required disabled={!manage} /></label>
      <fieldset>
        <legend>Apresentação no site</legend>
        <label className="field">Título da página inicial<input value={form.headline} onChange={event => change("headline", event.target.value)} maxLength={120} disabled={!manage}/></label>
        <label className="field">Texto de apoio<textarea value={form.supportingText} onChange={event => change("supportingText", event.target.value)} maxLength={500} disabled={!manage}/></label>
        <label className="field">Descrição institucional<textarea value={form.institutionalDescription} onChange={event => change("institutionalDescription", event.target.value)} maxLength={1600} disabled={!manage}/></label>
        <p>Ao salvar, os textos preenchidos aparecem no site. Campos vazios usam a apresentação padrão.</p>
      </fieldset>
      <fieldset className="automotive-fieldset"><legend>Canais e horários de atendimento</legend>
        <div className="automotive-field-grid">
      <label className="field">WhatsApp opcional (formato internacional)<input className="input" type="tel" value={form.whatsappNumber} onChange={(event) => change("whatsappNumber", event.target.value)} placeholder="+5511999999999" maxLength={32} disabled={!manage} /></label>
      <label className="field">Telefone opcional<input className="input" type="tel" value={form.telephone} onChange={(event) => change("telephone", event.target.value)} placeholder="+551133334444" maxLength={32} disabled={!manage} /></label>
      <label className="field">E-mail<input className="input" type="email" value={form.email} onChange={(event) => change("email", event.target.value)} maxLength={254} disabled={!manage} /></label>
      <label className="field">Endereço<input className="input" value={form.address} onChange={(event) => change("address", event.target.value)} maxLength={300} disabled={!manage} /></label>
      <label className="field">Horário de atendimento<textarea className="input" value={form.businessHours} onChange={(event) => change("businessHours", event.target.value)} maxLength={500} rows={3} disabled={!manage} /></label>
      <label className="field">Perfil oficial do Instagram<input className="input" type="url" value={form.instagramProfile} onChange={(event) => change("instagramProfile", event.target.value)} placeholder="https://www.instagram.com/perfil" maxLength={100} disabled={!manage} /></label>
        </div>
      </fieldset>
      <fieldset className="automotive-fieldset"><legend>Mensagens e solicitações</legend>
      <label className="field">Complemento da mensagem do WhatsApp
        <textarea className="input" value={form.whatsappTemplate} onChange={(event) => change("whatsappTemplate", event.target.value)} maxLength={500} rows={3} disabled={!manage} />
        <small>Campos permitidos: {"{vehicle}"}, {"{status}"} e {"{url}"}. O contexto fixo de disponibilidade ou venda continua no início.</small>
      </label>
      <label className="stock-checks"><input type="checkbox" checked={form.interestEnabled} onChange={(event) => change("interestEnabled", event.target.checked)} disabled={!manage} /> Habilitar formulário público de interesse</label>
      </fieldset>
      {query.data && <small>Revisão {form.revision} · última atualização {query.data.updatedAt ? new Date(query.data.updatedAt).toLocaleString("pt-BR") : "—"}</small>}
      {!query.data && <p>Nenhuma configuração comercial foi salva para esta organização.</p>}
      {notice && <p role="status">{notice}</p>}{mutation.isError && <Problem error={mutation.error} />}
      {manage && <Button type="submit" className="primary" disabled={mutation.isPending}>{mutation.isPending ? "Salvando…" : "Salvar configurações"}</Button>}
    </form>
    <BrandingMediaSection api={api} allowed={manage} />
    </>}
  </div>;
}

const mediaSlots = [
  { id: "logo", title: "Logo", hint: "Marca exibida no cabeçalho e no rodapé. Use o arquivo oficial, de preferência transparente." },
  { id: "hero", title: "Imagem principal", hint: "Imagem de fundo da página inicial. Prefira uma foto horizontal com espaço para o texto." },
  { id: "institutional", title: "Imagem institucional", hint: "Imagem da seção Sobre. Prefira uma foto horizontal autorizada da empresa." },
] as const;
type BrandingMedia = { id: string; slot: (typeof mediaSlots)[number]["id"]; alt: string; width: number; height: number; revision: number };

function BrandingMediaSection({ api, allowed }: { api: ReturnType<typeof useInventory>["api"]; allowed: boolean }) {
  const { key, invalidate } = useInventory();
  const mediaQuery = useQuery({ queryKey: [...key, "branding-media"], queryFn: ({ signal }) => api.brandingMedia(signal) });
  const [alts, setAlts] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<Record<string, File | undefined>>({});
  const [authorized, setAuthorized] = useState<Record<string, boolean>>({});
  const [notice, setNotice] = useState("");
  const upload = useMutation({
    mutationFn: ({ slot, file, alt, current }: { slot: BrandingMedia["slot"]; file: File; alt: string; current?: BrandingMedia }) =>
      api.uploadBrandingMedia(slot, current?.revision ?? 0, current?.id, alt, file),
    onSuccess: async (_data, variables) => {
      setFiles((current) => ({ ...current, [variables.slot]: undefined }));
      setAuthorized((current) => ({ ...current, [variables.slot]: false }));
      setNotice("Imagem publicada. A versão otimizada já está disponível no site.");
      await invalidate();
    },
  });
  const remove = useMutation({
    mutationFn: (current: BrandingMedia) => api.removeBrandingMedia(current.slot, current.id, current.revision),
    onSuccess: async () => { setNotice("Imagem removida. O site usará a imagem padrão."); await invalidate(); },
  });
  const items = mediaQuery.data ?? [];
  return <section className="stock-form" aria-labelledby="branding-media-title">
    <h2 id="branding-media-title">Imagens da marca</h2>
    <p>Arquivos JPEG, PNG ou WebP de até 12 MiB. As imagens são convertidas para WebP e seus metadados são removidos.</p>
    {mediaQuery.isPending && <Loading>Carregando imagens…</Loading>}
    {mediaQuery.isError && <Problem error={mediaQuery.error} retry={() => void mediaQuery.refetch()} />}
    {mediaSlots.map(({ id: slot, title, hint }) => {
      const current = items.find((item) => item.slot === slot);
      return <fieldset key={slot}>
        <legend>{title}</legend>
        <p>{hint}</p>
        {current && <div className="branding-media-preview">
          <img src={`${api.brandingMediaUrl(slot, "medium")}?id=${encodeURIComponent(current.id)}`} alt={current.alt}
            width={current.width} height={current.height} loading="lazy" />
          <p>{current.width} × {current.height} · {current.alt}</p>
          {allowed && <Button type="button" className="secondary" disabled={remove.isPending}
            onClick={() => { if (window.confirm(`Remover a imagem de ${title.toLocaleLowerCase()}?`)) remove.mutate(current); }}>Remover imagem</Button>}
        </div>}
        {allowed && <>
          <label className="field">Texto alternativo<input className="input" value={alts[slot] ?? current?.alt ?? ""}
            onChange={(event) => setAlts((state) => ({ ...state, [slot]: event.target.value }))}
            placeholder="Descreva a imagem para quem não pode vê-la" maxLength={250} required /></label>
          <label className="field">{current ? "Substituir imagem" : "Selecionar imagem"}
            <input className="input" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
              setFiles((state) => ({ ...state, [slot]: event.target.files?.[0] }));
              setAuthorized((state) => ({ ...state, [slot]: false }));
            }} />
          </label>
          <label className="stock-checks"><input type="checkbox" checked={authorized[slot] ?? false}
            onChange={(event) => setAuthorized((state) => ({ ...state, [slot]: event.target.checked }))} />
            Confirmo que esta imagem pode ser publicada neste site.</label>
          <Button type="button" className="primary" disabled={!files[slot] || !alts[slot]?.trim() || !authorized[slot] || upload.isPending}
            onClick={() => files[slot] && upload.mutate({ slot, file: files[slot], alt: alts[slot].trim(), current })}>
            {upload.isPending && upload.variables?.slot === slot ? "Enviando…" : current ? "Publicar substituição" : "Publicar imagem"}
          </Button>
        </>}
      </fieldset>;
    })}
    {notice && <p role="status">{notice}</p>}{upload.isError && <Problem error={upload.error} />}{remove.isError && <Problem error={remove.error} />}
  </section>;
}
