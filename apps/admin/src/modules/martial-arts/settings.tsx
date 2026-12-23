import {EditorialDesk} from "./editorial";
import { AssessmentSettings } from "./assessment-ui";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Button, Feedback, Loading, PageHeading } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";

const optional = z.string().nullable();
const schema = z.object({
  name: z.string(), introduction: z.string(), history: z.string(), philosophy: z.string(),
  valuesText: z.string(), homepageText: z.string(), telephone: optional, whatsapp: optional,
  whatsappMessage: optional.default(null), email: optional, address: optional, socialUrl: optional,
  socialLinks: z.array(z.object({name:z.string(),url:z.string()})).default([]),
  businessHours: z.string(), timezone: z.string(), experimentalEnabled: z.boolean(), published: z.boolean(),
  homepageHeroMediaId: z.uuid().nullable(), aboutSchoolMediaId: z.uuid().nullable(), trialClassMediaId: z.uuid().nullable(), revision: z.number(),
});
type Settings = z.infer<typeof schema>;
const blank: Settings = {
  name: "", introduction: "", history: "", philosophy: "", valuesText: "", homepageText: "",
  telephone: null, whatsapp: null, whatsappMessage: null, email: null, address: null, socialUrl: null, socialLinks: [],
  businessHours: "", timezone: "America/Sao_Paulo", experimentalEnabled: false, published: false,
  homepageHeroMediaId: null, aboutSchoolMediaId: null, trialClassMediaId: null, revision: 0,
};
const days = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
type Period = { id: string; day: string; start: string; end: string };
function readHours(text: string): Period[] | null {
  if (!text.trim()) return [];
  const periods: Period[] = [];
  for (const [index, line] of text.split("\n").entries()) {
    const match = /^([^:]+): ((?:[01]\d|2[0-3]):[0-5]\d) às ((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(line);
    if (!match || !days.includes(match[1])) return null;
    periods.push({ id: String(index), day: match[1], start: match[2], end: match[3] });
  }
  return periods;
}

function serializeHours(periods: Period[]) {
  const ordered = [...periods].sort((a, b) => days.indexOf(a.day) - days.indexOf(b.day) || a.start.localeCompare(b.start));
  for (const [index, row] of ordered.entries()) {
    const previous = ordered[index - 1];
    if (!row.start || !row.end || row.start >= row.end) throw new Error(`${row.day}: o fechamento precisa ser posterior à abertura.`);
    if (previous?.day === row.day && previous.end > row.start) throw new Error(`${row.day}: os horários de atendimento se sobrepõem.`);
  }
  return ordered.map(({ day, start, end }) => `${day}: ${start} às ${end}`).join("\n");
}

const timezones = [
  ["America/Sao_Paulo", "Brasília"], ["America/Bahia", "Bahia"], ["America/Fortaleza", "Fortaleza"],
  ["America/Recife", "Recife"], ["America/Belem", "Belém"], ["America/Cuiaba", "Cuiabá"],
  ["America/Campo_Grande", "Campo Grande"], ["America/Manaus", "Manaus"], ["America/Porto_Velho", "Porto Velho"],
  ["America/Boa_Vista", "Boa Vista"], ["America/Rio_Branco", "Rio Branco"], ["America/Noronha", "Fernando de Noronha"],
];

export function SectionImagePicker({ org, user, title, value, onChange }: {
  org: Organization; user: Identity; title: string; value: string | null; onChange: (value: string | null) => void;
}) {
  const root = `/admin/martial-arts/${org.id}/media`;
  const media = useQuery({
    queryKey: ['school', user.id, org.id, 'media'],
    queryFn: async ({ signal }) => z.array(z.object({
      id: z.uuid(), alt: z.string(), displayOrder: z.number(), published: z.boolean(),
      revision: z.number(), width: z.number(), height: z.number(),
    })).parse(await (await adminRequest(root, { signal })).json()),
  });
  const available = media.data?.filter(item => item.published) ?? [];
  const selected = available.find(item => item.id === value);
  return <div className="school-section-image-picker">
    <label className="field">{title}
      <select value={value ?? ''} onChange={event => onChange(event.target.value || null)}>
        <option value="">Sem imagem</option>
        {value && !selected && <option value={value}>Imagem indisponível — fallback será exibido</option>}
        {available.map(item => <option key={item.id} value={item.id}>{item.alt}</option>)}
      </select>
    </label>
    {media.isPending && <small>Carregando galeria…</small>}
    {media.isError && <small role="alert">Não foi possível carregar a galeria.</small>}
    {selected && <img src={`${root}/${selected.id}/medium`} alt={selected.alt} width={selected.width} height={selected.height} loading="lazy"/>}
  </div>;
}

function SettingsForm({ initial, save, manage, org, user }: { initial: Settings; save: (value: Settings) => Promise<number>; manage: boolean; org: Organization; user: Identity }) {
  const { register, handleSubmit, watch, setValue, formState: { isSubmitting } } = useForm<Settings>({ defaultValues: initial });
  const [revision, setRevision] = useState(initial.revision);
  const [periods, setPeriods] = useState(() => readHours(initial.businessHours));
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [socialLinks, setSocialLinks] = useState(initial.socialLinks);
  function update(id: string, field: "day" | "start" | "end", value: string) {
    setPeriods((current) => current?.map((row) => row.id === id ? { ...row, [field]: value } : row) ?? []);
  }

  return <form className="stock-form school-panel" onSubmit={handleSubmit(async (value) => {
    setError(""); setMessage("");
    try {
      if (!value.name.trim()) throw new Error("Informe o nome da escola.");
      const optionalText = (text: string | null) => text?.trim() || null;
      const links = socialLinks.map(({name,url})=>({name:name.trim(),url:url.trim()})).filter(item=>item.name||item.url);
      if(links.some(item=>!item.name||!/^https:\/\//.test(item.url))) throw new Error("Cada rede social precisa de um nome e uma URL HTTPS válida.");
      const savedRevision = await save({ ...value, socialLinks:links, revision, name: value.name.trim(), businessHours: periods === null ? value.businessHours : serializeHours(periods),
        telephone: optionalText(value.telephone), whatsapp: optionalText(value.whatsapp), whatsappMessage: optionalText(value.whatsappMessage),
        email: optionalText(value.email), address: optionalText(value.address), socialUrl: links[0]?.url??null });
      setRevision(savedRevision);
      setMessage("Configurações salvas.");
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Não foi possível salvar."); }
  })}>
    <p>Campos com * são obrigatórios. Os dados ficam visíveis no site quando a publicação está ativada.</p>
    <fieldset className="school-settings-group" disabled={!manage || isSubmitting}>
      <legend>Identificação e apresentação</legend>
      <div className="stock-fields">
        <label className="field">Nome da escola *<input required maxLength={120} placeholder="Nome que aparece no site" {...register("name")} /></label>
        <label className="field">Apresentação<textarea maxLength={4000} placeholder="Apresente a escola" {...register("introduction")} /></label>
        <label className="field">História<textarea maxLength={8000} placeholder="Conte a trajetória da escola" {...register("history")} /></label>
        <label className="field">Filosofia<textarea maxLength={4000} {...register("philosophy")} /></label>
        <label className="field">Valores<textarea maxLength={4000} {...register("valuesText")} /></label>
        <label className="field">Texto da página inicial<textarea maxLength={4000} {...register("homepageText")} /></label>
      </div>
    </fieldset>
    <fieldset className="school-settings-group" disabled={!manage || isSubmitting}>
      <legend>Imagens institucionais</legend>
      <p>As imagens vêm da Galeria. Envie e publique a foto lá antes de selecioná-la; remover da galeria também a retira das seções vinculadas.</p>
      <SectionImagePicker org={org} user={user} title="Hero da página inicial" value={watch("homepageHeroMediaId")} onChange={value=>setValue("homepageHeroMediaId",value,{shouldDirty:true})}/>
      <SectionImagePicker org={org} user={user} title="Sobre a escola" value={watch("aboutSchoolMediaId")} onChange={value=>setValue("aboutSchoolMediaId",value,{shouldDirty:true})}/>
      <SectionImagePicker org={org} user={user} title="Aula experimental" value={watch("trialClassMediaId")} onChange={value=>setValue("trialClassMediaId",value,{shouldDirty:true})}/>
    </fieldset>
    <fieldset className="school-settings-group" disabled={!manage || isSubmitting}>
      <legend>Contato e atendimento</legend>
      <div className="stock-fields">
        <label className="field">Telefone<input type="tel" maxLength={32} placeholder="(11) 99999-9999" {...register("telephone")} /></label>
        <label className="field">WhatsApp<input type="tel" maxLength={32} placeholder="(11) 99999-9999" {...register("whatsapp")} /></label>
        <label className="field">E-mail<input type="email" maxLength={254} placeholder="contato@exemplo.com" {...register("email")} /></label>
        <label className="field">Endereço<input maxLength={300} placeholder="Rua, número, bairro e cidade" {...register("address")} /></label>
        <fieldset className="school-settings-group stock-wide"><legend>Redes sociais</legend>
          <small>Adicione os perfis públicos da escola. Use links HTTPS completos.</small>
          {socialLinks.map((item,index)=><div className="school-hours-row" key={index}>
            <label className="field">Nome do perfil<input maxLength={80} placeholder="Instagram" value={item.name} onChange={event=>setSocialLinks(current=>current.map((row,position)=>position===index?{...row,name:event.target.value}:row))}/></label>
            <label className="field">Link HTTPS<input type="url" maxLength={2048} placeholder="https://instagram.com/..." value={item.url} onChange={event=>setSocialLinks(current=>current.map((row,position)=>position===index?{...row,url:event.target.value}:row))}/></label>
            <Button onClick={()=>setSocialLinks(current=>current.filter((_,position)=>position!==index))}>Remover</Button>
          </div>)}
          {socialLinks.length<12&&<Button onClick={()=>setSocialLinks(current=>[...current,{name:"",url:""}])}>Adicionar rede social</Button>}
        </fieldset>
        <label className="field">Fuso horário *<select required {...register("timezone")}>
          {!timezones.some(([value]) => value === initial.timezone) && <option value={initial.timezone}>{initial.timezone}</option>}
          {timezones.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="field stock-wide">Mensagem inicial do WhatsApp<textarea maxLength={500}
          placeholder="Olá, gostaria de informações sobre a escola." {...register("whatsappMessage")} />
          <small>Texto que aparece preenchido quando o visitante abre o WhatsApp pelo site.</small>
        </label>
      </div>
      <h2>Horário de atendimento</h2>
      {periods === null ? <>
        <label className="field">Horário cadastrado em texto<textarea maxLength={1000} {...register("businessHours")} /></label>
        {manage && <Button onClick={() => {
          if (window.confirm("Substituir o horário em texto por uma grade de dias e horários?")) setPeriods([]);
        }}>Usar grade de horários</Button>}
      </> : <>
        <p>Adicione os períodos em que a escola atende. Para um intervalo no mesmo dia, crie dois períodos.</p>
        {periods.map((row, index) => <div className="school-hours-row" key={row.id}>
          <label className="field">Dia<select value={row.day} onChange={(e) => update(row.id, "day", e.target.value)}>
            {days.map((day) => <option key={day}>{day}</option>)}</select></label>
          <label className="field">Abre *<input type="time" required value={row.start} onChange={(e) => update(row.id, "start", e.target.value)} /></label>
          <label className="field">Fecha *<input type="time" required value={row.end} onChange={(e) => update(row.id, "end", e.target.value)} /></label>
          {manage && <Button aria-label={`Remover período ${index + 1}`} onClick={() => setPeriods(periods.filter(({ id }) => id !== row.id))}>Remover</Button>}
        </div>)}
        {manage && periods.length < 21 && <Button onClick={() => setPeriods([...periods, { id: crypto.randomUUID(), day: days[0], start: "", end: "" }])}>Adicionar período</Button>}
      </>}
    </fieldset>
    <fieldset disabled={!manage || isSubmitting}>
      <legend>Publicação</legend>
      <label><input type="checkbox" {...register("experimentalEnabled")} /> Aceitar solicitações de aula experimental</label>
      <label><input type="checkbox" {...register("published")} /> Publicar dados da escola</label>
    </fieldset>
    {error && <p role="alert" className="error">{error}</p>}
    {message && <p role="status">{message}</p>}
    {manage && <Button type="submit" className="primary" disabled={isSubmitting}>{isSubmitting ? "Salvando…" : "Salvar configurações"}</Button>}
  </form>;
}

export function SettingsPage({ org, user }: { org: Organization; user: Identity }) {
  const cache = useQueryClient();
  const key = ["school", user.id, org.id, "settings"];
  const url = `/admin/martial-arts/${org.id}/settings`;
  const settings = useQuery({ queryKey: key, queryFn: async ({ signal }) => {
    const result = await (await adminRequest(url, { signal })).text();
    return schema.nullable().parse(result ? JSON.parse(result) : null);
  } });
  if (settings.isPending) return <Loading>Carregando configurações…</Loading>;
  if (settings.isError) return <Feedback title="Configuração indisponível" error />;
  return <div className="school-page stock-page school-institutional-settings">
    <PageHeading title="Dados da escola" description="Apresentação, contato, horários de atendimento e conteúdo publicado no site." />
    {org.permissions.includes("martial_arts.settings.manage")&&<EditorialDesk key={"editorial"+org.id} org={org} user={user}/>}
    <SettingsForm key={org.id} initial={settings.data ?? blank} manage={org.permissions.includes("martial_arts.settings.manage")} org={org} user={user} save={async (value) => {
      const response = await adminRequest(url, { method: "PUT", body: JSON.stringify(value),
        headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf } });
      const saved = z.object({ revision: z.number() }).parse(await response.json());
      await cache.invalidateQueries({ queryKey: key });
      return saved.revision;
    }} />
    {org.permissions.includes("martial_arts.assessments.configure") && <AssessmentSettings org={org} user={user}/>}
  </div>;
}
