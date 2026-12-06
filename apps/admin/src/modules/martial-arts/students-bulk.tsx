import { useEffect, useState } from "react";
import { z } from "zod";
import { FormDialog } from "./school-ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { buildSafeCsv, parseMoneyCents } from "./student-import-data";

const optionsSchema = z.object({
  modalities: z.array(z.object({ id: z.string(), slug: z.string(), name: z.string() })),
  classes: z.array(z.object({ id: z.string(), name: z.string(), disciplineId: z.string(), capacity: z.number().nullable() })),
  graduations: z.array(z.object({ id: z.string(), name: z.string(), disciplineId: z.string(), displayOrder: z.number() })),
  plans: z.array(z.object({ id: z.string(), name: z.string(), priceCents: z.string(), intervalMonths: z.number(), disciplineIds: z.array(z.string()) })),
});
const bulkPreviewSchema = z.object({ operation: z.enum(["modality", "class", "plan"]), total: z.number(), eligible: z.number(), conflicts: z.number(), rows: z.array(z.object({ studentId: z.string(), fullName: z.string(), ready: z.boolean(), reason: z.string().nullable() })) });
const exportPreviewSchema = z.object({ fields: z.array(z.string()), rows: z.array(z.record(z.string(), z.unknown())) });
const exportFields = [
  ["fullName", "Nome completo"], ["preferredName", "Nome preferido"], ["dateOfBirth", "Nascimento"],
  ["phone", "Telefone"], ["email", "E-mail"], ["address", "Endereço"],
  ["externalStudentIdentifier", "Identificador externo"], ["enrollmentDate", "Data de ingresso"],
  ["status", "Situação"], ["modalities", "Modalidades"], ["classes", "Turmas"], ["graduations", "Graduações atuais"],
] as const;
type ExportField = typeof exportFields[number][0];
type Operation = "modality" | "class" | "plan" | "export";

