import type { APIRoute } from "astro";
import { publicOrganization } from "../../../../../features/catalog/live";

export const prerender = false;

export const POST: APIRoute = async ({ request, params, clientAddress }) => {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const reply = (status: number, erro: string) => Response.json({ erro }, { status, headers });
  const appOrigin = process.env.APP_ORIGIN;
  const bridge = process.env.AUTH_BRIDGE_KEY;
  const organizationId = publicOrganization();
  if (!appOrigin || !bridge || !organizationId) return reply(503, "Radar indisponível.");
  if (request.headers.get("origin") !== appOrigin ||
    request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
    return reply(403, "Solicitação inválida.");

  const path = params.action === "register" ? "" : params.action==="manage"?"/manage":params.action === "cancel" ? "/cancel" : null;
  if (path === null) return reply(404, "Operação inválida.");
  const reader = request.body?.getReader();
  if (!reader) return reply(400, "Formulário vazio.");
  const chunks: Uint8Array[] = [];
  let length = 0;
  let body: unknown;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 4096) {
        await reader.cancel();
        return reply(413, "Formulário muito longo.");
      }
      chunks.push(value);
    }
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return reply(400, "Formulário inválido.");
  }
  if (typeof body !== "object" || !body || Array.isArray(body)) return reply(400, "Formulário inválido.");
  try {
    const response = await fetch(new URL("/public/automotive/radar" + path, process.env.AUTH_INTERNAL_URL ?? "http://api:3000"), {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json", "x-auth-bridge": bridge,
        "x-auth-address": clientAddress, Origin: process.env.AUTH_ORIGIN ?? appOrigin },
      body: JSON.stringify({ ...body, organizationId }),
    });
    if (response.status >= 500) return reply(503, "Radar temporariamente indisponível.");
    return Response.json(await response.json(), { status: response.status, headers });
  } catch {
    return reply(503, "Radar temporariamente indisponível.");
  }
};
