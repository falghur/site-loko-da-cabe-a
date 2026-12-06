export type ImportCell = string | number | boolean | Date | null | undefined;
export type StudentImportField =
  | "fullName" | "preferredName" | "dateOfBirth" | "phone" | "email" | "address"
  | "externalStudentIdentifier" | "enrollmentDate" | "status" | "modality" | "class"
  | "graduation" | "graduationDate" | "plan" | "agreedMonthlyPrice" | "planStartDate"
  | "dueDay" | "guardianName" | "guardianPhone" | "guardianEmail" | "guardianRelationship"
  | "responsiblePayer" | "membershipPlan" | "weeklyLessons" | "contractedDays";

export const fieldLabels: Record<StudentImportField, string> = {
  fullName: "Nome completo",
  preferredName: "Nome preferido",
  dateOfBirth: "Data de nascimento",
  phone: "Telefone do aluno",
  email: "E-mail do aluno",
  address: "Endereço",
  externalStudentIdentifier: "Identificador externo",
  enrollmentDate: "Data de ingresso",
  status: "Situação",
  modality: "Modalidade(s)",
  class: "Turma",
  graduation: "Graduação atual",
  graduationDate: "Data da graduação histórica",
  plan: "Plano financeiro existente",
  agreedMonthlyPrice: "Valor acordado (R$)",
  planStartDate: "Início do plano",
  dueDay: "Dia de vencimento",
  guardianName: "Nome do responsável",
  guardianPhone: "Telefone do responsável",
  guardianEmail: "E-mail do responsável",
  guardianRelationship: "Vínculo com o aluno",
  responsiblePayer: "Responsável pelo pagamento",
  membershipPlan: "Plano de matrícula existente",
  weeklyLessons: "Aulas semanais contratadas",
  contractedDays: "Dias e horários contratados",
};

export const importFields = Object.keys(fieldLabels) as StudentImportField[];

const aliases: Record<StudentImportField, string[]> = {
  fullName: ["nome", "aluno", "nome completo", "nome do aluno"],
  preferredName: ["nome preferido", "nome social"],
  dateOfBirth: ["nascimento", "data de nascimento", "nasc"],
  phone: ["celular", "telefone", "whatsapp", "fone"],
  email: ["email", "e-mail", "correio eletronico"],
  address: ["endereco", "endereço", "logradouro"],
  externalStudentIdentifier: ["matricula", "matrícula", "codigo", "código", "id aluno", "identificador", "identificador externo"],
  enrollmentDate: ["entrada", "data de ingresso", "ingresso", "data de matricula", "data de matrícula"],
  status: ["situacao", "situação", "status"],
  modality: ["modalidade", "arte marcial", "arte marcial praticada"],
  class: ["turma", "classe"],
  graduation: ["faixa", "graduacao", "graduação", "nivel", "nível"],
  graduationDate: ["data da faixa", "data da graduacao", "data da graduação"],
  plan: ["plano", "plano financeiro"],
  agreedMonthlyPrice: ["valor acordado", "mensalidade", "valor mensal", "preco", "preço"],
  planStartDate: ["inicio do plano", "início do plano", "vigencia do plano", "vigência do plano"],
  dueDay: ["dia de vencimento", "vencimento", "dia do vencimento"],
  guardianName: ["responsavel", "responsável", "nome do responsavel", "nome do responsável", "guardiao", "guardião"],
  guardianPhone: ["telefone do responsavel", "telefone do responsável", "celular do responsavel", "celular do responsável"],
  guardianEmail: ["email do responsavel", "e-mail do responsavel", "e-mail do responsável"],
  guardianRelationship: ["vinculo", "vínculo", "relacao", "relação", "parentesco"],
  responsiblePayer: ["pagador", "responsavel financeiro", "responsável financeiro", "responsavel pelo pagamento", "responsável pelo pagamento"],
  membershipPlan: ["plano de matricula", "plano de matrícula", "plano contratado"],
  weeklyLessons: ["aulas semanais", "quantidade semanal", "aulas por semana"],
  contractedDays: ["dias contratados", "horarios contratados", "horários contratados", "dias de treino"],
};

export function normalizeHeader(value: ImportCell): string {
  return cellText(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9]+/g, " ").trim();
}

