import assert from "node:assert/strict";
import { test } from "node:test";
import { formatPrice, parsePrice } from "../src/modules/automotive/inventory/format.ts";

test("BRL preserva cada centavo no intervalo seguro do contrato", () => {
  for (const value of [0, 1, 9, 10, 100, 8990000, 12550050, Number.MAX_SAFE_INTEGER]) {
    assert.equal(parsePrice(formatPrice(value, false)), value);
  }
  assert.equal(parsePrice("125.500,50"), 12550050);
  assert.equal(parsePrice(""), null);
  assert.match(formatPrice(8990000), /89\.900,00/);
});

test("BRL rejeita arredondamento implícito, valores negativos e ambiguidade", () => {
  for (const invalid of ["-1", "5,111", "9.90", "1,00,00", "R$ 3,45", "90.071.992.547.409,92"]) {
    assert.throws(() => parsePrice(invalid));
  }
});
