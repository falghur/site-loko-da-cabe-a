import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { Link, useBlocker, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Button, Loading } from "../../../components/ui";
import { ApiError } from "../../../lib/auth-api";
import { fuels, publications, statuses, transmissions, type Catalog, type Category, type Entry, type Vehicle } from "./api";
import { EntryDialog } from "./catalog";
import { useInventory } from "./context";
import { formatPrice, parsePrice } from "./format";
import { Modal, Picker, Problem } from "./ui";

const VehicleGallery = lazy(() => import("./gallery"));

const base = "/automotive/vehicles";
const names = {
  stockCode: "Código de estoque", slug: "Slug público", category: "Categoria", brandId: "Marca", modelId: "Modelo",
  version: "Versão", manufactureYear: "Ano de fabricação", modelYear: "Ano-modelo", mileage: "Quilometragem",
  price: "Preço (R$)", color: "Cor", fuel: "Combustível", transmission: "Câmbio", engine: "Motor",
  description: "Descrição comercial", bodyType: "Carroceria", doors: "Portas", displacementCc: "Cilindrada (cm³)",
  licensePlate: "Placa",
} as const;
type Field = keyof typeof names;
type Fields = Record<Field, string> & { featured: boolean; featureIds: string[] };
const limits = (): Partial<Record<Field, [number, number]>> => ({
  manufactureYear: [1886, new Date().getUTCFullYear() + 2], modelYear: [1886, new Date().getUTCFullYear() + 2],
  mileage: [0, 2147483647], doors: [1, 8], displacementCc: [1, 100000],
});
const textLimits: Partial<Record<Field, number>> = {
  stockCode: 64, slug: 120, color: 70, version: 100, engine: 100, description: 6000, bodyType: 50, licensePlate: 12,
};
const colors = ["Branco", "Preto", "Prata", "Cinza", "Azul", "Vermelho", "Verde", "Marrom", "Bege", "Amarelo", "Laranja"];
const bodyTypes = ["Sedã", "Hatch", "Perua", "SUV", "Picape", "Cupê", "Conversível", "Minivan", "Van", "Utilitário"];
const customOption = "__custom__";
const keys = Object.keys(names) as Field[];
function values(entry?: Vehicle): Fields {
  const form = Object.fromEntries(keys.map((key) => [key, String(entry?.[key] ?? "")])) as Record<Field, string>;
  return { ...form, price: formatPrice(entry?.price ?? null, false), featured: entry?.featured ?? false, featureIds: entry?.featureIds ?? [] };
}

