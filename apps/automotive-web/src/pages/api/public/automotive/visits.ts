import type { APIRoute } from "astro";
import { z } from "zod";
import { publicOrganization } from "../../../../features/catalog/live";

export const prerender = false;
const submission = z.strictObject({ submissionKey: z.uuid(), name: z.string().trim().min(1).max(120), phone: z.string().trim().min(8).max(32),
  email: z.string().trim().max(254).nullable(), purpose: z.enum(["store", "vehicle", "negotiation", "trade_in", "other"]),
  vehicleId: z.uuid().nullable(), upcomingArrivalId: z.uuid().nullable(), desiredAt: z.iso.datetime({ offset: true }),
  additional:z.array(z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(120)).max(9).optional(),
  vehicleSlug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120).nullable().optional(),
  observations: z.string().trim().max(2000).nullable(), privacyAccepted: z.literal(true), honeypot: z.string().max(200).optional().default("") });

export const POST: APIRoute = async ({ request }) => {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  const appOrigin = process.env.APP_ORIGIN;
  if (!appOrigin || request.headers.get("origin") !== appOrigin || request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    return Response.json({ erro: "Solicitação inválida." }, { status: 403, headers });
  }
  const organizationId = publicOrganization();
  if (!organizationId) return Response.json({ erro: "O agendamento ainda não está configurado." }, { status: 503, headers });
  const raw = await request.text();
  if (Buffer.byteLength(raw) > 10_000) return Response.json({ erro: "Formulário muito longo." }, { status: 413, headers });
  let body: unknown; try { body = JSON.parse(raw); } catch { return Response.json({ erro: "Formulário inválido." }, { status: 400, headers }); }
  const parsed = submission.safeParse(body);
  if (!parsed.success) return Response.json({ erro: "Revise os campos do formulário." }, { status: 400, headers });
  const bridge = process.env.AUTH_BRIDGE_KEY, authOrigin = process.env.AUTH_ORIGIN ?? appOrigin;
  if (!bridge || !/^[A-Za-z0-9_-]{43}$/.test(bridge)) return Response.json({ erro: "Canal de agendamento indisponível." }, { status: 503, headers });
  try {
    const api = process.env.AUTH_INTERNAL_URL ?? "http://api:3000";
    const upstream = await fetch(new URL(`/public/automotive/${organizationId}/visits`, api), { method: "POST", redirect: "error", signal: AbortSignal.timeout(6000),
      headers: { "Content-Type": "application/json", "x-auth-bridge": bridge, Origin: authOrigin }, body: JSON.stringify(parsed.data) });
    const result: unknown = await upstream.json().catch(() => ({ erro: "Agendamento temporariamente indisponível." }));
    return Response.json(result, { status: upstream.status, headers });
  } catch { return Response.json({ erro: "Não foi possível enviar agora. Tente novamente." }, { status: 503, headers }); }
};
