import type { QueryClient } from "@tanstack/react-query";

export const sessionKey = ["session"] as const;
export async function discardScopedQueries(cache: QueryClient, keepScope?: string | null) {
  const scopedQueries = { predicate: ({ queryKey }: { queryKey: readonly unknown[] }) =>
    queryKey[0] !== sessionKey[0] && !(keepScope && queryKey[0] === "inventory" &&
      keepScope === String(queryKey[1]) + ":" + String(queryKey[2])) };
  await cache.cancelQueries(scopedQueries);
  cache.removeQueries(scopedQueries);
  if (!keepScope) cache.getMutationCache().clear();
}

export async function clearSession(cache: QueryClient) {
  await cache.cancelQueries({ queryKey: sessionKey, exact: true });
  await discardScopedQueries(cache);
  cache.setQueryData(sessionKey, null);
}
