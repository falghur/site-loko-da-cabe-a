import type { ImportCell } from "./student-import-data";

export type ParsedWorksheet = { name: string; rows: ImportCell[][] };
export type ImportFileData = { format: "xlsx" | "csv"; sheets: ParsedWorksheet[] };

export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_COLUMNS = 100;
const MAX_WORKSHEETS = 30;
const MAX_CELLS = 200_000;

export async function parseStudentImportFile(file: File): Promise<ImportFileData> {
  if (file.size > MAX_IMPORT_FILE_BYTES) throw new Error("O arquivo deve ter no máximo 10 MB.");
  const extension = file.name.toLocaleLowerCase("pt-BR").split(".").pop();
  if (extension === "xls") throw new Error("O formato .xls antigo não é aceito. Salve a planilha como .xlsx ou CSV UTF-8.");
  if (extension !== "xlsx" && extension !== "csv") throw new Error("Escolha um arquivo .xlsx ou .csv UTF-8.");

  const workbook = extension === "xlsx" ? await parseXlsx(file) : await parseCsv(file);
  if (workbook.sheets.length > MAX_WORKSHEETS) throw new Error(`O limite é ${MAX_WORKSHEETS} abas por arquivo.`);
  let cells = 0;
  for (const sheet of workbook.sheets) {
    if (sheet.rows.length > MAX_IMPORT_ROWS + 10) throw new Error(`A aba “${safeSheetLabel(sheet.name)}” ultrapassa o limite de 5.000 linhas de dados.`);
    for (const row of sheet.rows) {
      if (row.length > MAX_IMPORT_COLUMNS) throw new Error(`A aba “${safeSheetLabel(sheet.name)}” ultrapassa o limite de 100 colunas.`);
      cells += row.length;
      if (cells > MAX_CELLS) throw new Error("A planilha ultrapassa o limite de 200.000 células. Separe as abas em arquivos menores.");
    }
  }
  if (!workbook.sheets.length) throw new Error("Nenhuma aba com dados foi encontrada.");
  return workbook;
}

async function parseXlsx(file: File): Promise<ImportFileData> {
  try {
    const { default: readWorkbook } = await import("read-excel-file/browser");
    const sheets = await readWorkbook(file);
    if (!Array.isArray(sheets) || !sheets.every((sheet) => typeof sheet.sheet === "string" && Array.isArray(sheet.data))) {
      throw new Error("unsupported");
    }
    return {
      format: "xlsx",
      sheets: sheets.map((sheet) => ({ name: sheet.sheet, rows: sheet.data.map((row) => row.map(primitiveCell)) })),
    };
  } catch {
    throw new Error("Não foi possível ler esta planilha. Confira se o arquivo .xlsx não está protegido ou corrompido.");
  }
}

async function parseCsv(file: File): Promise<ImportFileData> {
  const { default: Papa } = await import("papaparse");
  return new Promise((resolve, reject) => {
    Papa.parse<ImportCell[]>(file, {
      worker: true,
      header: false,
      delimiter: "",
      skipEmptyLines: false,
      preview: MAX_IMPORT_ROWS + 11,
      complete: (result) => {
        if (result.errors.length) {
          reject(new Error("Não foi possível interpretar o CSV. Confira a codificação UTF-8 e o separador de colunas."));
          return;
        }
        if (result.meta.truncated || result.data.length > MAX_IMPORT_ROWS + 10) {
          reject(new Error("O CSV ultrapassa o limite de 5.000 linhas de dados."));
          return;
        }
        resolve({ format: "csv", sheets: [{ name: "CSV", rows: result.data.map((row) => row.map(primitiveCell)) }] });
      },
      error: () => reject(new Error("Não foi possível ler o arquivo CSV.")),
    });
  });
}

function primitiveCell(value: unknown): ImportCell {
  if (value === null || value === undefined || typeof value === "string" || typeof value === "boolean") return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return null;
}

function safeSheetLabel(value: string) {
  return value.replace(/[\u0000-\u001f]/g, "").slice(0, 80);
}
