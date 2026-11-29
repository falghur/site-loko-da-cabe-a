import test from "node:test";
import assert from "node:assert/strict";
import { instagramTitleSchema, parseInstagramPublication } from "../../../packages/automotive-contracts/dist/instagram.js";

test("normaliza publicação/Reel e remove query e fragmento", () => {
  assert.deepEqual(parseInstagramPublication(" https://instagram.com/p/Ab_12?utm_source=test#caption "), { contentType: "post", url: "https://www.instagram.com/p/Ab_12/" });
  assert.deepEqual(parseInstagramPublication("https://www.instagram.com/reel/R-1/"), { contentType: "reel", url: "https://www.instagram.com/reel/R-1/" });
});

test("recusa HTTP, host parecido, rotas não públicas e URL com credencial", () => {
  for (const value of ["http://instagram.com/p/abc", "https://instagram.com.evil.test/p/abc", "https://instagram.com/accounts/login/", "https://a@instagram.com/p/abc"]) assert.equal(parseInstagramPublication(value), null);
});

test("limita URL e normaliza título vazio para null", () => {
  assert.equal(parseInstagramPublication(`https://instagram.com/p/${"a".repeat(2100)}`), null);
  assert.equal(instagramTitleSchema.parse("  "), null);
  assert.equal(instagramTitleSchema.safeParse("x".repeat(121)).success, false);
});
