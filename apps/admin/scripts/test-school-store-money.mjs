import test from 'node:test';
import assert from 'node:assert/strict';
import { formatStoreMoneyInput, parseStoreMoney } from '../src/modules/martial-arts/store-money-core.mjs';

test('parses Brazilian reais exactly into integer cents', () => {
  assert.equal(parseStoreMoney('R$ 49,90'), 4990);
  assert.equal(parseStoreMoney('150,00'), 15000);
  assert.equal(parseStoreMoney('1.299,99'), 129999);
  assert.equal(parseStoreMoney('89.90'), 8990);
  assert.equal(parseStoreMoney('12'), 1200);
});

test('formats stored cents for Brazilian editing', () => {
  assert.equal(formatStoreMoneyInput('4990'), '49,90');
  assert.equal(formatStoreMoneyInput('150000'), '1.500,00');
  assert.equal(formatStoreMoneyInput(null), '');
});

test('rejects malformed and unsafe amounts without floating point rounding', () => {
  assert.throws(() => parseStoreMoney('1.29,999'));
  assert.throws(() => parseStoreMoney('R$ -1,00'));
  assert.throws(() => parseStoreMoney('90071992547409,92'));
});