export function suggestField(header: ImportCell): StudentImportField | null {
  const normalized = normalizeHeader(header);
  const matches = importFields.filter((field) => aliases[field].some((alias) => normalizeHeader(alias) === normalized));
  return matches.length === 1 ? matches[0] : null;
}

export function cellText(value: ImportCell): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  return String(value).trim();
}

export function parseDateCell(value: ImportCell): string | null {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null;
    return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, "0")}-${String(value.getUTCDate()).padStart(2, "0")}`;
  }
  if (typeof value === "number" && Number.isFinite(value) && value >= 1 && value <= 100000) {
    const wholeDays = Math.floor(value);
    const date = new Date(Date.UTC(1899, 11, 30) + wholeDays * 86_400_000);
    return Number.isNaN(date.getTime()) ? null : `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
  }
  const text = cellText(value);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const match = iso ?? (br ? [br[0], br[3], br[2], br[1]] : null);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() + 1 !== month || date.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function normalizeBrazilianPhone(value: ImportCell): string | null {
  const raw = cellText(value);
  if (!raw) return null;
  if (!/^[+0-9().\s-]+$/.test(raw)) return null;
  const compact = raw.replace(/[\s().-]/g, "");
  if (/^[1-9][0-9]{9,10}$/.test(compact)) return `+55${compact}`;
  return /^\+[1-9][0-9]{7,14}$/.test(compact) ? compact : null;
}

export function parseMoneyCents(value: ImportCell): string | null {
  const raw = cellText(value).replace(/^R\$\s*/i, "").replace(/\s/g, "");
  if (!raw) return null;
  if (!/^[0-9.,]+$/.test(raw)) return null;
  const comma = raw.lastIndexOf(","), dot = raw.lastIndexOf(".");
  let integerPart = raw, fractionPart = "";
  if (comma >= 0 && dot >= 0) {
    const decimalIndex = Math.max(comma, dot);
    const decimalSeparator = raw[decimalIndex];
    const groupingSeparator = decimalSeparator === "," ? "." : ",";
    const integerRaw = raw.slice(0, decimalIndex);
    fractionPart = raw.slice(decimalIndex + 1);
    if (fractionPart.includes(",") || fractionPart.includes(".") || !validGroupedInteger(integerRaw, groupingSeparator)) return null;
    integerPart = integerRaw.replaceAll(groupingSeparator, "");
  } else if (comma >= 0 || dot >= 0) {
    const separator = comma >= 0 ? "," : ".";
    const parts = raw.split(separator);
    if (parts.length === 2) {
      const [before, after] = parts;
      if (after.length === 3 && before.length >= 1 && before.length <= 3) integerPart = before + after;
      else if (after.length >= 1 && after.length <= 2) { integerPart = before; fractionPart = after; }
      else return null;
    } else if (parts.length > 2 && validGroupedInteger(raw, separator)) {
      integerPart = raw.replaceAll(separator, "");
    } else return null;
  }
  if (!/^\d+$/.test(integerPart) || !/^\d{0,2}$/.test(fractionPart)) return null;
  const cents = BigInt(integerPart) * 100n + BigInt((fractionPart + "00").slice(0, 2));
  if (cents > 9_007_199_254_740_991n) return null;
  return `${cents}`;
}

function validGroupedInteger(value: string, separator: string) {
  const parts = value.split(separator);
  return parts.length > 1 && /^[0-9]{1,3}$/.test(parts[0]) && parts.slice(1).every((part) => /^[0-9]{3}$/.test(part));
}

export function normalizeStudentStatus(value: ImportCell): "active" | "inactive" | "suspended" | "former" | null {
  const text = normalizeHeader(value);
  if (!text || ["ativo", "ativa", "active"].includes(text)) return "active";
  if (["inativo", "inativa", "inactive"].includes(text)) return "inactive";
  if (["suspenso", "suspensa", "suspended"].includes(text)) return "suspended";
  if (["ex aluno", "ex aluna", "former", "desligado", "desligada"].includes(text)) return "former";
  return null;
}

export function safeCsvCell(value: unknown): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function buildSafeCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  return `\uFEFF${[headers, ...rows].map((row) => row.map(safeCsvCell).join(",")).join("\r\n")}`;
}
