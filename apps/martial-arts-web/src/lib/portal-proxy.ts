import type { APIRoute } from "astro";

type Endpoint = { method: "GET" | "POST"; apiPath: string; body: boolean; binary?: boolean };
const endpoints: Record<string, Endpoint> = {
  "push/settings": { method: "GET", apiPath: "/portal/push/settings", body: false },
  "push/register": { method: "POST", apiPath: "/portal/push/register", body: true },
  "push/remove": { method: "POST", apiPath: "/portal/push/remove", body: true },
  "auth/challenge": { method: "GET", apiPath: "/portal/auth/challenge", body: false },
  "auth/login": { method: "POST", apiPath: "/portal/auth/login", body: true },
  "auth/me": { method: "GET", apiPath: "/portal/auth/me", body: false },
  "auth/logout": { method: "POST", apiPath: "/portal/auth/logout", body: false },
  "auth/activation/inspect": { method: "POST", apiPath: "/portal/auth/activation/inspect", body: true },
  "auth/activation/complete": { method: "POST", apiPath: "/portal/auth/activation/complete", body: true },
  "auth/recovery/request": { method: "POST", apiPath: "/portal/auth/recovery/request", body: true },
  "auth/recovery/complete": { method: "POST", apiPath: "/portal/auth/recovery/complete", body: true },
  "auth/password/change": { method: "POST", apiPath: "/portal/auth/password/change", body: true },
  "dependents": { method: "GET", apiPath: "/portal/dependents", body: false },
  "financial": { method: "GET", apiPath: "/portal/financial", body: false },
  "notifications": { method: "GET", apiPath: "/portal/notifications", body: false },
  "notifications/read-all": { method: "POST", apiPath: "/portal/notifications/read-all", body: false },
};

