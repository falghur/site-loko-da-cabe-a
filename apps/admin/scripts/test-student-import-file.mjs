import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_IMPORT_FILE_BYTES, parseStudentImportFile } from '../src/modules/martial-arts/student-import-file.ts';

test('rejects legacy XLS and unsupported file types with clear guidance', async () => {
  await assert.rejects(parseStudentImportFile(new File(['synthetic'], 'students.xls')), /\.xls antigo não é aceito/);
  await assert.rejects(parseStudentImportFile(new File(['synthetic'], 'students.txt')), /\.xlsx ou \.csv UTF-8/);
});

test('enforces the maximum workbook size before parsing', async () => {
  const file = new File([new Uint8Array(MAX_IMPORT_FILE_BYTES + 1)], 'students.xlsx');
  await assert.rejects(parseStudentImportFile(file), /no máximo 10 MB/);
});