export function StudentBulkActions({ org, user, studentIds, onCompleted }: {
  org: Organization; user: Identity; studentIds: string[]; onCompleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [operation, setOperation] = useState<Operation>(() => org.permissions.includes("martial_arts.enrollments.manage") ? "modality" : org.permissions.includes("martial_arts.classes.manage") ? "class" : org.permissions.includes("martial_arts.charges.manage") ? "plan" : "export");
  const [disciplineId, setDisciplineId] = useState("");
  const [classId, setClassId] = useState("");
  const [planId, setPlanId] = useState("");
  const [startDate, setStartDate] = useState("");
  const [dueDay, setDueDay] = useState("");
  const [planPrice, setPlanPrice] = useState("");
  const [fields, setFields] = useState<ExportField[]>([]);
  const [review, setReview] = useState<z.infer<typeof bulkPreviewSchema> | z.infer<typeof exportPreviewSchema> | null>(null);
  const [included, setIncluded] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(null);
  const root = `/admin/martial-arts/${org.id}/students`;
  const [optionData, setOptionData] = useState<z.infer<typeof optionsSchema> | null>(null);
  useEffect(() => {
    let active = true;
    void adminRequest(`${root}/import/options`).then((response) => response.json()).then((data) => { if (active) setOptionData(optionsSchema.parse(data)); }).catch(() => { if (active) setOptionData({ modalities: [], classes: [], graduations: [], plans: [] }); });
    return () => { active = false; };
  }, [root]);

  const permission = (key: string) => org.permissions.includes(`martial_arts.${key}`);
  const selectedPlan = optionData?.plans.find((plan) => plan.id === planId);
  const selectedDiscipline = operation === "modality" ? disciplineId : optionData?.classes.find((item) => item.id === classId)?.disciplineId;
  const visibleClasses = optionData?.classes.filter((item) => !selectedDiscipline || item.disciplineId === selectedDiscipline) ?? [];
  const previewRows = review && "rows" in review && Array.isArray(review.rows) ? review.rows : [];
  const exportMode = operation === "export";

  const resetReview = () => { setReview(null); setIncluded([]); setBatchId(null); setMessage(""); };
  const setMode = (value: Operation) => { setOperation(value); resetReview(); };
  const headers = fields.map((key) => exportFields.find(([field]) => field === key)?.[1] ?? key);

  const requestBody = () => {
    if (operation === "modality") return { operation, studentIds, disciplineId, startDate, classId: classId || null };
    if (operation === "class") return { operation, studentIds, classId };
    if (operation === "plan") {
      const cents = planPrice.trim() ? parseMoneyCents(planPrice) : null;
      if (planPrice.trim() && cents === null) throw new Error("Informe um valor em reais válido, por exemplo 180,00.");
      return { operation, studentIds, planId, agreedCents: cents, startsOn: startDate, endsOn: null, dueDay: Number(dueDay) };
    }
    throw new Error("Selecione uma operação.");
  };

  const preview = async () => {
    setBusy(true); setMessage(""); setReview(null); setIncluded([]); setBatchId(crypto.randomUUID());
    try {
      if (exportMode) {
        if (!fields.length) throw new Error("Selecione pelo menos um campo para exportar.");
        const response = await adminRequest(`${root}/export/preview`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify({ studentIds, fields }) });
        const data = exportPreviewSchema.parse(await response.json()); setReview(data); setIncluded(studentIds);
      } else {
        if (operation === "modality" && (!disciplineId || !startDate)) throw new Error("Selecione a modalidade e a data de início.");
        if (operation === "class" && !classId) throw new Error("Selecione uma turma existente.");
        if (operation === "plan" && (!planId || !startDate || !dueDay || Number(dueDay) < 1 || Number(dueDay) > 28)) throw new Error("Selecione o plano, o início da vigência e um dia de vencimento entre 1 e 28.");
        const response = await adminRequest(`${root}/bulk/preview`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify(requestBody()) });
        const data = bulkPreviewSchema.parse(await response.json()); setReview(data); setIncluded(data.rows.filter((row) => row.ready).map((row) => row.studentId));
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível preparar a prévia."); }
    finally { setBusy(false); }
  };

  const confirm = async () => {
    setBusy(true); setMessage("");
    try {
      if (exportMode) {
        const response = await adminRequest(`${root}/export`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify({ batchId: batchId ?? crypto.randomUUID(), studentIds, fields }) });
        const data = exportPreviewSchema.parse(await response.json());
        const csv = buildSafeCsv(headers, data.rows.map((row) => fields.map((field) => row[field] ?? "")));
        downloadCsv(csv, `alunos-selecionados-${new Date().toISOString().slice(0, 10)}.csv`);
        setMessage("Arquivo CSV gerado com os campos selecionados.");
      } else {
        if (!included.length) throw new Error("Marque ao menos um aluno elegível.");
        const body = { ...requestBody(), batchId: batchId ?? crypto.randomUUID(), studentIds: included };
        const response = await adminRequest(`${root}/bulk/execute`, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf }, body: JSON.stringify(body) });
        const result = await response.json() as { rows?: Array<{ status: string }> };
        const applied = result.rows?.filter((row) => row.status === "applied").length ?? 0;
        const failed = result.rows?.filter((row) => row.status === "failed").length ?? 0;
        setMessage(`${applied} operação(ões) aplicada(s)${failed ? `; ${failed} precisam de revisão` : ""}. Nenhuma cobrança foi gerada.`);
        if (applied) onCompleted();
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Não foi possível concluir a operação."); }
    finally { setBusy(false); }
  };

  const toggleField = (field: ExportField, checked: boolean) => setFields((current) => checked ? [...current, field] : current.filter((value) => value !== field));
  const toggleIncluded = (id: string, checked: boolean) => setIncluded((current) => checked ? [...new Set([...current, id])] : current.filter((value) => value !== id));

  return <FormDialog title={`Operações em lote (${studentIds.length})`} control={{ open, onChange: (value) => { setOpen(value); if (!value) resetReview(); } }}>
    <div className="stock-form">
      <p>Prévia obrigatória. Conflitos são mostrados antes de qualquer alteração.</p>
      <label>Operação<select value={operation} onChange={(event) => setMode(event.target.value as Operation)}>
        {permission("enrollments.manage") && <option value="modality">Atribuir modalidade</option>}
        {permission("classes.manage") && <option value="class">Atribuir turma existente</option>}
        {permission("charges.manage") && <option value="plan">Atribuir plano existente</option>}
        <option value="export">Exportar campos selecionados</option>
      </select></label>
      {!exportMode && operation === "modality" && <>
        <label>Modalidade *<select required value={disciplineId} onChange={(event) => { setDisciplineId(event.target.value); setClassId(""); resetReview(); }}><option value="">Selecione</option>{optionData?.modalities.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Data de início da matrícula *<input required type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); resetReview(); }}/></label>
        {permission("classes.manage") && <label>Turma existente (opcional)<select value={classId} onChange={(event) => { setClassId(event.target.value); resetReview(); }}><option value="">Sem turma</option>{visibleClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      </>}
      {!exportMode && operation === "class" && <label>Turma existente *<select required value={classId} onChange={(event) => { setClassId(event.target.value); resetReview(); }}><option value="">Selecione</option>{optionData?.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
      {!exportMode && operation === "plan" && <>
        <label>Plano financeiro existente *<select required value={planId} onChange={(event) => { setPlanId(event.target.value); resetReview(); }}><option value="">Selecione</option>{optionData?.plans.map((item) => <option key={item.id} value={item.id}>{item.name} · R$ {(Number(item.priceCents) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</option>)}</select></label>
        <label>Valor acordado individual (R$)<input inputMode="decimal" placeholder={selectedPlan ? `Padrão do plano: ${(Number(selectedPlan.priceCents) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}` : "Opcional"} value={planPrice} onChange={(event) => { setPlanPrice(event.target.value); resetReview(); }}/></label>
        <label>Início da vigência *<input required type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); resetReview(); }}/></label>
        <label>Dia de vencimento *<input required type="number" min={1} max={28} value={dueDay} onChange={(event) => { setDueDay(event.target.value); resetReview(); }}/></label>
        <p>Associar plano não emite cobranças nem altera acordos existentes.</p>
      </>}
      {exportMode && <fieldset><legend>Campos autorizados para exportação</legend>{exportFields.map(([field, label]) => <label key={field}><input type="checkbox" checked={fields.includes(field)} onChange={(event) => { toggleField(field, event.target.checked); resetReview(); }}/> {label}</label>)}<p>Dados de saúde, credenciais e informações não selecionadas não entram no CSV.</p></fieldset>}
      <div className="stock-actions"><button type="button" className="button" disabled={busy || studentIds.length > 50} onClick={() => void preview()}>{busy ? "Preparando…" : "Pré-visualizar"}</button></div>
      {review && !exportMode && "eligible" in review && <>
        <h3>Prévia: {review.eligible} elegível(is), {review.conflicts} conflito(s)</h3>
        <div className="school-table-scroll"><table className="stock-table"><thead><tr><th>Incluir</th><th>Aluno</th><th>Resultado</th></tr></thead><tbody>{review.rows.map((row) => <tr key={row.studentId}><td><input type="checkbox" aria-label={`Incluir ${row.fullName}`} disabled={!row.ready} checked={included.includes(row.studentId)} onChange={(event) => toggleIncluded(row.studentId, event.target.checked)}/></td><td>{row.fullName}</td><td>{row.ready ? "Elegível" : row.reason}</td></tr>)}</tbody></table></div>
        <p>Somente os alunos marcados serão processados. A API revalida turma, matrícula, capacidade e plano na confirmação.</p>
      </>}
      {review && exportMode && "fields" in review && <>
        <h3>Prévia da exportação</h3>
        <div className="school-table-scroll"><table className="stock-table"><thead><tr>{headers.map((header) => <th key={header}>{header}</th>)}</tr></thead><tbody>{review.rows.slice(0, 10).map((row, index) => <tr key={index}>{fields.map((field) => <td key={field}>{String(row[field] ?? "—")}</td>)}</tr>)}</tbody></table></div>
        {review.rows.length > 10 && <p>Mostrando 10 de {review.rows.length} alunos selecionados.</p>}
        <p>O CSV será criado neste navegador. Células iniciadas por fórmulas são neutralizadas.</p>
      </>}
      {review && <div className="stock-actions"><button type="button" className="button" disabled={busy || (!exportMode && included.length === 0)} onClick={() => void confirm()}>{busy ? "Processando…" : exportMode ? "Confirmar e baixar CSV" : `Confirmar operação em ${included.length} aluno(s)`}</button></div>}
      <p role="status" aria-live="polite">{message}</p>
    </div>
  </FormDialog>;
}

function downloadCsv(contents: string, filename: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url; anchor.download = filename; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}
