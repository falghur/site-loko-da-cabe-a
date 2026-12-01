import type { APIRoute } from "astro";

type Endpoint = { method: "GET" | "POST"; apiPath: string; body: boolean };
const endpoints: Record<string, Endpoint> = {
  "auth/challenge": { method: "GET", apiPath: "/portal/auth/challenge", body: false },
  "auth/login": { method: "POST", apiPath: "/portal/auth/login", body: true },
  "auth/me": { method: "GET", apiPath: "/portal/auth/me", body: false },
  "auth/logout": { method: "POST", apiPath: "/portal/auth/logout", body: false },
  "auth/activation/inspect": { method: "POST", apiPath: "/portal/auth/activation/inspect", body: true },
  "auth/activation/complete": { method: "POST", apiPath: "/portal/auth/activation/complete", body: true },
  "auth/recovery/complete": { method: "POST", apiPath: "/portal/auth/recovery/complete", body: true },
  "auth/password/change": { method: "POST", apiPath: "/portal/auth/password/change", body: true },
  "dependents": { method: "GET", apiPath: "/portal/dependents", body: false },
};

function resolveEndpoint(action: string | undefined): Endpoint | undefined {
  if (!action || action.length > 180 || action.includes("..")) return undefined;
  const fixed = endpoints[action];
  if (fixed) return fixed;
  const match = /^dependents\/([0-9a-f-]{36})\/(profile|academic)$/i.exec(action);
  if (!match) return undefined;
  return { method: "GET", apiPath: `/portal/dependents/${match[1]}/${match[2]}`, body: false };
}

export const portalProxy: APIRoute = async ({ request, params, clientAddress }) => {
  const headers = new Headers({ "Cache-Control": "no-store, private", "Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff" });
  const respond = (body: unknown, status: number) => Response.json(body, { status, headers });
  const endpoint = resolveEndpoint(typeof params.action === "string" ? params.action : undefined);
  if (!endpoint || request.method !== endpoint.method) return respond({ erro: "Rota do portal não encontrada." }, 404);

  const origin = process.env.MARTIAL_ARTS_APP_ORIGIN;
  const bridge = process.env.AUTH_BRIDGE_KEY;
  const isMutation = endpoint.method === "POST";
  if (!origin || (isMutation && request.headers.get("origin") !== origin)) return respond({ erro: "Solicitação inválida." }, 403);
  if (!bridge || !/^[A-Za-z0-9_-]{43}$/.test(bridge)) return respond({ erro: "Portal temporariamente indisponível." }, 503);

  let body: string | undefined;
  if (endpoint.body) {
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return respond({ erro: "Solicitação inválida." }, 415);
    const reader = request.body?.getReader();
    if (!reader) return respond({ erro: "Solicitação inválida." }, 400);
    const chunks: Uint8Array[] = []; let length = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 16_000) { await reader.cancel(); return respond({ erro: "Solicitação muito longa." }, 413); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(length); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    try { body = JSON.stringify(JSON.parse(new TextDecoder().decode(bytes))); }
    catch { return respond({ erro: "Solicitação inválida." }, 400); }
  }

  const apiOrigin = process.env.MARTIAL_ARTS_PUBLIC_API_ORIGIN ?? "http://api:3000";
  const forwarded = new Headers({ "x-auth-bridge": bridge });
  if (isMutation) {
    forwarded.set("Origin", origin);
    forwarded.set("Content-Type", "application/json");
    const csrf = request.headers.get("x-csrf-token");
    if (csrf) forwarded.set("x-csrf-token", csrf);
  }
  const cookie = request.headers.get("cookie");
  if (cookie) forwarded.set("cookie", cookie);
  if (clientAddress && clientAddress.length < 128) forwarded.set("x-auth-address", clientAddress);

  try {
    const response = await fetch(new URL(endpoint.apiPath, apiOrigin), {
      method: endpoint.method, headers: forwarded, ...(body === undefined ? {} : { body }),
      redirect: "error", signal: AbortSignal.timeout(7000),
    });
    const responseHeaders = new Headers(headers);
    for (const value of response.headers.getSetCookie()) responseHeaders.append("Set-Cookie", value);
    if (response.status === 204) return new Response(null, { status: 204, headers: responseHeaders });
    const result = await response.json().catch(() => ({ erro: "Portal temporariamente indisponível." }));
    return Response.json(result, { status: response.status, headers: responseHeaders });
  } catch { return respond({ erro: "Portal temporariamente indisponível." }, 503); }
};
