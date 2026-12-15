import { useStudentSearch } from "./student-search";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Feedback, Loading, PageHeading } from "../../components/ui";
import { adminRequest, type Identity, type Organization } from "../../lib/auth-api";
import { SchoolBack, SchoolTable } from "./school-ui";
import { buildSafeCsv, cellText, fieldLabels, importFields, normalizeBrazilianPhone, normalizeHeader, normalizeStudentStatus, parseDateCell, parseMoneyCents, suggestField, type ImportCell, type StudentImportField } from "./student-import-data";
import { MAX_IMPORT_ROWS, parseStudentImportFile, type ImportFileData, type ParsedWorksheet } from "./student-import-file";
import { agreementOptionsSchema } from "./agreement-creator";

const optionsSchema = z.object({
  modalities: z.array(z.object({ id: z.string(), slug: z.string(), name: z.string() })),
  classes: z.array(z.object({ id: z.string(), name: z.string(), disciplineId: z.string(), capacity: z.number().nullable() })),
  graduations: z.array(z.object({ id: z.string(), name: z.string(), disciplineId: z.string(), displayOrder: z.number() })),
  plans: z.array(z.object({ id: z.string(), name: z.string(), priceCents: z.string(), intervalMonths: z.number(), disciplineIds: z.array(z.string()) })),
  membershipPlans: agreementOptionsSchema.shape.plans,
  membershipSlots: agreementOptionsSchema.shape.slots,
});
const candidateSchema = z.object({
  id: z.string(), fullName: z.string(), preferredName: z.string().nullable(), dateOfBirth: z.string(), phone: z.string().nullable(),
  email: z.string().nullable(), address: z.string().nullable(), externalStudentIdentifier: z.string().nullable(),
  enrollmentDate: z.string().nullable(), status: z.string(), revision: z.number(), reasons: z.array(z.string()),
});
const reviewRowSchema = z.object({ rowKey: z.string(), rowNumber: z.number(), status: z.enum(["ready", "possibleDuplicate", "existing", "invalid"]), issues: z.array(z.string()), candidates: z.array(candidateSchema), candidatesTruncated: z.boolean(), duplicateRows: z.array(z.number()) });
const reviewResponseSchema = z.object({ rows: z.array(reviewRowSchema), reviewedAt: z.string() });
const confirmResponseSchema = z.object({ batchId: z.string(), rows: z.array(z.object({ rowNumber: z.number(), status: z.enum(["created", "updated", "skipped", "failed"]), issue: z.string().nullable() })), summary: z.object({ total: z.number(), created: z.number(), updated: z.number(), skipped: z.number(), failed: z.number() }) });
const updateFieldLabels: Record<string, string> = {
  fullName: "Nome completo", preferredName: "Nome preferido", dateOfBirth: "Nascimento", phone: "Telefone", email: "E-mail",
  address: "Endereço", externalStudentIdentifier: "Identificador externo", enrollmentDate: "Data de ingresso", status: "Situação",
};
const presetStoragePrefix = "school.student-import.presets.v1.";
type ImportOptions = z.infer<typeof optionsSchema>;
type AssociationWarning = "class" | "level" | "plan" | "enrollmentDate" | "graduationDate" | "planStartDate" | "dueDay" | "agreedCents";
type DraftAssociation = {
  disciplineId: string; enrollmentDate: string | null; classId: string | null; levelId: string | null; graduationDate: string | null;
  planId: string | null; agreedCents: string | null; planStartsOn: string | null; dueDay: number | null;
  warnings: Partial<Record<AssociationWarning, string>>;
};
type DraftGuardian = { name: string; phone: string | null; email: string | null; relationship: string; responsiblePayer: boolean };
type MembershipDraft = { planId: string; planRevision: number; agreedCents: number; priceOverrideReason: string | null; startsOn: string; dueDay: number; modalities: Array<{ disciplineId: string; weeklyLessons: number; slots: Array<{ weeklySessionId: string; classRevision: number }> }> };
type DraftData = {
  fullName: string; preferredName: string | null; dateOfBirth: string | null; phone: string | null; email: string | null;
  address: string | null; externalStudentIdentifier: string | null; enrollmentDate: string | null;
  status: "active" | "inactive" | "suspended" | "former"; statusError: boolean;
  modalities: DraftAssociation[]; modalityError: boolean; guardian: DraftGuardian | null; guardianError: boolean;
  emailError: boolean; phoneError: boolean;
  membershipAgreement: MembershipDraft | null; membershipIssue: string;
};
type DraftRow = {
  rowKey: string; rowNumber: number; source: ImportCell[]; included: boolean; data: DraftData;
  serverReview: z.infer<typeof reviewRowSchema> | null; localDuplicates: number[];
  action: "create" | "update" | "skip"; existingStudentId: string | null; updateFields: string[]; allowPotentialDuplicate: boolean; importIssue?: string | null;
};
type Preset = { name: string; columns: Record<string, string>; aliases: Record<string, string> };
type ResultSummary = { batchId: string; created: number; updated: number; skipped: number; failed: number; rows: Array<{ rowNumber: number; status: string; issue: string | null }> };