function resolveEndpoint(action: string | undefined): Endpoint | undefined {
  if (!action || action.length > 180 || action.includes("..")) return undefined;
  const fixed = endpoints[action];
  if (fixed) return fixed;
  const contract = /^dependents\/([0-9a-f-]{36})\/contract(?:\/(requests)(?:\/([0-9a-f-]{36})\/(cancel))?)?$/i.exec(action);
  if (contract) return { method: contract[2] ? "POST" : "GET", apiPath: `/portal/${action}`, body: Boolean(contract[2] && !contract[4]) };
  const readNotification = /^notifications\/read\/([0-9a-f-]{36})$/i.exec(action);
  if (readNotification) return { method: "POST", apiPath: `/portal/${action}`, body: false };
  if (/^(?:study[/][0-9a-f-]{36}(?:[/][0-9a-f-]{36})?|(?:referrals|experience)[/][0-9a-f-]{36})$/i.test(action)) return {method:"POST",apiPath:`/portal/${action}`,body:true};
  if (/^curricula[/][0-9a-f-]{36}$/i.test(action)) return {method:"GET",apiPath:`/portal/${action}`,body:false};
  if (/^curricula([/][0-9a-f-]{36}){3}$/i.test(action)) return {method:"POST",apiPath:`/portal/${action}`,body:true};
  if (/^training-library\/[0-9a-f-]{36}\/materials\/[0-9a-f-]{36}\/progress\/[0-9a-f-]{36}$/i.test(action)) return {method:"POST",apiPath:`/portal/${action}`,body:true};
  const library = /^training-library\/([0-9a-f-]{36})(?:\/materials\/([0-9a-f-]{36})\/assets\/([0-9a-f-]{36})\/(content|thumbnail))?$/i.exec(action);
  if (library) return { method: "GET", apiPath: `/portal/${action}`, body: false };
  const routineSession = /^training-routines\/([0-9a-f-]{36})(?:\/sessions(?:\/([0-9a-f-]{36})(?:\/exercises\/([0-9a-f-]{36})\/complete|\/finish))?)?$/i.exec(action);
  if (routineSession) {
    const suffix = action.slice(`training-routines/${routineSession[1]}`.length);
    if (!suffix) return { method: "GET", apiPath: `/portal/${action}`, body: false };
    if (suffix === "/sessions") return { method: "POST", apiPath: `/portal/${action}`, body: true };
    if (/^\/sessions\/[0-9a-f-]{36}\/exercises\/[0-9a-f-]{36}\/complete$/i.test(suffix) ||
        /^\/sessions\/[0-9a-f-]{36}\/finish$/i.test(suffix)) return { method: "POST", apiPath: `/portal/${action}`, body: false };
  }
  const checkIn = /^dependents\/([0-9a-f-]{36})\/check-in(\/confirm)?$/i.exec(action);
  if (checkIn) return {method:checkIn[2]?"POST":"GET",apiPath:"/portal/"+action,body:!!checkIn[2]};
  const events = /^dependents\/([0-9a-f-]{36})\/events(?:\/([0-9a-f-]{36})\/registrations)?$/i.exec(action);
  if (events) return { method: events[2] ? "POST" : "GET", apiPath: `/portal/${action}`, body: Boolean(events[2]) };
  const certificates = /^dependents\/([0-9a-f-]{36})\/certificates(?:\/([0-9a-f-]{36})\/pdf)?$/i.exec(action);
  if (certificates) return { method: "GET", apiPath: `/portal/${action}`, body: false, binary: Boolean(certificates[2]) };
  const match = /^dependents\/([0-9a-f-]{36})\/(profile|card|academic|attendance|schedule|progression|achievements)$/i.exec(action);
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
  const target = new URL(endpoint.apiPath, apiOrigin);
  if (endpoint.apiPath === "/portal/notifications" && new URL(request.url).searchParams.get("unread") === "true") {
    target.searchParams.set("unread", "true");
  }
  if (endpoint.apiPath === "/portal/notifications") {
    const before = new URL(request.url).searchParams.get("before");
    if (before) target.searchParams.set("before", before);
  }
  const forwarded = new Headers({ "x-auth-bridge": bridge });
  if (isMutation) {
    forwarded.set("Origin", origin);
    if (endpoint.body) forwarded.set("Content-Type", "application/json");
    const csrf = request.headers.get("x-csrf-token");
    if (csrf) forwarded.set("x-csrf-token", csrf);
  }
  const cookie = request.headers.get("cookie");
  if (cookie) forwarded.set("cookie", cookie);
  const range = request.headers.get("range");
  if (range && /^bytes=\d*-\d*(,\d*-\d*)*$/.test(range)) forwarded.set("range", range);
  if (clientAddress && clientAddress.length < 128) forwarded.set("x-auth-address", clientAddress);

  try {
    const response = await fetch(target, {
      method: endpoint.method, headers: forwarded, ...(body === undefined ? {} : { body }),
      redirect: "error", signal: AbortSignal.timeout(7000),
    });
    const responseHeaders = new Headers(headers);
    for (const value of response.headers.getSetCookie()) responseHeaders.append("Set-Cookie", value);
    if (response.status === 204) return new Response(null, { status: 204, headers: responseHeaders });
    const isLibraryFile = /\/portal\/training-library\//.test(endpoint.apiPath) && endpoint.apiPath.includes("/assets/");
    if (endpoint.binary || isLibraryFile) {
      const fileHeaders = new Headers(headers);
      for (const name of ["Content-Type", "Content-Length", "Content-Disposition", "Content-Range", "Accept-Ranges", "Content-Security-Policy"]) {
        const value = response.headers.get(name); if (value) fileHeaders.set(name, value);
      }
      return new Response(response.body, { status: response.status, headers: fileHeaders });
    }
    const result = await response.json().catch(() => ({ erro: "Portal temporariamente indisponível." }));
    return Response.json(result, { status: response.status, headers: responseHeaders });
  } catch { return respond({ erro: "Portal temporariamente indisponível." }, 503); }
};
