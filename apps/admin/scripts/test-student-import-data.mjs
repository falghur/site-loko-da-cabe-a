import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSafeCsv,
  normalizeBrazilianPhone,
  normalizeStudentStatus,
  parseDateCell,
  parseMoneyCents,
  safeCsvCell,
  suggestField,
} from '../src/modules/martial-arts/student-import-data.ts';

test('suggests known Brazilian student spreadsheet headers deterministically', () => {
  assert.equal(suggestField('Nome completo'), 'fullName');
  assert.equal(suggestField('WhatsApp'), 'phone');
  assert.equal(suggestField('Arte marcial'), 'modality');
  assert.equal(suggestField('E-mail'), 'email');
  assert.equal(suggestField('Coluna confidencial sem significado'), null);
});

test('parses ISO, Brazilian and Excel serial dates without accepting invalid dates', () => {
  assert.equal(parseDateCell('31/12/2024'), '2024-12-31');
  assert.equal(parseDateCell('2024-02-29'), '2024-02-29');
  assert.equal(parseDateCell('29/02/2023'), null);
  assert.equal(parseDateCell(44927), '2023-01-01');
});

test('normalizes Brazilian phones and rejects malformed or ambiguous values', () => {
  assert.equal(normalizeBrazilianPhone('(11) 99999-1234'), '+5511999991234');
  assert.equal(normalizeBrazilianPhone('11999991234'), '+5511999991234');
  assert.equal(normalizeBrazilianPhone('11 9999-123'), null);
});

test('converts Brazilian monetary values to exact cents and rejects negative or malformed values', () => {
  assert.equal(parseMoneyCents('R$ 1.234,56'), '123456');
  assert.equal(parseMoneyCents('180,5'), '18050');
  assert.equal(parseMoneyCents('1,234.56'), '123456');
  assert.equal(parseMoneyCents('-10,00'), null);
  assert.equal(parseMoneyCents('1,2,3'), null);
});

test('normalizes statuses and neutralizes CSV formula injection', () => {
  assert.equal(normalizeStudentStatus('Ex-aluna'), 'former');
  assert.equal(normalizeStudentStatus('sem informação'), null);
  assert.equal(safeCsvCell('  =HYPERLINK("https://example.invalid")'), '"\'  =HYPERLINK(""https://example.invalid"")"');
  assert.ok(buildSafeCsv(['Nome'], [['=1+1']]).startsWith('\uFEFF'));
});