export function StudentImportPage({ org, user }: { org: Organization; user: Identity }) {
  const navigate = useNavigate();
  const root = `/admin/martial-arts/${org.id}/students`;
  const [options, setOptions] = useState<ImportOptions | null>(null);
  const [optionsError, setOptionsError] = useState("");
  const [fileData, setFileData] = useState<ImportFileData | null>(null);
  const [sheetIndex, setSheetIndex] = useState(0);
  const [headerRow, setHeaderRow] = useState(1);
  const [rangeStart, setRangeStart] = useState(2);
  const [rangeEnd, setRangeEnd] = useState(2);
  const [mapping, setMapping] = useState<Partial<Record<StudentImportField, number>>>({});
  const [defaultModalities, setDefaultModalities] = useState<string[]>([]);
  const [aliases, setAliases] = useState<Record<string, string>>({});
  const [defaultEnrollmentDate, setDefaultEnrollmentDate] = useState("");
  const [defaultPlanStart, setDefaultPlanStart] = useState("");
  const [defaultDueDay, setDefaultDueDay] = useState("");
  const [drafts, setDrafts] = useState<DraftRow[]>([]);
  const [presets, setPresets] = useState<Record<string, Preset>>({});
  const [presetName, setPresetName] = useState("");
  const [selectedPreset, setSelectedPreset] = useState("");
  const [step, setStep] = useState(0);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [batchId, setBatchId] = useState<string | null>(null);
  const [result, setResult] = useState<ResultSummary | null>(null);
  const [resultFile, setResultFile] = useState("");
  const [rowPage, setRowPage] = useState(1);
  const [openRows, setOpenRows] = useState<string[]>([]);
  const sheet = fileData?.sheets[sheetIndex] ?? null;
  const headers = useMemo(() => headerEntries(sheet?.rows[headerRow - 1] ?? []), [sheet, headerRow]);
  const visibleRows = drafts.slice((rowPage - 1) * 25, rowPage * 25);
  const selectedDrafts = drafts.filter((row) => row.included);
  const locallyValid = selectedDrafts.filter((row) => rowErrors(row).length === 0);
  const unresolved = selectedDrafts.filter((row) => rowErrors(row).length > 0);
  const serverInvalid = selectedDrafts.filter((row) => row.serverReview?.status === "invalid");
  const selectedForCreate = selectedDrafts.filter((row) => row.action === "create" && rowErrors(row).length === 0 && row.serverReview?.status !== "invalid");
  const selectedForUpdate = selectedDrafts.filter((row) => row.action === "update" && rowErrors(row).length === 0 && row.serverReview?.status !== "invalid");
  const skipCount = selectedDrafts.length - selectedForCreate.length - selectedForUpdate.length;

  useEffect(() => {
    let active = true;
    void adminRequest(`${root}/import/options`).then((response) => response.json()).then((value) => {
      if (!active) return;
      const data = optionsSchema.parse(value);
      setOptions(data);
      setAliases(Object.fromEntries(data.modalities.map((item) => [item.id, `${item.name}; ${item.slug}`])));
    }).catch(() => { if (active) setOptionsError("Modalidades e associações indisponíveis para este usuário."); });
    try { setPresets(readPresets(org.id)); } catch { setPresets({}); }
    return () => { active = false; };
  }, [org.id, root]);

  const chooseFile = async (file: File | undefined) => {
    setNotice(""); setFileData(null); setDrafts([]); setResult(null); setBatchId(null); setResultFile("");
    if (!file) return;
    setBusy(true);
    try {
      const parsed = await parseStudentImportFile(file);
      setFileData(parsed); setSheetIndex(0); setHeaderRow(1); setRangeStart(2); setRangeEnd(parsed.sheets[0]?.rows.length ?? 2);
      setMapping({}); setStep(0);
      setNotice(`${parsed.sheets.length} aba(s) disponíveis. O arquivo foi lido somente neste navegador.`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Não foi possível ler o arquivo."); }
    finally { setBusy(false); }
  };

  const changeSheet = (index: number) => {
    setSheetIndex(index); setHeaderRow(1); setRangeStart(2); setRangeEnd(fileData?.sheets[index]?.rows.length ?? 2);
    setMapping({}); setDrafts([]); setNotice("");
  };

  const suggestMappings = () => {
    const suggested: Partial<Record<StudentImportField, number>> = {};
    const used = new Set<number>();
    for (const entry of headers) {
      const field = suggestField(entry.title);
      if (field && suggested[field] === undefined && !used.has(entry.index)) { suggested[field] = entry.index; used.add(entry.index); }
    }
    setMapping(suggested); setNotice("Sugestões preenchidas. Confira os campos antes de continuar.");
  };

  const buildDrafts = () => {
    if (!sheet || !options) return;
    const dataRows: DraftRow[] = [];
    const first = Math.max(headerRow + 1, rangeStart);
    const last = Math.min(rangeEnd, sheet.rows.length, first + MAX_IMPORT_ROWS - 1);
    for (let rowNumber = first; rowNumber <= last; rowNumber += 1) {
      const source = sheet.rows[rowNumber - 1] ?? [];
      if (source.every((cell) => !cellText(cell))) continue;
      const get = (field: StudentImportField) => mapping[field] === undefined ? null : source[mapping[field] as number] ?? null;
      const name = cellText(get("fullName"));
      const rawBirthDate = get("dateOfBirth");
      const phoneRaw = cellText(get("phone"));
      const emailRaw = cellText(get("email"));
      const rawStatus = cellText(get("status"));
      const parsedStatus = normalizeStudentStatus(rawStatus);
      const rawStudentEnrollment = parseDateCell(get("enrollmentDate"));
      const modalityRaw = cellText(get("modality"));
      const modalityMatch = resolveModalities(modalityRaw, options.modalities, aliases, defaultModalities);
      const assocIds = modalityMatch.ids;
      const studentData: DraftData = {
        fullName: name,
        preferredName: nullableText(get("preferredName")),
        dateOfBirth: parseDateCell(rawBirthDate),
        phone: phoneRaw ? normalizeBrazilianPhone(phoneRaw) ?? phoneRaw : null,
        email: emailRaw || null,
        address: nullableText(get("address")),
        externalStudentIdentifier: nullableText(get("externalStudentIdentifier")),
        enrollmentDate: rawStudentEnrollment,
        status: parsedStatus ?? "active",
        statusError: Boolean(rawStatus && !parsedStatus),
        modalities: [],
        modalityError: modalityMatch.unknown,
        guardian: null,
        guardianError: false,
        emailError: Boolean(emailRaw && !validEmail(emailRaw)),
        phoneError: Boolean(phoneRaw && !normalizeBrazilianPhone(phoneRaw)),
        membershipAgreement: null,
        membershipIssue: "",
      };
      const membershipName = cellText(get("membershipPlan"));
      const associationValue = (field: StudentImportField) => membershipName && ["agreedMonthlyPrice", "planStartDate", "dueDay"].includes(field) ? null : get(field);
      for (const disciplineId of assocIds) studentData.modalities.push(buildAssociation(source, disciplineId, associationValue, options, rawStudentEnrollment, defaultEnrollmentDate, membershipName ? "" : defaultPlanStart, membershipName ? "" : defaultDueDay));
      if (membershipName) {
        const matches = options.membershipPlans.filter((plan) => normalizeHeader(plan.name) === normalizeHeader(membershipName));
        if (matches.length !== 1) studentData.membershipIssue = "Plano de matrícula desconhecido ou ambíguo; selecione um plano existente.";
        else {
          const plan = matches[0];
          const price = cellText(get("agreedMonthlyPrice")) ? parseMoneyCents(get("agreedMonthlyPrice")) : String(plan.priceCents);
          const rawDays = cellText(get("contractedDays"));
          const rawLessons = cellText(get("weeklyLessons"));
          const selectedSlots = rawDays.split(/[;|\n]+/).map((part) => part.trim()).filter(Boolean).flatMap((part) => {
            const matches = options.membershipSlots.filter((slot) => normalizeHeader(`${slot.className} ${slot.weekday} ${slot.startsAt}`) === normalizeHeader(part));
            return matches.length === 1 ? matches : [];
          });
          studentData.membershipAgreement = { planId: plan.id, planRevision: plan.revision, agreedCents: Number(price ?? -1), priceOverrideReason: null,
            startsOn: parseDateCell(get("planStartDate")) || defaultPlanStart, dueDay: Number(cellText(get("dueDay")) || defaultDueDay),
            modalities: plan.modalities.map((item) => ({ disciplineId: item.disciplineId, weeklyLessons: item.weeklyLessons, slots: selectedSlots.filter((slot) => slot.disciplineId === item.disciplineId).map((slot) => ({ weeklySessionId: slot.weeklySessionId, classRevision: slot.classRevision })) })) };
          const expected = plan.modalities.reduce((sum, item) => sum + item.weeklyLessons, 0);
          if ((rawLessons && Number(rawLessons) !== expected) || (rawDays && selectedSlots.length !== rawDays.split(/[;|\n]+/).filter((part) => part.trim()).length)) studentData.membershipIssue = "Quantidade semanal ou horários da planilha precisam de revisão.";
        }
      } else if (cellText(get("weeklyLessons")) || cellText(get("contractedDays"))) studentData.membershipIssue = "Selecione um plano para os horários e aulas semanais informados.";
      const guardianName = cellText(get("guardianName"));
      const guardianPhoneRaw = cellText(get("guardianPhone"));
      const guardianEmail = cellText(get("guardianEmail"));
      const guardianRelationship = cellText(get("guardianRelationship"));
      const responsibleRaw = cellText(get("responsiblePayer"));
      const responsiblePayer = parseBoolean(responsibleRaw);
      const anyGuardian = Boolean(guardianName || guardianPhoneRaw || guardianEmail || guardianRelationship || responsiblePayer.value || responsiblePayer.invalid);
      if (guardianName) {
        studentData.guardian = {
          name: guardianName,
          phone: guardianPhoneRaw ? normalizeBrazilianPhone(guardianPhoneRaw) ?? guardianPhoneRaw : null,
          email: guardianEmail || null,
          relationship: guardianRelationship,
          responsiblePayer: responsiblePayer.value,
        };
      }
      studentData.guardianError = Boolean((anyGuardian && !guardianName) || (guardianName && (!guardianPhoneRaw || !normalizeBrazilianPhone(guardianPhoneRaw) || !guardianRelationship)) || (guardianEmail && !validEmail(guardianEmail)) || responsiblePayer.invalid);
      dataRows.push({
        rowKey: `sheet-${sheetIndex + 1}:row-${rowNumber}`, rowNumber, source,
        included: true, data: studentData, serverReview: null, localDuplicates: [],
        action: "create", existingStudentId: null, updateFields: [], allowPotentialDuplicate: false,
      });
    }
    addLocalDuplicates(dataRows);
    setDrafts(dataRows); setRowPage(1); setOpenRows([]); setStep(2); setNotice("");
  };

  const setRowIncluded = (key: string, included: boolean) => setDrafts((rows) => rows.map((row) => row.rowKey === key ? { ...row, included } : row));
  const updateData = (key: string, patch: Partial<DraftData>) => setDrafts((rows) => rows.map((row) => {
    if (row.rowKey !== key) return row;
    const data = { ...row.data, ...patch };
    if (patch.phone !== undefined) data.phoneError = Boolean(patch.phone && !normalizeBrazilianPhone(patch.phone));
    if (patch.email !== undefined) data.emailError = Boolean(patch.email && !validEmail(patch.email));
    if (patch.status !== undefined) data.statusError = false;
    if (patch.modalities !== undefined) data.modalityError = false;
    if (patch.guardian !== undefined) data.guardianError = false;
    return { ...row, data };
  }));
  const toggleModality = (row: DraftRow, id: string, checked: boolean) => {
    const current = row.data.modalities;
    const next = checked ? [...current, buildAssociation(row.source, id, (field) => mapping[field] === undefined ? null : row.source[mapping[field] as number] ?? null, options as ImportOptions, row.data.enrollmentDate, defaultEnrollmentDate, defaultPlanStart, defaultDueDay)] : current.filter((item) => item.disciplineId !== id);
    updateData(row.rowKey, { modalities: next, modalityError: false });
  };
  const updateAssociation = (rowKey: string, disciplineId: string, patch: Partial<DraftAssociation>, resolved?: AssociationWarning) => setDrafts((rows) => rows.map((row) => {
    if (row.rowKey !== rowKey) return row;
    return { ...row, data: { ...row.data, modalities: row.data.modalities.map((association) => {
      if (association.disciplineId !== disciplineId) return association;
      const warnings = { ...association.warnings };
      if (resolved) delete warnings[resolved];
      if (patch.classId !== undefined) delete warnings.class;
      if (patch.levelId !== undefined) delete warnings.level;
      if (patch.planId !== undefined) delete warnings.plan;
      return { ...association, ...patch, warnings };
    }) } };
  }));

  const validate = async () => {
    setBusy(true); setNotice("Validando no servidor…"); setProgress("");
    const selected = drafts.filter((row) => row.included);
    const valid = selected.filter((row) => rowErrors(row).length === 0);
    const reviews = new Map<string, z.infer<typeof reviewRowSchema>>();
    try {
      for (let index = 0; index < valid.length; index += 50) {
        const chunk = valid.slice(index, index + 50);
        const response = await adminRequest(`${root}/import/preview`, {
          method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
          body: JSON.stringify({ rows: chunk.map((row) => ({ rowKey: row.rowKey, rowNumber: row.rowNumber, record: toServerRecord(row.data) })) }),
        });
        const result = reviewResponseSchema.parse(await response.json());
        for (const item of result.rows) reviews.set(item.rowKey, item);
        setProgress(`Prévia de ${Math.min(index + chunk.length, valid.length)} de ${valid.length} linhas válidas.`);
      }
      setDrafts((rows) => rows.map((row) => {
        const serverReview = reviews.get(row.rowKey) ?? null;
        const action = serverReview?.status === "ready" ? "create" : "skip";
        return { ...row, serverReview, action, existingStudentId: null, updateFields: [], allowPotentialDuplicate: false };
      }));
      setStep(3); setNotice("Revise duplicidades e associações antes de confirmar.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Não foi possível validar os registros.");
    } finally { setBusy(false); }
  };

  const confirmImport = async () => {
    if (!fileData) return;
    const currentBatch = batchId ?? crypto.randomUUID();
    setBatchId(currentBatch); setBusy(true); setStep(4); setProgress("Preparando lote…"); setNotice("");
    const selected = drafts.filter((row) => row.included);
    const resultRows: ResultSummary["rows"] = [];
    let totals = { created: 0, updated: 0, skipped: 0, failed: 0 };
    try {
      for (let index = 0; index < selected.length; index += 50) {
        const chunk = selected.slice(index, index + 50);
        const finalChunk = index + chunk.length >= selected.length;
        setProgress(`Importando ${Math.min(index + chunk.length, selected.length)} de ${selected.length} linhas…`);
        const response = await adminRequest(`${root}/import/confirm`, {
          method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": user.csrf },
          body: JSON.stringify({ batchId: currentBatch, sourceFormat: fileData.format, finalize: finalChunk, rows: chunk.map((row) => confirmRow(row)) }),
        });
        const data = confirmResponseSchema.parse(await response.json());
        totals = { created: data.summary.created, updated: data.summary.updated, skipped: data.summary.skipped, failed: data.summary.failed };
        resultRows.push(...data.rows.map(({ rowNumber, status, issue }) => ({ rowNumber, status, issue })));
      }
      const finalRowsByNumber = new Map([...(result?.rows ?? []), ...resultRows].map((row) => [row.rowNumber, row]));
      const finalRows = [...finalRowsByNumber.values()].sort((left, right) => left.rowNumber - right.rowNumber);
      setResult({ batchId: currentBatch, ...totals, rows: finalRows });
      setResultFile(buildSafeCsv(["Linha", "Resultado", "Detalhe"], finalRows.map((row) => [row.rowNumber, statusLabel(row.status), row.issue ?? ""])));
      setProgress("");
      if (totals.failed > 0) {
        const failedRows = new Map(resultRows.filter((row) => row.status === "failed").map((row) => [row.rowNumber, row.issue]));
        setDrafts((rows) => rows.map((row) => ({ ...row, included: failedRows.has(row.rowNumber), importIssue: failedRows.get(row.rowNumber) ?? null })));
        setRowPage(1); setOpenRows([]); setStep(3);
        setNotice(`${totals.failed} linha(s) falharam. As demais foram registradas e serão excluídas de uma nova tentativa.`);
      } else {
        setFileData(null); setDrafts([]); setMapping({}); setOpenRows([]); setStep(5);
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "O lote foi interrompido. As linhas já confirmadas são idempotentes; você pode tentar novamente.");
      setProgress("Lote interrompido. Revise o erro e tente novamente; linhas já concluídas não serão repetidas.");
    } finally { setBusy(false); }
  };

  const downloadTemplate = () => {
    const headers = importFields.map((field) => fieldLabels[field]);
    const row = headers.map(() => "");
    row[importFields.indexOf("fullName")] = "EXEMPLO FICTÍCIO — REMOVER ANTES DE IMPORTAR";
    row[importFields.indexOf("dateOfBirth")] = "15/05/2010";
    downloadCsv(buildSafeCsv(headers, [row]), "modelo-opcional-importacao-alunos.csv");
  };

  const closeWizard = () => navigate("/martial-arts/students");
  const continueFromFile = () => {
    if (!sheet || rangeStart <= headerRow || rangeEnd < rangeStart || rangeEnd - rangeStart + 1 > MAX_IMPORT_ROWS) { setNotice("Confira a linha de cabeçalho e o intervalo de até 5.000 linhas."); return; }
    setMapping(suggestFromHeaders(headers)); setStep(1); setNotice("");
  };
  const setHeader = (value: number) => { setHeaderRow(value); if (rangeStart <= value) setRangeStart(value + 1); setMapping({}); };
  const setMappingField = (field: StudentImportField, value: string) => {
    setMapping((current) => {
      const next = { ...current };
      for (const [other, index] of Object.entries(next)) if (other !== field && String(index) === value) delete next[other as StudentImportField];
      if (value === "") delete next[field]; else next[field] = Number(value);
      return next;
    });
  };
  const saveMappingPreset = (name: string) => {
    const safeName = name.trim();
    if (!safeName) { setNotice("Informe um nome para o mapeamento."); return; }
    const columns: Record<string, string> = {};
    for (const [field, index] of Object.entries(mapping)) {
      const column = headers.find((item) => item.index === index);
      if (column) columns[field] = column.key;
    }
    const next = { ...presets, [safeName]: { name: safeName, columns, aliases } };
    setPresets(next); writePresets(org.id, next); setPresetName(""); setNotice("Mapeamento salvo neste navegador. Nenhuma linha foi armazenada.");
  };
  const applyMappingPreset = (name: string) => {
    const preset = presets[name]; if (!preset) return;
    const next: Partial<Record<StudentImportField, number>> = {};
    for (const [field, key] of Object.entries(preset.columns)) {
      const column = headers.find((item) => item.key === String(key));
      if (column && importFields.includes(field as StudentImportField)) next[field as StudentImportField] = column.index;
    }
    setMapping(next); setAliases(preset.aliases); setSelectedPreset(name); setNotice("Mapeamento carregado. Confira-o antes de continuar.");
  };

  if (optionsError) return <div className="stock-page"><SchoolBack to="/martial-arts/students">Voltar aos alunos</SchoolBack><Feedback title={optionsError} error/></div>;
  if (!options) return <div className="stock-page"><Loading>Carregando opções de importação…</Loading></div>;

  return <div className="stock-page import-wizard">
    <SchoolBack onClick={closeWizard}>Voltar aos alunos</SchoolBack>
    <PageHeading title="Importar alunos" description="Conferência dos dados e importação controlada de cadastros." />
    <div className="import-note"><p>Importe uma aba por vez. Para revisar outra aba, reabra o arquivo.</p>
    <p>O arquivo fica neste navegador. Só enviamos os campos mapeados e as linhas selecionadas após a prévia. Ao fechar ou concluir, os dados temporários são apagados.</p></div>
    <div className="stock-actions"><button type="button" onClick={downloadTemplate}>Baixar modelo opcional (CSV fictício)</button><label className="import-progress">Etapa {Math.min(step + 1, 6)} de 6
      <progress value={Math.min(step + 1, 6)} max={6}/></label></div>
    {step === 0 && <section className="stock-form" aria-labelledby="import-file-title">
      <h2 id="import-file-title">1. Arquivo, aba e intervalo</h2>
      <label>Planilha .xlsx ou CSV UTF-8<input type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(event) => void chooseFile(event.currentTarget.files?.[0])}/></label>
      {busy && <Loading>Lendo o arquivo localmente…</Loading>}
      {fileData && <>
        <label>Aba para este lote<select value={sheetIndex} onChange={(event) => changeSheet(Number(event.target.value))}>{fileData.sheets.map((item, index) => <option key={`${item.name}:${index}`} value={index}>{item.name || `Aba ${index + 1}`}</option>)}</select></label>
        <label>Linha do cabeçalho<select value={headerRow} onChange={(event) => setHeader(Number(event.target.value))}>{Array.from({ length: Math.min(sheet?.rows.length ?? 0, 100) }, (_, index) => <option key={index + 1} value={index + 1}>Linha {index + 1}{(sheet?.rows[index] ?? []).some((cell) => suggestField(cell)) ? " · contém possíveis cabeçalhos" : ""}</option>)}</select></label>
        <label>Primeira linha de dados<input type="number" min={headerRow + 1} max={sheet?.rows.length ?? MAX_IMPORT_ROWS} value={rangeStart} onChange={(event) => setRangeStart(Number(event.target.value))}/></label>
        <label>Última linha de dados<input type="number" min={rangeStart} max={sheet?.rows.length ?? MAX_IMPORT_ROWS} value={rangeEnd} onChange={(event) => setRangeEnd(Number(event.target.value))}/></label>
        <p>Limites: arquivo até 10 MB, 5.000 linhas, 100 colunas e 30 abas. Macros, fórmulas, links externos e .xls não são executados ou processados.</p>
        <button type="button" className="button" onClick={continueFromFile}>Continuar para mapeamento</button>
      </>}
    </section>}
    {step === 1 && sheet && <section className="stock-form" aria-labelledby="mapping-title">
      <h2 id="mapping-title">2. Colunas e associações</h2>
      <button type="button" onClick={() => setMapping(suggestFromHeaders(headers))}>Sugerir colunas pelo cabeçalho</button>
      <label>Mapeamento salvo neste navegador<select value={selectedPreset} onChange={(event) => applyMappingPreset(event.target.value)}><option value="">Não usar</option>{Object.keys(presets).map((name) => <option key={name} value={name}>{name}</option>)}</select></label>
      <div className="stock-actions"><input aria-label="Nome do mapeamento" placeholder="Nome do mapeamento" maxLength={60} value={presetName} onChange={(event) => setPresetName(event.target.value)}/><button type="button" onClick={() => saveMappingPreset(presetName)}>Salvar mapeamento</button></div>
      <details open><summary>Dados do aluno</summary>{(importFields.slice(0, 9)).map((field) => <MappingSelect key={field} field={field} headers={headers} mapping={mapping} onChange={setMappingField} required={field === "fullName" || field === "dateOfBirth"}/>)}</details>
      <details><summary>Modalidade, turma, graduação e plano</summary>{(importFields.slice(9, 18)).map((field) => <MappingSelect key={field} field={field} headers={headers} mapping={mapping} onChange={setMappingField}/>)}</details>
      <details><summary>Responsável legal e pagamento</summary>{importFields.slice(18, 23).map((field) => <MappingSelect key={field} field={field} headers={headers} mapping={mapping} onChange={setMappingField}/>)}</details>
      <details><summary>Contrato de matrícula</summary>{importFields.slice(23).map((field) => <MappingSelect key={field} field={field} headers={headers} mapping={mapping} onChange={setMappingField}/>)}<p>Para horários, use itens separados por ponto e vírgula no formato nome da turma, número do dia (0 a 6) e hora inicial; confira as escolhas na prévia.</p></details>
      <fieldset><legend>Modalidade padrão opcional para linhas sem valor</legend>{options.modalities.map((item) => <label key={item.id}><input type="checkbox" checked={defaultModalities.includes(item.id)} onChange={(event) => setDefaultModalities((current) => event.target.checked ? [...new Set([...current, item.id])] : current.filter((id) => id !== item.id))}/> {item.name}</label>)}<p>Use uma ou ambas. Se a planilha trouxer modalidade, variações só são reconhecidas pelos aliases abaixo.</p></fieldset>
      {options.modalities.map((item) => <label key={item.id}>Variações aceitas para {item.name}<input value={aliases[item.id] ?? item.name} onChange={(event) => setAliases((current) => ({ ...current, [item.id]: event.target.value }))}/></label>)}
      <fieldset><legend>Valores padrão opcionais para associações</legend><label>Data de início da matrícula<input type="date" value={defaultEnrollmentDate} onChange={(event) => setDefaultEnrollmentDate(event.target.value)}/></label><label>Início do plano<input type="date" value={defaultPlanStart} onChange={(event) => setDefaultPlanStart(event.target.value)}/></label><label>Dia de vencimento<input type="number" min={1} max={28} value={defaultDueDay} onChange={(event) => setDefaultDueDay(event.target.value)}/></label><p>São aplicados somente quando você seleciona explicitamente um plano/modalidade.</p></fieldset>
      <p>Modalidades, turmas, níveis e planos só serão associados a opções existentes e permitidas. Graduações importadas são registradas como histórico, sem criar exame.</p>
      <button type="button" className="button" onClick={buildDrafts}>Gerar prévia local dos dados selecionados</button>
    </section>}
    {step === 2 && <section aria-labelledby="rows-title">
      <h2 id="rows-title">3. Selecionar e revisar linhas</h2>
      <p>{drafts.length} linhas no intervalo. Somente as marcadas entram na prévia; colunas não mapeadas ficam apenas no navegador e não são enviadas.</p>
      <div className="stock-actions"><button type="button" onClick={() => setDrafts((rows) => rows.map((row) => ({ ...row, included: true })))}>Selecionar linhas</button><button type="button" onClick={() => setDrafts((rows) => rows.map((row) => ({ ...row, included: false })))}>Desmarcar linhas</button></div>
      {visibleRows.length ? visibleRows.map((row) => <DraftRowEditor key={row.rowKey} row={row} options={options} onInclude={setRowIncluded} onData={updateData} onModality={toggleModality} onAssociation={updateAssociation} open={openRows.includes(row.rowKey)} onOpen={(open) => setOpenRows((current) => open ? [...current, row.rowKey] : current.filter((key) => key !== row.rowKey))}/>) : <p>Nenhuma linha de dados nesse intervalo.</p>}
      <div className="stock-actions"><button type="button" disabled={rowPage <= 1} onClick={() => setRowPage((page) => page - 1)}>Linhas anteriores</button><span>Página {rowPage} de {Math.max(1, Math.ceil(drafts.length / 25))}</span><button type="button" disabled={rowPage * 25 >= drafts.length} onClick={() => setRowPage((page) => page + 1)}>Mais linhas</button></div>
      <p>{selectedDrafts.length} selecionada(s), {unresolved.length} com erro local, {locallyValid.length} válida(s) localmente.</p>
      <button type="button" className="button" disabled={busy || selectedDrafts.length === 0} onClick={() => void validate()}>{busy ? "Validando…" : "Validar e revisar duplicidades"}</button>
    </section>}
    {step === 3 && <section aria-labelledby="review-title">
      <h2 id="review-title">4. Validação e duplicidades</h2>
      <p>{selectedDrafts.length} linha(s) selecionada(s), {locallyValid.length} válida(s) localmente, {unresolved.length} com dados para corrigir e {serverInvalid.length} rejeitada(s) pela validação do servidor.</p>
      <p>Duplicidades por nome/nascimento, identificador ou contato não são mescladas automaticamente. Telefone e e-mail compartilhados podem pertencer a irmãos.</p>
      {selectedDrafts.slice((rowPage - 1) * 25, rowPage * 25).map((row) => <ImportReviewRow key={row.rowKey} row={row} errors={rowErrors(row)} onChange={(patch) => setDrafts((current) => current.map((item) => item.rowKey === row.rowKey ? { ...item, ...patch } : item))}/>) }
      <div className="stock-actions"><button type="button" disabled={rowPage <= 1} onClick={() => setRowPage((page) => page - 1)}>Linhas anteriores</button><span>Página {rowPage} de {Math.max(1, Math.ceil(selectedDrafts.length / 25))}</span><button type="button" disabled={rowPage * 25 >= selectedDrafts.length} onClick={() => setRowPage((page) => page + 1)}>Mais linhas</button></div>
      {selectedDrafts.some((row) => row.importIssue) && <p role="alert">Algumas linhas falharam na confirmação. Corrija os dados ou associações e tente novamente; linhas já concluídas serão ignoradas com segurança.</p>}
      {result && result.failed > 0 && <div role="group" aria-label="Resultado parcial da importação"><p>Resultado até agora: {result.created} criado(s), {result.updated} atualizado(s), {result.skipped} ignorado(s), {result.failed} com falha.</p><button type="button" onClick={() => downloadCsv(resultFile, `resultado-importacao-${new Date().toISOString().slice(0, 10)}.csv`)}>Baixar resultado parcial sanitizado</button><button type="button" onClick={closeWizard}>Concluir sem corrigir e limpar</button></div>}
      <h3>Confirmação</h3>
      <p>{selectedForCreate.length} novos alunos, {selectedForUpdate.length} atualizações explicitamente aprovadas e {skipCount} ignorados. Não serão criadas cobranças, pagamentos, presenças, exames ou contas de acesso.</p>
      <button type="button" className="button" disabled={busy || selectedDrafts.length === 0} onClick={() => void confirmImport()}>{busy ? "Importando…" : "Confirmar e importar"}</button>
      <button type="button" disabled={busy} onClick={() => { setStep(2); setNotice(""); }}>Voltar para corrigir dados</button>
    </section>}
    {step === 4 && <section aria-live="polite"><h2>5. Importação em andamento</h2>{progress && <p>{progress}</p>}{notice && <p role="alert">{notice}</p>}{notice && <button type="button" className="button" disabled={busy} onClick={() => void confirmImport()}>Tentar novamente</button>}</section>}
    {step === 5 && result && <section><h2>Resultado da importação</h2><p>Lote {result.batchId}</p><p>{result.created} criado(s), {result.updated} atualizado(s), {result.skipped} ignorado(s), {result.failed} com falha.</p><button type="button" onClick={() => downloadCsv(resultFile, `resultado-importacao-${new Date().toISOString().slice(0, 10)}.csv`)}>Baixar resultado sanitizado</button><p>O arquivo contém apenas número da linha, estado e mensagem; não inclui os dados dos alunos.</p><button type="button" className="button" onClick={closeWizard}>Concluir e limpar</button></section>}
    {notice && step < 4 && <p role="status" aria-live="polite">{notice}</p>}
    {progress && step === 3 && <p role="status">{progress}</p>}
    {step > 0 && step < 3 && <button type="button" onClick={() => { setStep((value) => value - 1); setNotice(""); }}>Etapa anterior</button>}
  </div>;
}

function MappingSelect({ field, headers, mapping, onChange, required = false }: {
  field: StudentImportField; headers: ReturnType<typeof headerEntries>; mapping: Partial<Record<StudentImportField, number>>;
  onChange: (field: StudentImportField, value: string) => void; required?: boolean;
}) {
  return <label>{fieldLabels[field]}{required ? " *" : ""}<select value={mapping[field] ?? ""} onChange={(event) => onChange(field, event.target.value)}><option value="">Ignorar coluna</option>{headers.map((column) => <option key={column.key} value={column.index}>{column.label}</option>)}</select></label>;
}

function DraftRowEditor({ row, options, onInclude, onData, onModality, onAssociation, open, onOpen }: {
  row: DraftRow; options: ImportOptions; onInclude: (key: string, included: boolean) => void;
  onData: (key: string, patch: Partial<DraftData>) => void; onModality: (row: DraftRow, id: string, checked: boolean) => void;
  onAssociation: (rowKey: string, disciplineId: string, patch: Partial<DraftAssociation>, resolved?: AssociationWarning) => void;
  open: boolean; onOpen: (open: boolean) => void;
}) {
  const issues = rowErrors(row);
  return <details className="student-import-row" open={open} onToggle={(event) => onOpen(event.currentTarget.open)}>
    <summary><input type="checkbox" checked={row.included} aria-label={`Incluir linha ${row.rowNumber}`} onClick={(event) => event.stopPropagation()} onChange={(event) => onInclude(row.rowKey, event.target.checked)}/> Linha {row.rowNumber} · {row.data.fullName || "Nome não informado"} · {issues.length ? `${issues.length} revisão(ões)` : "sem erro local"}</summary>
    <div className="stock-form">
      {issues.map((issue) => <p key={issue} role="alert">{issue}</p>)}
      <label>Nome completo<input maxLength={150} value={row.data.fullName} onChange={(event) => onData(row.rowKey, { fullName: event.target.value })}/></label>
      <label>Nascimento<input type="date" value={row.data.dateOfBirth ?? ""} onChange={(event) => onData(row.rowKey, { dateOfBirth: event.target.value || null })}/></label>
      <label>Telefone<input value={row.data.phone ?? ""} onChange={(event) => onData(row.rowKey, { phone: event.target.value || null })}/></label>
      <label>E-mail<input type="email" value={row.data.email ?? ""} onChange={(event) => onData(row.rowKey, { email: event.target.value || null })}/></label>
      <label>Endereço<input maxLength={500} value={row.data.address ?? ""} onChange={(event) => onData(row.rowKey, { address: event.target.value || null })}/></label>
      <label>Identificador externo<input maxLength={100} value={row.data.externalStudentIdentifier ?? ""} onChange={(event) => onData(row.rowKey, { externalStudentIdentifier: event.target.value || null })}/></label>
      <label>Data de ingresso<input type="date" value={row.data.enrollmentDate ?? ""} onChange={(event) => onData(row.rowKey, { enrollmentDate: event.target.value || null })}/></label>
      <label>Situação<select value={row.data.status} onChange={(event) => onData(row.rowKey, { status: event.target.value as DraftData["status"] })}><option value="active">Ativo</option><option value="inactive">Inativo</option><option value="suspended">Suspenso</option><option value="former">Ex-aluno</option></select></label>
      <fieldset><legend>Modalidades e associações</legend>{options.modalities.map((modality) => {
        const association = row.data.modalities.find((item) => item.disciplineId === modality.id);
        const levels = options.graduations.filter((item) => item.disciplineId === modality.id);
        const classes = options.classes.filter((item) => item.disciplineId === modality.id);
        const plans = options.plans.filter((item) => !item.disciplineIds.length || item.disciplineIds.includes(modality.id));
        return <div key={modality.id} className="student-import-association"><label><input type="checkbox" checked={Boolean(association)} onChange={(event) => onModality(row, modality.id, event.target.checked)}/> {modality.name}</label>
          {association && <>
            <label>Início da matrícula<input type="date" required value={association.enrollmentDate ?? ""} onChange={(event) => onAssociation(row.rowKey, modality.id, { enrollmentDate: event.target.value || null }, "enrollmentDate")}/></label>
            <label>Turma<select value={association.classId ?? ""} onChange={(event) => onAssociation(row.rowKey, modality.id, { classId: event.target.value || null })}><option value="">Sem associação de turma</option>{classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{association.warnings.class && <p role="alert">{association.warnings.class}</p>}
            <label>Graduação atual<select value={association.levelId ?? ""} onChange={(event) => onAssociation(row.rowKey, modality.id, { levelId: event.target.value || null, graduationDate: event.target.value ? association.graduationDate : null })}><option value="">Sem graduação informada</option>{levels.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{association.warnings.level && <p role="alert">{association.warnings.level}</p>}
            {association.levelId && <label>Data da graduação histórica<input type="date" required value={association.graduationDate ?? ""} onChange={(event) => onAssociation(row.rowKey, modality.id, { graduationDate: event.target.value || null }, "graduationDate")}/></label>}
            <label>Plano existente<select value={association.planId ?? ""} onChange={(event) => onAssociation(row.rowKey, modality.id, { planId: event.target.value || null, agreedCents: event.target.value ? association.agreedCents : null, planStartsOn: event.target.value ? association.planStartsOn : null, dueDay: event.target.value ? association.dueDay : null })}><option value="">Sem plano</option>{plans.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>{association.warnings.plan && <p role="alert">{association.warnings.plan}</p>}
            {association.planId && <>
              <label>Valor acordado (R$)<input inputMode="decimal" value={association.agreedCents === null ? "" : (Number(association.agreedCents) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })} placeholder="Usar valor atual do plano" onChange={(event) => { const cents = event.target.value.trim() ? parseMoneyCents(event.target.value) : null; onAssociation(row.rowKey, modality.id, { agreedCents: cents }, "agreedCents"); }}/></label>{association.warnings.agreedCents && <p role="alert">{association.warnings.agreedCents}</p>}
              <label>Início do plano<input type="date" required value={association.planStartsOn ?? ""} onChange={(event) => onAssociation(row.rowKey, modality.id, { planStartsOn: event.target.value || null }, "planStartDate")}/></label>
              <label>Dia de vencimento<input type="number" min={1} max={28} required value={association.dueDay ?? ""} onChange={(event) => onAssociation(row.rowKey, modality.id, { dueDay: event.target.value ? Number(event.target.value) : null }, "dueDay")}/></label>
            </>}
          </>}
        </div>;
      })}
        {row.data.modalityError && <p role="alert">Modalidade da planilha não reconhecida. Escolha as modalidades acima ou desmarque todas para ignorar esse valor.</p>}
      </fieldset>
      <fieldset><legend>Contrato de matrícula (opcional)</legend>
        {row.data.membershipIssue && <p role="alert">{row.data.membershipIssue}</p>}
        <label>Plano existente<select value={row.data.membershipAgreement?.planId ?? ""} onChange={(event) => {
          const plan = options.membershipPlans.find((item) => item.id === event.target.value);
          onData(row.rowKey, { membershipIssue: "", membershipAgreement: plan ? { planId: plan.id, planRevision: plan.revision, agreedCents: Number(plan.priceCents), priceOverrideReason: null,
            startsOn: row.data.membershipAgreement?.startsOn ?? "", dueDay: row.data.membershipAgreement?.dueDay ?? 0,
            modalities: plan.modalities.map((item) => ({ disciplineId: item.disciplineId, weeklyLessons: item.weeklyLessons, slots: [] })) } : null });
        }}><option value="">Sem contrato de matrícula</option>{options.membershipPlans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label>
        {row.data.membershipAgreement && (() => {
          const agreement = row.data.membershipAgreement;
          const plan = options.membershipPlans.find((item) => item.id === agreement.planId);
          const update = (patch: Partial<MembershipDraft>) => onData(row.rowKey, { membershipAgreement: { ...agreement, ...patch } });
          return <><label>Vigência<input type="date" value={agreement.startsOn} onChange={(event) => update({ startsOn: event.target.value })}/></label>
            <label>Vencimento<input type="number" min={1} max={28} value={agreement.dueDay || ""} onChange={(event) => update({ dueDay: Number(event.target.value) })}/></label>
            <label>Valor acordado em reais<input inputMode="decimal" defaultValue={agreement.agreedCents >= 0 ? (agreement.agreedCents / 100).toFixed(2).replace(".", ",") : ""} key={agreement.planId} onBlur={(event) => update({ agreedCents: Number(parseMoneyCents(event.target.value) ?? -1) })}/></label>
            <label>Motivo de preço diferente<input value={agreement.priceOverrideReason ?? ""} maxLength={500} onChange={(event) => update({ priceOverrideReason: event.target.value || null })}/></label>
            {agreement.modalities.map((modality) => <fieldset key={modality.disciplineId}><legend>{plan?.modalities.find((item) => item.disciplineId === modality.disciplineId)?.name} · {modality.weeklyLessons} aula(s) por semana</legend>
              {options.membershipSlots.filter((slot) => slot.disciplineId === modality.disciplineId).map((slot) => <label key={slot.weeklySessionId}><input type="checkbox" checked={modality.slots.some((item) => item.weeklySessionId === slot.weeklySessionId)} onChange={(event) => update({ modalities: agreement.modalities.map((item) => item.disciplineId !== modality.disciplineId ? item : { ...item, slots: event.target.checked ? [...item.slots, { weeklySessionId: slot.weeklySessionId, classRevision: slot.classRevision }] : item.slots.filter((entry) => entry.weeklySessionId !== slot.weeklySessionId) }) })}/>{slot.className} · {slot.weekday} · {slot.startsAt}–{slot.endsAt}</label>)}
            </fieldset>)}
            {row.data.membershipIssue && <button type="button" onClick={() => onData(row.rowKey, { membershipIssue: "" })}>Confirmei a revisão dos dados da planilha</button>}
          </>;
        })()}
      </fieldset>
      <fieldset><legend>Responsável legal (opcional)</legend>
        <label>Nome<input maxLength={150} value={row.data.guardian?.name ?? ""} onChange={(event) => onData(row.rowKey, { guardian: guardianWith(row.data.guardian, { name: event.target.value }) })}/></label>
        <label>Telefone<input value={row.data.guardian?.phone ?? ""} onChange={(event) => onData(row.rowKey, { guardian: guardianWith(row.data.guardian, { phone: event.target.value || null }) })}/></label>
        <label>E-mail<input type="email" value={row.data.guardian?.email ?? ""} onChange={(event) => onData(row.rowKey, { guardian: guardianWith(row.data.guardian, { email: event.target.value || null }) })}/></label>
        <label>Vínculo<input maxLength={100} value={row.data.guardian?.relationship ?? ""} onChange={(event) => onData(row.rowKey, { guardian: guardianWith(row.data.guardian, { relationship: event.target.value }) })}/></label>
        <label><input type="checkbox" checked={row.data.guardian?.responsiblePayer ?? false} onChange={(event) => onData(row.rowKey, { guardian: guardianWith(row.data.guardian, { responsiblePayer: event.target.checked }) })}/> Responsável pelo pagamento</label>
        {row.data.guardianError && <p role="alert">Confira nome, telefone, e-mail e vínculo do responsável, ou limpe todos os campos.</p>}
      </fieldset>
    </div>
  </details>;
}

function ImportReviewRow({ row, errors, onChange }: { row: DraftRow; errors: string[]; onChange: (patch: Partial<DraftRow>) => void }) {
  const review = row.serverReview;
  const studentSearch = useStudentSearch();
  const candidates = review?.candidates ?? [];
  const exact = candidates.some((candidate) => candidate.reasons.includes("externalStudentIdentifier"));
  const canCreate = !exact && !review?.candidatesTruncated;
  const chosen = candidates.find((candidate) => candidate.id === row.existingStudentId);
  const updateFields = Object.keys(updateFieldLabels).filter((field) => chosen && normalizeHeader(String(candidateValue(chosen, field) ?? "")) !== normalizeHeader(String(rowValue(row.data, field) ?? "")));
  const duplicate = review?.status === "possibleDuplicate" || review?.status === "existing" || review?.duplicateRows.length || row.localDuplicates.length;
  const status = errors.length || review?.status === "invalid" ? "Dados incompletos ou inválidos" : review?.status === "ready" ? "Pronto para importar" : review?.status === "existing" ? "Cadastro já existente" : review?.status === "possibleDuplicate" || duplicate ? "Possível duplicidade" : "Aguardando validação";
  return <details className="student-import-review-row">
    <summary>Linha {row.rowNumber} · {row.data.fullName || "Nome não informado"} · {status}</summary>
    <div className="stock-form">
      {errors.map((issue) => <p role="alert" key={issue}>{issue}</p>)}
      {row.importIssue && <p role="alert">Falha na tentativa anterior: {row.importIssue}</p>}
      {review?.issues.map((issue) => <p role="alert" key={issue}>{issue}</p>)}
      {review?.candidatesTruncated && <p role="alert">Foram encontrados muitos cadastros parecidos para confirmar a criação segura. Selecione um cadastro existente ou ignore esta linha.</p>}
      {review?.duplicateRows.length ? <p>Possível repetição dentro da planilha: linhas {review.duplicateRows.join(", ")}.</p> : null}
      {candidates.length > 0 && <><p>Cadastros parecidos encontrados nesta organização. Revise antes de escolher uma ação.</p>{candidates.length > 1 && studentSearch.field()}<label>Cadastro existente<select value={row.existingStudentId ?? ""} onChange={(event) => onChange({ existingStudentId: event.target.value || null, updateFields: [] })}><option value="">Selecione para atualizar</option>{candidates.filter(item => item.id === row.existingStudentId || studentSearch.matches(item.fullName)).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.fullName} · nascimento {candidate.dateOfBirth.slice(0, 10)} · motivo: {candidate.reasons.map(matchLabel).join(", ")}</option>)}</select></label></>}
      <label>Ação<select value={errors.length || review?.status === "invalid" ? "skip" : row.action} onChange={(event) => onChange({ action: event.target.value as DraftRow["action"], allowPotentialDuplicate: false })}>
        <option value="skip">Ignorar esta linha</option>
        {!errors.length && review?.status !== "invalid" && <><option value="create" disabled={!canCreate}>Criar novo aluno</option><option value="update" disabled={!row.existingStudentId}>Atualizar cadastro selecionado</option></>}
      </select></label>
      {row.action === "create" && duplicate && <label><input type="checkbox" checked={row.allowPotentialDuplicate} onChange={(event) => onChange({ allowPotentialDuplicate: event.target.checked })}/> Confirmo que não é o mesmo aluno e quero criar outro cadastro.</label>}
      {row.action === "update" && chosen && <fieldset><legend>Campos revisados para atualização</legend>{updateFields.length ? updateFields.map((field) => <label key={field}><input type="checkbox" checked={row.updateFields.includes(field)} onChange={(event) => onChange({ updateFields: event.target.checked ? [...row.updateFields, field] : row.updateFields.filter((name) => name !== field) })}/> {updateFieldLabels[field]}: “{String(rowValue(row.data, field) ?? "—")}” (cadastro: “{String(candidateValue(chosen, field) ?? "—")}”)</label>) : <p>Não há diferenças nos campos de perfil disponíveis.</p>}<p>Atualizações exigem seleção de cada campo e revisão vigente. Modalidades e responsáveis ficam fora da atualização.</p></fieldset>}
    </div>
  </details>;
}

function buildAssociation(source: ImportCell[], disciplineId: string, get: (field: StudentImportField) => ImportCell, options: ImportOptions, studentEnrollmentDate: string | null, defaultEnrollmentDate: string, defaultPlanStart: string, defaultDueDay: string): DraftAssociation {
  const warnings: DraftAssociation["warnings"] = {};
  const enrollmentDate = studentEnrollmentDate || parseDateCell(get("enrollmentDate")) || defaultEnrollmentDate || null;
  if (!enrollmentDate) warnings.enrollmentDate = "Informe uma data de início para a matrícula.";
  const rawClass = cellText(get("class"));
  const classMatch = rawClass ? options.classes.filter((item) => item.disciplineId === disciplineId && normalizeHeader(item.name) === normalizeHeader(rawClass)) : [];
  if (rawClass && classMatch.length !== 1) warnings.class = "Turma da planilha não reconhecida; selecione uma existente ou deixe sem associação.";
  const rawLevel = cellText(get("graduation"));
  const levelMatch = rawLevel ? options.graduations.filter((item) => item.disciplineId === disciplineId && normalizeHeader(item.name) === normalizeHeader(rawLevel)) : [];
  if (rawLevel && levelMatch.length !== 1) warnings.level = "Graduação da planilha não reconhecida; selecione um nível existente ou ignore.";
  const levelId = levelMatch.length === 1 ? levelMatch[0].id : null;
  const graduationDate = parseDateCell(get("graduationDate"));
  if (levelId && !graduationDate) warnings.graduationDate = "Graduação histórica precisa de uma data explícita.";
  const rawPlan = cellText(get("plan"));
  const planMatches = rawPlan ? options.plans.filter((item) => normalizeHeader(item.name) === normalizeHeader(rawPlan) && (!item.disciplineIds.length || item.disciplineIds.includes(disciplineId))) : [];
  if (rawPlan && planMatches.length !== 1) warnings.plan = "Plano da planilha não reconhecido; selecione um plano existente ou ignore.";
  const plan = planMatches.length === 1 ? planMatches[0] : null;
  const rawPrice = get("agreedMonthlyPrice");
  const agreedCents = rawPrice === null || rawPrice === undefined || cellText(rawPrice) === "" ? null : parseMoneyCents(rawPrice);
  if (cellText(rawPrice) && agreedCents === null) warnings.agreedCents = "Valor acordado inválido; use reais, por exemplo 180,00.";
  const planStartsOn = parseDateCell(get("planStartDate")) || defaultPlanStart || null;
  const rawDue = cellText(get("dueDay"));
  const dueValue = rawDue ? parseInteger(rawDue) : defaultDueDay ? parseInteger(defaultDueDay) : null;
  const dueDay = dueValue !== null && dueValue >= 1 && dueValue <= 28 ? dueValue : null;
  if (plan && !planStartsOn) warnings.planStartDate = "Informe o início da vigência do plano.";
  if (plan && !dueDay) warnings.dueDay = "Informe o dia de vencimento entre 1 e 28.";
  if (!plan && (rawPrice || rawDue || cellText(get("planStartDate")))) warnings.plan = "Preço e vencimento exigem um plano existente.";
  return {
    disciplineId, enrollmentDate, classId: classMatch.length === 1 ? classMatch[0].id : null,
    levelId, graduationDate, planId: plan?.id ?? null, agreedCents, planStartsOn, dueDay, warnings,
  };
}

function resolveModalities(raw: string, modalities: ImportOptions["modalities"], aliases: Record<string, string>, defaults: string[]) {
  if (!raw) return { ids: defaults, unknown: false };
  const tokens = raw.split(/[;|/\n]+/).map((value) => normalizeHeader(value)).filter(Boolean);
  const ids: string[] = [];
  let unknown = false;
  for (const token of tokens) {
    const matches = modalities.filter((item) => [item.name, item.slug, ...(aliases[item.id] ?? "").split(";")].some((alias) => normalizeHeader(alias) === token));
    if (matches.length !== 1) { unknown = true; continue; }
    if (!ids.includes(matches[0].id)) ids.push(matches[0].id);
  }
  return { ids, unknown };
}

function rowErrors(row: DraftRow): string[] {
  const data = row.data;
  const errors: string[] = [];
  if (!data.fullName.trim() || data.fullName.length > 150) errors.push("Nome completo obrigatório (até 150 caracteres).");
  const today = new Date().toISOString().slice(0, 10);
  if (!data.dateOfBirth || data.dateOfBirth > today) errors.push("Data de nascimento ausente, inválida ou futura.");
  if (data.phoneError || (data.phone && !normalizeBrazilianPhone(data.phone))) errors.push("Telefone inválido; informe DDD e número.");
  if (data.emailError || (data.email && !validEmail(data.email))) errors.push("E-mail inválido.");
  if (data.address && data.address.length > 500) errors.push("Endereço ultrapassa 500 caracteres.");
  if (data.externalStudentIdentifier && (data.externalStudentIdentifier.length > 100 || !data.externalStudentIdentifier.trim())) errors.push("Identificador externo inválido.");
  if (data.enrollmentDate && !parseDateCell(data.enrollmentDate)) errors.push("Data de ingresso inválida.");
  if (data.statusError) errors.push("Situação não reconhecida; escolha uma situação válida.");
  if (data.modalityError) errors.push("Modalidade não reconhecida; corrija a modalidade ou ignore esse valor.");
  if (data.modalities.length > 10 || new Set(data.modalities.map((item) => item.disciplineId)).size !== data.modalities.length) errors.push("Revise as modalidades repetidas.");
  for (const association of data.modalities) for (const warning of Object.values(association.warnings)) if (warning) errors.push(warning);
  if (data.modalities.length && data.status !== "active") errors.push("Somente aluno ativo pode receber matrícula nesta importação.");
  if (data.membershipIssue) errors.push(data.membershipIssue);
  if (data.membershipAgreement) {
    const agreement = data.membershipAgreement;
    if (!parseDateCell(agreement.startsOn) || agreement.dueDay < 1 || agreement.dueDay > 28 || !Number.isInteger(agreement.dueDay)) errors.push("Informe vigência e vencimento válidos para o contrato.");
    if (!Number.isSafeInteger(agreement.agreedCents) || agreement.agreedCents < 0) errors.push("Informe um valor acordado válido.");
    if (agreement.modalities.some((item) => item.slots.length !== item.weeklyLessons)) errors.push("Selecione a quantidade de horários de cada modalidade do contrato.");
    if (agreement.modalities.length !== data.modalities.length || agreement.modalities.some((item) => !data.modalities.some((association) => association.disciplineId === item.disciplineId))) errors.push("As modalidades do aluno devem coincidir com as do contrato.");
    if (data.modalities.some((item) => item.planId || item.classId)) errors.push("Remova plano e turma legados das modalidades ao usar um contrato de matrícula.");
  }
  if (data.guardianError) errors.push("Responsável incompleto ou inválido; corrija-o ou limpe os campos.");
  if (data.guardian) {
    if (!data.guardian.name.trim() || data.guardian.name.length > 150) errors.push("Nome do responsável inválido.");
    if (!data.guardian.phone || !normalizeBrazilianPhone(data.guardian.phone)) errors.push("Telefone do responsável inválido.");
    if (!data.guardian.relationship.trim() || data.guardian.relationship.length > 100) errors.push("Informe o vínculo do responsável.");
    if (data.guardian.email && !validEmail(data.guardian.email)) errors.push("E-mail do responsável inválido.");
  }
  return [...new Set(errors)];
}

function toServerRecord(data: DraftData) {
  return {
    fullName: data.fullName.trim(), preferredName: data.preferredName, dateOfBirth: data.dateOfBirth,
    phone: data.phone ? normalizeBrazilianPhone(data.phone) : null, email: data.email?.trim() || null,
    address: data.address?.trim() || null, externalStudentIdentifier: data.externalStudentIdentifier?.trim() || null,
    enrollmentDate: data.enrollmentDate, status: data.status,
    modalities: data.modalities.map(({ warnings: _warnings, ...association }) => association),
    membershipAgreement: data.membershipAgreement,
    guardian: data.guardian ? { ...data.guardian, phone: data.guardian.phone ? normalizeBrazilianPhone(data.guardian.phone) : null, email: data.guardian.email?.trim() || null } : null,
  };
}

function confirmRow(row: DraftRow) {
  const errors = rowErrors(row);
  const review = row.serverReview;
  const action = errors.length || review?.status === "invalid" ? "skip" : row.action;
  const candidate = review?.candidates.find((item) => item.id === row.existingStudentId);
  const record = action === "skip" ? null : toServerRecord(action === "update" ? { ...row.data, modalities: [], guardian: null } : row.data);
  return {
    rowKey: row.rowKey, rowNumber: row.rowNumber, action, record,
    existingStudentId: action === "update" ? row.existingStudentId : null,
    expectedRevision: action === "update" ? candidate?.revision ?? null : null,
    updateFields: action === "update" ? row.updateFields : [],
    allowPotentialDuplicate: action === "create" && row.allowPotentialDuplicate,
    reviewedCandidateIds: review?.candidates.map((item) => item.id) ?? [],
  };
}

function addLocalDuplicates(rows: DraftRow[]) {
  const groups = new Map<string, DraftRow[]>();
  for (const row of rows) {
    if (rowErrors(row).length) continue;
    const id = row.data.externalStudentIdentifier?.trim().toLocaleLowerCase("pt-BR");
    const key = id ? `id:${id}` : `name:${normalizeHeader(row.data.fullName)}:${row.data.dateOfBirth}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  for (const group of groups.values()) if (group.length > 1) for (const row of group) row.localDuplicates = group.filter((item) => item !== row).map((item) => item.rowNumber);
}

function headerEntries(row: ImportCell[]) {
  const occurrences = new Map<string, number>();
  return row.map((value, index) => {
    const title = cellText(value) || `Coluna ${columnName(index)}`;
    const base = normalizeHeader(title) || `coluna ${columnName(index).toLocaleLowerCase("pt-BR")}`;
    const occurrence = (occurrences.get(base) ?? 0) + 1;
    occurrences.set(base, occurrence);
    const suffix = occurrence > 1 ? ` (${occurrence})` : "";
    return { index, key: `${base}:${occurrence}`, title, label: `${columnName(index)} · ${title}${suffix}` };
  });
}

function suggestFromHeaders(headers: ReturnType<typeof headerEntries>) {
  const mapping: Partial<Record<StudentImportField, number>> = {};
  const used = new Set<number>();
  for (const header of headers) {
    const field = suggestField(header.title);
    if (field && mapping[field] === undefined && !used.has(header.index)) { mapping[field] = header.index; used.add(header.index); }
  }
  return mapping;
}

function parseBoolean(value: string) {
  const normalized = normalizeHeader(value);
  if (!normalized || ["nao", "não", "no", "false", "0"].includes(normalized)) return { value: false, invalid: false };
  if (["sim", "yes", "true", "1", "responsavel", "responsável"].includes(normalized)) return { value: true, invalid: false };
  return { value: false, invalid: true };
}

function parseInteger(value: string): number | null { return /^\d+$/.test(value.trim()) ? Number(value) : null; }
function nullableText(value: ImportCell): string | null { const text = cellText(value); return text || null; }
function validEmail(value: string) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) && value.length <= 254; }
function guardianWith(current: DraftGuardian | null, patch: Partial<DraftGuardian>): DraftGuardian {
  return { name: "", phone: null, email: null, relationship: "", responsiblePayer: false, ...current, ...patch };
}
function candidateValue(candidate: z.infer<typeof candidateSchema>, field: string) { return candidate[field as keyof typeof candidate] ?? null; }
function rowValue(data: DraftData, field: string) { return data[field as keyof DraftData] ?? null; }
function matchLabel(value: string) { return ({ externalStudentIdentifier: "identificador", nameAndBirthDate: "nome e nascimento", phone: "telefone", email: "e-mail" } as Record<string, string>)[value] ?? value; }
function statusLabel(value: string) { return ({ created: "Criado", updated: "Atualizado", skipped: "Ignorado", failed: "Falhou" } as Record<string, string>)[value] ?? value; }
function columnName(index: number) { let name = ""; for (let number = index + 1; number > 0; number = Math.floor((number - 1) / 26)) name = String.fromCharCode(65 + (number - 1) % 26) + name; return name; }
function downloadCsv(contents: string, filename: string) { const url = URL.createObjectURL(new Blob([contents], { type: "text/csv;charset=utf-8" })); const anchor = document.createElement("a"); anchor.href = url; anchor.download = filename; anchor.click(); window.setTimeout(() => URL.revokeObjectURL(url), 0); }
function readPresets(org: string): Record<string, Preset> { try { const value = localStorage.getItem(`${presetStoragePrefix}${org}`); return value ? z.record(z.string(), z.object({ name: z.string(), columns: z.record(z.string(), z.string()), aliases: z.record(z.string(), z.string()) })).parse(JSON.parse(value)) as Record<string, Preset> : {}; } catch { return {}; } }
function writePresets(org: string, presets: Record<string, Preset>) { const serializable = Object.fromEntries(Object.entries(presets).map(([name, preset]) => [name, { ...preset, columns: Object.fromEntries(Object.entries(preset.columns).map(([field, key]) => [field, String(key)])) }])); localStorage.setItem(`${presetStoragePrefix}${org}`, JSON.stringify(serializable)); }


