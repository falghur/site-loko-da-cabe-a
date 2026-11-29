import type { APIRoute } from "astro";
import { revokeAdminSession } from "../../../lib/admin-auth";
import { centralAuthRequest, copyAuthCookies, usesCentralAuth } from "../../../lib/central-auth";
import { getAppSecurityConfig } from "../../../lib/environment";
import { serializeCookie, sessionCookieName } from "../../../lib/security";

export const prerender = false;

export const POST: APIRoute = async ({ locals, request }) => {
  let security;
  try {
    security = getAppSecurityConfig();
  } catch {
    return new Response("Autenticação administrativa indisponível.", { status: 503 });
  }

  const session = locals.admin;
  if (!session) return Response.json({ erro: "Autenticação necessária." }, { status: 401 });

  try {
    if (usesCentralAuth()) {
      const result = await centralAuthRequest(request, "/auth/logout", { csrf: session.csrfToken });
      if (!result.ok) return new Response("Não foi possível encerrar a sessão.", { status: result.status });
      const response = new Response(null, { status: 303, headers: { Location: "/admin/login?saiu=1" } });
      copyAuthCookies(result, response.headers);
      return response;
    }
    await revokeAdminSession(session.sessionId);
  } catch {
    return new Response("Não foi possível encerrar a sessão.", { status: 503 });
  }

  const response = new Response(null, {
    status: 303,
    headers: { Location: "/admin/login?saiu=1", "Cache-Control": "no-store, private" },
  });
  response.headers.append(
    "Set-Cookie",
    serializeCookie(sessionCookieName(security.secureCookies), "", { secure: security.secureCookies, maxAge: 0 }),
  );
  return response;
};