function generateIdentifiers(brand: string, model: string, suffix = crypto.randomUUID().replaceAll("-", "").slice(0, 12)) {
  const stem = `${brand}-${model}`.normalize("NFD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "veiculo";
  const slug = `${stem.slice(0, 100).replace(/-+$/, "")}-${suffix}`;
  const stockCode = `${stem.slice(0, 48).replace(/-+$/, "")}-${suffix}`.toUpperCase();
  return { slug, stockCode, suffix };
}

function publicationFields(data: { [key: string]: unknown }, category?: Category) {
  const required: Field[] = ["slug", "category", "brandId", "modelId", "manufactureYear", "modelYear",
    "mileage", "color", "fuel", "transmission", "description"];
  if (category?.requiresBody || data.category === "car") required.push("bodyType");
  if ((category?.requiresDisplacement || data.category === "motorcycle") && data.fuel !== "electric") required.push("displacementCc");
  return required;
}

export function blockers(data: { [key: string]: unknown }, category?: Category) {
  const missing: string[] = publicationFields(data, category)
    .filter((key) => data[key] == null || (typeof data[key] === "string" && !String(data[key]).trim()))
    .map((key) => names[key]);
  if (typeof data.price !== "number" || data.price <= 0) missing.push("Preço positivo");
  if (!data.coverId) missing.push("Foto de capa verificada");
  return missing;
}

export function VehicleForm({ entry, duplicateFrom }: { entry?: Vehicle; duplicateFrom?: Vehicle }) {
  const { api, key, allowed, categories, invalidate, setDirty } = useInventory();
  const navigate = useNavigate();
  const [customFields, setCustomFields] = useState({ color: false, bodyType: false });
  const [baseline, setBaseline] = useState(entry);
  const source = entry ?? duplicateFrom;
  const [initialIdentifiers] = useState(() =>
    duplicateFrom?.brand && duplicateFrom.model ? generateIdentifiers(duplicateFrom.brand, duplicateFrom.model) : { slug: "", stockCode: "", suffix: "" });
  const [initialValues] = useState(() => duplicateFrom
    ? { ...values(duplicateFrom), slug: initialIdentifiers.slug, stockCode: initialIdentifiers.stockCode, licensePlate: "", featured: false }
    : values(entry));
  const [notice, setNotice] = useState("");
  const [summary, setSummary] = useState("");
  const [brand, setBrand] = useState<Pick<Entry, "id" | "name"> | undefined>(source?.brandId ? { id: source.brandId, name: source.brand ?? "Marca atual" } : undefined);
  const [model, setModel] = useState<Pick<Entry, "id" | "name"> | undefined>(source?.modelId ? { id: source.modelId, name: source.model ?? "Modelo atual" } : undefined);
  const [featureLabels, setFeatureLabels] = useState<Record<string, string>>(Object.fromEntries(source?.equipment.map((item) => [item.id, item.name]) ?? []));
  const [inline, setInline] = useState<Catalog | null>(null);
  const allowLeave = useRef(false);
  const generated = useRef(initialIdentifiers);
  const formElement = useRef<HTMLFormElement>(null);
  const conflictRegion = useRef<HTMLElement>(null);
  const form = useForm<Fields>({ defaultValues: initialValues });
  const { register, watch, setValue, getValues, handleSubmit, setError, reset, formState } = form;
  const fields = watch();
  const { isDirty, dirtyFields, errors } = formState;
  const blocker = useBlocker(() => isDirty && !allowLeave.current);
  useEffect(() => { setDirty(isDirty); return () => setDirty(false); }, [isDirty, setDirty]);
  useEffect(() => {
    if (!isDirty) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", unload);
    return () => window.removeEventListener("beforeunload", unload);
  }, [isDirty]);
  const mutation = useMutation({ mutationFn: (body: object) => api.save(body, entry?.id) });
  const [conflict, setConflict] = useState(false);
  useEffect(() => {
    if (conflict) conflictRegion.current?.focus();
  }, [conflict]);
  const latest = useQuery({
    queryKey: [...key, "vehicles", entry?.id, "reconcile"], queryFn: ({ signal }) => api.detail(entry!.id, signal),
    enabled: conflict && Boolean(entry), gcTime: 0,
  });
  const selectedCategory = categories.data?.find(({ key }) => key === fields.category);
  function set(name: keyof Fields, value: Fields[keyof Fields]) { setValue(name, value, { shouldDirty: true, shouldValidate: true }); }
  function changeCategory(next: string) {
    if (next === fields.category) return;
    const hasRelatedData = fields.modelId || fields.bodyType || fields.doors || fields.displacementCc || fields.featureIds.length;
    if (hasRelatedData && !window.confirm("A troca de categoria limpará modelo, carroceria, portas, cilindrada e equipamentos selecionados. Continuar?")) return;
    set("category", next); set("modelId", ""); setModel(undefined);
    setCustomFields((current) => ({ ...current, bodyType: false }));
    set("bodyType", ""); set("doors", ""); set("displacementCc", ""); set("featureIds", []);
    if (hasRelatedData) setNotice("Os campos ligados à categoria foram limpos. Revise as informações.");
  }
  function changeBrand(next: Pick<Entry, "id" | "name"> | null) {
    if (next?.id === fields.brandId) return;
    set("brandId", next?.id ?? ""); setBrand(next ?? undefined);
    if (fields.modelId) { set("modelId", ""); setModel(undefined); setNotice("Selecione um modelo da nova marca."); }
  }
  function changeModel(next: Pick<Entry, "id" | "name"> | null) {
    set("modelId", next?.id ?? "");
    setModel(next ?? undefined);
    if (!next || !brand) return;
    const previous = generated.current;
    const { slug, stockCode, suffix } = generateIdentifiers(brand.name, next.name, previous.suffix || undefined);
    const current = getValues();
    if (!baseline?.publishedAt && (!current.slug.trim() || current.slug === previous.slug)) set("slug", slug);
    if (!entry && (!current.stockCode.trim() || current.stockCode === previous.stockCode)) set("stockCode", stockCode);
    generated.current = { slug, stockCode, suffix };
  }
  function addFeature(next: Entry | null) {
    const selected = getValues("featureIds");
    if (next && !selected.includes(next.id) && selected.length < 50) {
      set("featureIds", [...selected, next.id]);
      setFeatureLabels((labels) => ({ ...labels, [next.id]: next.name }));
    }
  }
  function fieldError(name: Field, error: string) {
    setError(name, { type: "manual", message: error });
  }
  function focusField(name: string) {
    requestAnimationFrame(() => {
      const element = formElement.current?.querySelector<HTMLElement>(`[name="${name}"], [data-stock-field="${name}"] select`);
      if (element && !element.matches(":disabled")) element.focus();
      else formElement.current?.querySelector<HTMLElement>("[data-form-summary]")?.focus();
    });
  }

  function submit(data: Fields) {
    if (mutation.isPending || conflict) return;
    const body: Record<string, unknown> = {};
    let first: Field | undefined;
    const reject = (key: Field, error: string) => { fieldError(key, error); first ??= key; };
    for (const key of keys) {
      if (key === "stockCode" && (entry || !data[key].trim())) continue;
      const value = data[key].trim();
      const range = limits()[key];
      if (key === "price") {
        try { body.price = parsePrice(value); } catch (error) { reject(key, (error as Error).message); }
      } else if (range && value) {
        const [min, max] = range;
        const parsed = z.coerce.number().int().min(min).max(max).safeParse(value);
        if (!/^\d+$/.test(value) || !parsed.success) reject(key, `Informe um número inteiro entre ${min} e ${max}.`);
        else body[key] = parsed.data;
      } else {
        if (key === "slug" && value && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) reject(key, "Use minúsculas, números e hífens.");
        if (key === "stockCode" && !/^[A-Z0-9][A-Z0-9_-]{0,63}$/i.test(value)) reject(key, "Use letras, números, hífens ou sublinhados.");
        if (key === "licensePlate" && value && !/^[A-Z0-9-]{5,12}$/i.test(value)) reject(key, "Use de 5 a 12 letras, números ou hífens.");
        body[key] = value || null;
      }
    }
    if (body.modelId && (!body.brandId || !body.category)) reject("modelId", "Selecione marca e categoria do modelo.");
    if (typeof body.modelYear === "number" && typeof body.manufactureYear === "number" &&
      (body.modelYear < body.manufactureYear - 1 || body.modelYear > body.manufactureYear + 2)) reject("modelYear", "Informe um ano-modelo compatível com a fabricação.");
    if (first) { setSummary("Revise os campos destacados."); focusField(first); return; }
    setSummary("");
    body.featured = data.featured;
    body.featureIds = data.featureIds;
    const payload = baseline ? Object.fromEntries(Object.entries(body).filter(([key]) => dirtyFields[key as keyof Fields])) : body;
    if (baseline) payload.revision = baseline.revision;
    mutation.mutate(payload, {
      onSuccess: (saved) => {
        allowLeave.current = true;
        setDirty(false);
        void invalidate();
        if (allowed("vehicles.read")) void navigate(`${base}/${saved.id}`, { replace: true, state: { notice: "Veículo salvo." } });
        else {
          reset(values());
          setCustomFields({ color: false, bodyType: false });
          setBrand(undefined); setModel(undefined); setFeatureLabels({});
          setNotice("Rascunho salvo."); allowLeave.current = false;
        }
      },
      onError: (error) => {
        if (error instanceof ApiError && error.status === 409 && error.message === "Versão desatualizada.") {
          setConflict(true); return;
        }
        if (!(error instanceof ApiError)) return;
        const rejected = error.fields.filter((name): name is Field => Object.hasOwn(names, name));
        rejected.forEach((name) => fieldError(name, "Revise este campo e tente novamente."));
        if (rejected[0]) focusField(rejected[0]);
        else if (error.status === 409 && !entry && !data.stockCode) focusField("slug");
      },
    });
  }

  function reconcile(keepEdits: boolean) {
    const current = latest.data;
    if (!current) return;
    const prior = getValues();
    const edited = (Object.keys(dirtyFields) as (keyof Fields)[]).filter((name) => dirtyFields[name]);
    setBaseline(current); reset(values(current));
    setCustomFields({ color: false, bodyType: false });
    if (!keepEdits || !dirtyFields.brandId) setBrand(current.brandId ? { id: current.brandId, name: current.brand ?? "Marca atual" } : undefined);
    if (!keepEdits || !dirtyFields.modelId) setModel(current.modelId ? { id: current.modelId, name: current.model ?? "Modelo atual" } : undefined);
    setFeatureLabels((labels) => ({ ...Object.fromEntries(current.equipment.map(({ id, name }) => [id, name])), ...labels }));
    if (keepEdits && !current.archivedAt) for (const name of edited) set(name, prior[name]);
    setConflict(false); mutation.reset();
    setNotice(keepEdits && !current.archivedAt ? "Versão atual carregada com suas alterações. Revise e salve novamente." : "Versão atual carregada.");
  }

  const required = new Set([...publicationFields(fields, selectedCategory), "price"]);
  const label = (name: Field) => names[name] + (required.has(name) ? " *" : "");
  const slugHint = "O slug é o trecho final do endereço público. Exemplo: /veiculos/meu-veiculo/. Use letras minúsculas, números e hífens.";
  const input = (name: Field, numeric = false) => <div className="field"><label htmlFor={`vehicle-${name}`}>{label(name)}</label>
    <input id={`vehicle-${name}`} className="input" inputMode={name === "price" ? "decimal" : numeric ? "numeric" : undefined}
      placeholder={name === "price" ? "0,00" : undefined}
      maxLength={numeric ? String(limits()[name]?.[1] ?? "").length : textLimits[name]}
      {...register(name, {
        onChange: numeric ? (event) => setValue(name, String(event.target.value).replace(/\D/g, ""), { shouldDirty: true }) : undefined,
        onBlur: name === "price" ? () => {
          try {
            setValue("price", formatPrice(parsePrice(getValues("price")), false), { shouldDirty: true });
            form.clearErrors("price");
          } catch (error) {
            fieldError("price", error instanceof Error ? error.message : "Informe um preço válido.");
          }
        } : undefined,
      })} aria-invalid={Boolean(errors[name])}
      aria-describedby={[errors[name] && `error-${name}`, name === "slug" && "help-slug", name === "price" && "help-price", name === "stockCode" && "help-stock"].filter(Boolean).join(" ") || undefined}
      readOnly={(name === "stockCode" && !!entry) || (name === "slug" && !!baseline?.publishedAt)} />
    {name === "stockCode" && <small id="help-stock" className="stock-hint">Identificador interno gerado ao escolher marca e modelo.</small>}
    {name === "slug" && <small id="help-slug" className="stock-hint">{slugHint}</small>}
    {name === "price" && <small id="help-price" className="stock-hint">Digite em reais, por exemplo 89900 ou 89.900,50. O valor é formatado ao sair do campo.</small>}
    {errors[name] && <small id={`error-${name}`} className="stock-field-error">{errors[name]?.message}</small>}</div>;
  const select = (name: Field, options: [string, string][]) => <div className="field"><label htmlFor={`vehicle-${name}`}>{label(name)}</label>
    <select id={`vehicle-${name}`} {...register(name)} aria-invalid={Boolean(errors[name])} aria-describedby={errors[name] ? `error-${name}` : undefined}><option value="">Selecione</option>
      {options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
    {errors[name] && <small id={`error-${name}`} className="stock-field-error">{errors[name]?.message}</small>}</div>;
  const latestYear = new Date().getUTCFullYear() + 2;
  const yearOptions: [string, string][] = Array.from({ length: latestYear - 1886 + 1 }, (_, index) => {
    const year = String(latestYear - index);
    return [year, year];
  });
  const editableChoice = (name: "color" | "bodyType", options: string[]) => {
    const current = fields[name];
    const matched = options.find((option) => option.toLocaleLowerCase("pt-BR") === current.toLocaleLowerCase("pt-BR"));
    const custom = customFields[name] || (Boolean(current) && !matched);
    const hintId = name === "bodyType" ? "help-body" : undefined;
    const errorId = errors[name] ? `error-${name}` : undefined;
    const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;
    return <div className="field">
      <label htmlFor={`vehicle-${name}`}>{label(name)}</label>
      <select id={`vehicle-${name}`} name={custom ? undefined : name} value={custom ? customOption : matched ?? ""}
        aria-invalid={Boolean(errors[name])} aria-describedby={describedBy} onChange={(event) => {
          const value = event.target.value;
          setCustomFields((previous) => ({ ...previous, [name]: value === customOption }));
          set(name, value === customOption ? "" : value);
          form.clearErrors(name);
        }}>
        <option value="">Selecione</option>
        {options.map((option) => <option key={option} value={option}>{option}</option>)}
        <option value={customOption}>Outro</option>
      </select>
      {custom && <label className="field">{name === "color" ? "Informe a cor" : "Informe o tipo de carroceria"}
        <input className="input" name={name} value={current} maxLength={textLimits[name]} aria-invalid={Boolean(errors[name])}
          aria-describedby={describedBy} onChange={(event) => set(name, event.target.value)} />
      </label>}
      {hintId && <small id={hintId} className="stock-hint">Exemplos: sedã, hatch e perua. Os tipos da lista podem ser usados no filtro do site. Não informe o chassi.</small>}
      {errorId && <small id={errorId} className="stock-field-error">{errors[name]?.message}</small>}
    </div>;
  };
  const section = (id: string, title: string, children: ReactNode) => <fieldset id={id} className="stock-section automotive-form-target"><legend>{title}</legend>
    <div className="stock-fields">{children}</div></fieldset>;
  let price: number | null = null;
  try { price = parsePrice(fields.price); } catch { /* Display the invalid price in readiness. */ }
  const missing = blockers({ ...fields, price, coverId: baseline?.coverId }, selectedCategory);
  const exit = source ? `${base}/${source.id}` : allowed("vehicles.read") ? base : "/automotive";
  const editCatalog = allowed("catalog.manage") && allowed("catalog.read");

  return <div className="stock-page">
    <header className="stock-header"><div><h1>{entry ? "Editar veículo" : duplicateFrom ? "Duplicar veículo" : "Novo veículo"}</h1>
      <p>Os campos com * são obrigatórios para publicar. Você pode salvar um rascunho e completar depois.</p>
      {duplicateFrom && <p>Revise os dados copiados antes de salvar. Cadastre as fotos e os links do novo veículo depois.</p>}</div></header>
    <nav className="automotive-sections automotive-form-nav" aria-label="Seções do cadastro">
      {[["identificacao", "Identificação"], ["especificacoes", "Especificações"], ["comercial", "Comercial"], ["equipamentos", "Equipamentos"], ["descricao", "Descrição"], ["privado", "Privado"], ["publicacao", "Publicação"], ["fotos", "Fotos e vídeos"]].map(([id, title]) =>
        <a key={id} href={"#" + id}>{title}</a>)}
    </nav>
    {notice && <p className="loading" role="status">{notice}</p>}
    {categories.isError && <Problem error={categories.error} retry={() => void categories.refetch()} />}
    {baseline?.archivedAt && <p className="error" role="alert">O veículo foi arquivado e não pode mais ser editado.</p>}
    <form ref={formElement} onSubmit={handleSubmit(submit)} noValidate>
      <fieldset className="stock-form-body" disabled={mutation.isPending || Boolean(baseline?.archivedAt)}>
        {section("identificacao", "Identificação", <>
          <div className="field"><label htmlFor="vehicle-category">{label("category")}</label><select id="vehicle-category" name="category" value={fields.category} onChange={(event) => changeCategory(event.target.value)}>
            <option value="">Selecione</option>{categories.data?.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}</select>
            {errors.category && <small className="stock-field-error">{errors.category.message}</small>}</div>
          <div data-stock-field="brandId"><Picker kind="brands" label={label("brandId")} value={fields.brandId}
            selection={brand?.id === fields.brandId ? brand : undefined} onChange={changeBrand} />
            {errors.brandId && <small className="stock-field-error">{errors.brandId.message}</small>}
            {editCatalog && <Button onClick={() => setInline("brands")}>Cadastrar marca</Button>}</div>
          <div data-stock-field="modelId"><Picker key={`${fields.brandId}/${fields.category}`} kind="models" label={label("modelId")}
            value={fields.modelId} selection={model?.id === fields.modelId ? model : undefined} brandId={fields.brandId}
            category={fields.category} disabled={!fields.brandId || !fields.category} onChange={changeModel} />
            {errors.modelId && <small className="stock-field-error">{errors.modelId.message}</small>}
            {editCatalog && <Button disabled={!fields.brandId || !fields.category} onClick={() => setInline("models")}>Cadastrar modelo</Button>}</div>
          {input("version")}{input("stockCode")}{input("slug")}
        </>)}
        {section("especificacoes", "Especificações", <>
          {select("manufactureYear", yearOptions)}{select("modelYear", yearOptions)}{input("mileage", true)}{editableChoice("color", colors)}
          {select("fuel", Object.entries(fuels))}{select("transmission", Object.entries(transmissions))}{input("engine")}
          {(fields.category === "car" || selectedCategory?.requiresBody || fields.bodyType) && editableChoice("bodyType", bodyTypes)}
          {(fields.category === "car" || fields.doors) && input("doors", true)}
          {(fields.category === "motorcycle" || selectedCategory?.requiresDisplacement || fields.displacementCc) && <>
            {input("displacementCc", true)}
            {fields.fuel === "electric" && <p className="stock-hint">Cilindrada é opcional para motocicletas elétricas.</p>}
          </>}
        </>)}
        {section("comercial", "Comercial", <>
          {input("price")}<label className="stock-check"><input type="checkbox" {...register("featured")} /> Destacar na página inicial</label>
          <p>Situação atual: {statuses[baseline?.status ?? "available"]}. As transições ficam na ficha do veículo.</p>
        </>)}
        {section("equipamentos", "Equipamentos", <div className="stock-wide">
          <Picker key={fields.category} kind="features" label="Equipamento" value="" category={fields.category}
            disabled={fields.featureIds.length >= 50} onChange={addFeature} />
          <ul className="stock-selection">{fields.featureIds.map((id, index) => <li key={id}>
            <span>{featureLabels[id] ?? `Equipamento selecionado ${index + 1}`}</span>
            <Button aria-label={`Remover ${featureLabels[id] ?? "equipamento"}`} onClick={() => set("featureIds", fields.featureIds.filter((item) => item !== id))}>Remover</Button>
          </li>)}</ul>
          <p>{fields.featureIds.length} de 50 equipamentos selecionados.</p>
          {editCatalog && <Button onClick={() => setInline("features")}>Cadastrar equipamento</Button>}
        </div>)}
        {section("descricao", "Descrição", <label className="field stock-wide">{label("description")}
          <textarea className="input" rows={4} maxLength={6000} {...register("description")}
            aria-invalid={Boolean(errors.description)} aria-describedby={errors.description ? "error-description" : undefined} />
          {errors.description && <small id="error-description" className="stock-field-error">{errors.description.message}</small>}</label>)}
        {section("privado", "Privado", <>{input("licensePlate")}<p className="stock-hint">A placa fica apenas no painel.</p></>)}
        {section("publicacao", "Publicação", <div className="stock-wide"><p>O site mostra identificação, fotos, preço, situação, descrição, especificações e equipamentos. Código de estoque e placa são internos. O tipo de carroceria da lista serve para filtrar o catálogo.</p><p>Situação: {publications[baseline?.publication ?? "draft"]}.</p>
          {missing.length ? <><p><strong>Faltam {missing.length} requisitos para publicar</strong></p><ul className="stock-missing">{missing.map((field) => <li key={field}>{field}</li>)}</ul></>
            : <p>Tudo preenchido. Salve as alterações e publique na ficha do veículo.</p>}</div>)}
      </fieldset>
      {summary && <p className="error" role="alert" tabIndex={-1} data-form-summary>{summary}</p>}
      {mutation.isError && !conflict && <Problem error={mutation.error} />}
      {conflict && <section ref={conflictRegion} className="stock-conflict" role="alert" tabIndex={-1}>
        <h2>Outra operação alterou este veículo</h2><p>Suas alterações continuam aqui. Compare as revisões e escolha como continuar.</p>
        {latest.isPending && <Loading>Buscando a versão atual…</Loading>}
        {latest.isError && <Problem error={latest.error} retry={() => void latest.refetch()} />}
        {latest.data && <><p>Versão editada {baseline?.revision} • versão atual {latest.data.revision}.</p>
          <dl className="stock-facts">{keys.filter((name) => dirtyFields[name] && values(latest.data)[name] !== values(baseline)[name]).map((name) =>
            <div key={name}><dt>{names[name]} na versão atual</dt><dd>{(name === "brandId" ? latest.data.brand : name === "modelId" ? latest.data.model : values(latest.data)[name]) || "—"}</dd></div>)}</dl>
          <div className="stock-actions"><Button onClick={() => reconcile(false)}>Descartar alterações e recarregar</Button>
            {!latest.data.archivedAt && <Button onClick={() => reconcile(true)}>Manter minhas alterações para revisar</Button>}</div></>}
      </section>}
      <div className="stock-actions stock-form-footer"><Link className="button" to={exit}>Cancelar</Link>
        <Button type="submit" className="primary" disabled={mutation.isPending || conflict || Boolean(baseline?.archivedAt)}>
          {mutation.isPending ? "Salvando…" : entry ? "Salvar alterações" : "Salvar rascunho"}</Button></div>
    </form>
    <div id="fotos" className="automotive-form-target">
    {entry ? <Suspense fallback={<Loading>Carregando galeria…</Loading>}>
      <VehicleGallery vehicle={entry} onRevision={(previous, result) => {
        setBaseline((current) => current?.revision === previous && result.revision === previous + 1
          ? { ...current, revision: result.revision, coverId: result.items.find((item) => item.cover)?.id ?? null }
          : current);
      }} />
    </Suspense> : <section className="stock-section"><h2>Fotos e vídeos</h2><p>Salve o rascunho para adicionar mídia.</p></section>}
    {entry && (allowed("videos.read") || allowed("videos.manage")) &&
      <Link className="button" to={`${base}/${entry.id}#videos`}>Ver vídeos na ficha do veículo</Link>}
    </div>
    {editCatalog && inline && <EntryDialog kind={inline} startBrand={fields.brandId} startCategory={fields.category}
      close={() => setInline(null)} saved={(entry) => {
        if (inline === "brands") changeBrand(entry);
        if (inline === "models" && entry.brandId === fields.brandId && entry.categories?.includes(fields.category)) changeModel(entry);
        if (inline === "features" && (!entry.category || entry.category === fields.category)) addFeature(entry);
        setInline(null); setNotice("Catálogo atualizado. Os dados do veículo foram preservados.");
      }} />}
    {blocker.state === "blocked" && <Modal title="Alterações em aberto" close={() => blocker.reset()}>
      <p>Ao sair agora, você perderá as alterações ainda não salvas.</p>
      <div className="stock-actions"><Button onClick={() => blocker.reset()}>Continuar editando</Button>
        <Button className="primary" onClick={() => blocker.proceed()}>Sair sem salvar</Button></div>
    </Modal>}
  </div>;
}
