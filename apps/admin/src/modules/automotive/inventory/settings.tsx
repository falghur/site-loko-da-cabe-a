import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Button, Loading } from "../../../components/ui";
import { useInventory } from "./context";
import { Problem } from "./ui";

type FormValue = {
  commercialName: string; whatsappNumber: string; telephone: string; email: string; address: string;
  businessHours: string; instagramProfile: string; whatsappTemplate: string; interestEnabled: boolean; revision: number;
};
const empty: FormValue = { commercialName: "", whatsappNumber: "", telephone: "", email: "", address: "", businessHours: "",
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
    setForm(query.data ? { commercialName: query.data.commercialName, whatsappNumber: query.data.whatsappNumber,
      telephone: query.data.telephone ?? "", email: query.data.email ?? "", address: query.data.address ?? "",
      businessHours: query.data.businessHours, instagramProfile: query.data.instagramProfile ?? "",
      whatsappTemplate: query.data.whatsappTemplate ?? "", interestEnabled: query.data.interestEnabled, revision: query.data.revision } : empty);
  }, [query.data, query.isSuccess]);
  const mutation = useMutation({ mutationFn: () => api.saveSettings({ ...form,
    whatsappNumber: form.whatsappNumber.trim(), telephone: nullable(form.telephone), email: nullable(form.email), address: nullable(form.address),
    instagramProfile: nullable(form.instagramProfile), whatsappTemplate: nullable(form.whatsappTemplate) }),
    onSuccess: async (saved) => { setForm({ ...form, revision: saved.revision }); setDirty(false); setNotice("Dados comerciais salvos."); await invalidate(); } });
  function change<K extends keyof FormValue>(field: K, value: FormValue[K]) {
    setForm((current) => ({ ...current, [field]: value })); setDirty(true); setNotice("");
  }
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); if (!manage || mutation.isPending) return; mutation.mutate(); }
  return <div className="stock-page">
    <header className="stock-header"><div><h1>Dados comerciais</h1><p>Informações públicas e canais de atendimento da organização.</p></div></header>
    {query.isPending && <Loading>Carregando configurações…</Loading>}
    {query.isError && <Problem error={query.error} retry={() => void query.refetch()} />}
    {query.isSuccess && <form className="stock-form" onSubmit={submit} onChange={() => { if (manage) setDirty(true); }}>
      <label className="field">Nome comercial<input className="input" value={form.commercialName} onChange={(event) => change("commercialName", event.target.value)} maxLength={120} required disabled={!manage} /></label>
      <label className="field">WhatsApp (formato internacional)<input className="input" type="tel" value={form.whatsappNumber} onChange={(event) => change("whatsappNumber", event.target.value)} placeholder="+5511999999999" maxLength={32} required disabled={!manage} /></label>
      <label className="field">Telefone opcional<input className="input" type="tel" value={form.telephone} onChange={(event) => change("telephone", event.target.value)} placeholder="+551133334444" maxLength={32} disabled={!manage} /></label>
      <label className="field">E-mail<input className="input" type="email" value={form.email} onChange={(event) => change("email", event.target.value)} maxLength={254} disabled={!manage} /></label>
      <label className="field">Endereço<input className="input" value={form.address} onChange={(event) => change("address", event.target.value)} maxLength={300} disabled={!manage} /></label>
      <label className="field">Horário de atendimento<textarea className="input" value={form.businessHours} onChange={(event) => change("businessHours", event.target.value)} maxLength={500} rows={3} disabled={!manage} /></label>
      <label className="field">Perfil oficial do Instagram<input className="input" type="url" value={form.instagramProfile} onChange={(event) => change("instagramProfile", event.target.value)} placeholder="https://www.instagram.com/perfil" maxLength={100} disabled={!manage} /></label>
      <label className="field">Complemento da mensagem do WhatsApp
        <textarea className="input" value={form.whatsappTemplate} onChange={(event) => change("whatsappTemplate", event.target.value)} maxLength={500} rows={3} disabled={!manage} />
        <small>Campos permitidos: {"{vehicle}"}, {"{status}"} e {"{url}"}. O contexto fixo de disponibilidade ou venda continua no início.</small>
      </label>
      <label className="stock-checks"><input type="checkbox" checked={form.interestEnabled} onChange={(event) => change("interestEnabled", event.target.checked)} disabled={!manage} /> Habilitar formulário público de interesse</label>
      {query.data && <small>Revisão {form.revision} · última atualização {query.data.updatedAt ? new Date(query.data.updatedAt).toLocaleString("pt-BR") : "—"}</small>}
      {!query.data && <p>Nenhuma configuração comercial foi salva para esta organização.</p>}
      {notice && <p role="status">{notice}</p>}{mutation.isError && <Problem error={mutation.error} />}
      {manage && <Button type="submit" className="primary" disabled={mutation.isPending}>{mutation.isPending ? "Salvando…" : "Salvar configurações"}</Button>}
    </form>}
  </div>;
}
