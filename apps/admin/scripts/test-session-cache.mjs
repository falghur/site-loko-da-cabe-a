import assert from "node:assert/strict";
import test from "node:test";
import { QueryClient } from "@tanstack/react-query";
import { clearSession, discardScopedQueries, sessionKey } from "../src/lib/session-cache.ts";

test("troca de organização descarta o cache do contexto anterior e cancela requisições pendentes", async () => {
  const client = new QueryClient();
  const oldScope = ["organization", "account", "first"];
  client.setQueryData(sessionKey, { loggedIn: true });
  client.setQueryData([...oldScope, "overview"], { fixture: true });
  let cancelled = false;
  const request = client.fetchQuery({
    queryKey: [...oldScope, "details"],
    queryFn: ({ signal }) => new Promise((_, reject) => {
      signal.addEventListener("abort", () => { cancelled = true; reject(signal.reason); }, { once: true });
    }),
  });
  const rejected = assert.rejects(request);

  await discardScopedQueries(client);
  await rejected;
  assert.equal(cancelled, true);
  assert.equal(client.getQueryCache().findAll({ queryKey: oldScope }).length, 0);
  assert.deepEqual(client.getQueryData(sessionKey), { loggedIn: true });
  client.clear();
});

test("logout remove a identidade e todas as consultas com escopo", async () => {
  const client = new QueryClient();
  client.setQueryData(sessionKey, { loggedIn: true });
  client.setQueryData(["organization", "account", "first", "overview"], { fixture: true });

  await clearSession(client);
  assert.equal(client.getQueryData(sessionKey), null);
  assert.deepEqual(client.getQueryCache().getAll().map(({ queryKey }) => queryKey), [sessionKey]);
  client.clear();
});

test("trocar o escopo preserva consultas que já pertencem à nova organização", async () => {
  const cache = new QueryClient();
  cache.setQueryData(["inventory", "user", "old", "vehicles"], ["anterior"]);
  cache.setQueryData(["inventory", "user", "new", "vehicles"], ["atual"]);
  await discardScopedQueries(cache, "user:new");
  assert.equal(cache.getQueryData(["inventory", "user", "old", "vehicles"]), undefined);
  assert.deepEqual(cache.getQueryData(["inventory", "user", "new", "vehicles"]), ["atual"]);
  cache.clear();
});
