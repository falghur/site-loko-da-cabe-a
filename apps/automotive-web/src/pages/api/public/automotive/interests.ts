import type { APIRoute } from "astro";
import { z } from "zod";
import { publicOrganization } from "../../../../features/catalog/live";

export const prerender = false;
const submission = z.strictObject({ trade:z.record(z.string(),z.unknown()).optional(),
  submissionKey: z.uuid(), vehicleSlug: z.string().max(120).nullable(), name: z.string().max(120),
  upcomingArrivalId: z.uuid().nullable().optional(),
  phone: z.string().max(32), email: z.string().max(254).nullable(), message: z.string().max(2000).nullable(),
  privacyAccepted: z.boolean(), honeypot: z.string().max(200).optional().default(""),
});

export const POST: APIRoute = async ({ request }) => {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const appOrigin = process.env.APP_ORIGIN;
  if (!appOrigin || request.headers.get("origin") !== appOrigin || request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return Response.json({ erro: "Solicitação inválida." }, { status: 403, headers });
  }
  const organizationId = publicOrganization();
  if (!organizationId) return Response.json({ erro: "O canal de atendimento ainda não está configurado." }, { status: 503, headers });
  const reader=request.body?.getReader();if(!reader)return Response.json({erro:"Requisição vazia."},{status:400,headers});
  const chunks:Uint8Array[]=[];let size=0;
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>820000)return Response.json({erro:"Limite de envio excedido."},{status:413,headers});chunks.push(value)}
  const raw=Buffer.concat(chunks).toString("utf8");
  if (Buffer.byteLength(raw) > 820000) return Response.json({ erro: "Formulário muito longo." }, { status: 413, headers });
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return Response.json({ erro: "Formulário inválido." }, { status: 400, headers }); }
  const parsedBody = typeof body === "object" && body !== null && "vehicleSlug" in body && (body as { vehicleSlug: unknown }).vehicleSlug === ""
    ? { ...(body as Record<string, unknown>), vehicleSlug: null }
    : body;
  const parsed = submission.safeParse(parsedBody);
  if (!parsed.success) return Response.json({ erro: "Revise os campos do formulário." }, { status: 400, headers });
  const bridge = process.env.AUTH_BRIDGE_KEY;
  const authOrigin = process.env.AUTH_ORIGIN ?? appOrigin;
  if (!bridge || !/^[A-Za-z0-9_-]{43}$/.test(bridge)) return Response.json({ erro: "Canal de atendimento indisponível." }, { status: 503, headers });
  try {
    const api = process.env.AUTH_INTERNAL_URL ?? "http://api:3000";
    const upstream = await fetch(new URL("/public/automotive/leads", api), {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json", "x-auth-bridge": bridge, Origin: authOrigin },
      body: JSON.stringify({ ...parsed.data, organizationId }),
    });
    const result: unknown = await upstream.json().catch(() => ({ erro: "Solicitação temporariamente indisponível." }));
    return Response.json(result, { status: upstream.status, headers });
  } catch {
    return Response.json({ erro: "Não foi possível enviar agora. Tente novamente." }, { status: 503, headers });
  }
};
