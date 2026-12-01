import type { APIRoute } from "astro";

export async function proxyRegistration(request: Request, endpoint: "campaign" | "submit") {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const respond = (body: unknown, status: number) => Response.json(body, { status, headers });
  const origin = process.env.MARTIAL_ARTS_APP_ORIGIN;
  const bridge = process.env.AUTH_BRIDGE_KEY;
  if (!origin || request.headers.get("origin") !== origin || request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return respond({ erro: "Solicitação inválida." }, 403);
  }
  if (!bridge || !/^[A-Za-z0-9_-]{43}$/.test(bridge)) return respond({ erro: "Canal temporariamente indisponível." }, 503);
  const reader = request.body?.getReader();
  if (!reader) return respond({ erro: "Formulário inválido." }, 400);
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 16_000) { await reader.cancel(); return respond({ erro: "Formulário muito longo." }, 413); }
    chunks.push(value);
  }
  let body: unknown;
  try {
    const bytes = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch { return respond({ erro: "Formulário inválido." }, 400); }
  try {
    const response = await fetch(new URL(`/public/martial-arts/registrations/${endpoint}`, process.env.MARTIAL_ARTS_PUBLIC_API_ORIGIN ?? "http://api:3000"), {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json", "x-auth-bridge": bridge, Origin: origin },
      body: JSON.stringify(body),
    });
    const result: unknown = await response.json().catch(() => ({ erro: "Solicitação temporariamente indisponível." }));
    return respond(result, response.status);
  } catch { return respond({ erro: "Não foi possível enviar agora. Tente novamente." }, 503); }
}

export const registrationCampaignProxy: APIRoute = ({ request }) => proxyRegistration(request, "campaign");
export const registrationSubmitProxy: APIRoute = ({ request }) => proxyRegistration(request, "submit");
