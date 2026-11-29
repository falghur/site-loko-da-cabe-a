import type { APIRoute } from "astro";
import { Buffer } from "node:buffer";
import {
  authenticateAdmin,
  clearAccountLoginRateLimit,
  consumeLoginRateLimit,
  createAdminSession,
  isValidAdminEmail,
  normalizeAdminEmail,
} from "../../../lib/admin-auth";
import { centralAuthRequest, copyAuthCookies, usesCentralAuth } from "../../../lib/central-auth";
import { getAppSecurityConfig } from "../../../lib/environment";
import {
  isSameOriginRequest,
  loginCsrfCookieName,
  readCookie,
  serializeCookie,
  sessionCookieName,
  verifyLoginChallenge,
  SESSION_DURATION_SECONDS,
} from "../../../lib/security";

export const prerender = false;

function failedLoginResponse(request: Request, error: "1" | "limite"): Response {
  if (request.headers.get("accept")?.includes("application/json")) {
    return Response.json(
      { erro: error === "limite" ? "limite" : "credenciais" },
      { status: error === "limite" ? 429 : 401, headers: { "Cache-Control": "no-store, private" } },
    );
  }

  return new Response(null, {
    status: 303,
    headers: {
      Location: `/admin/login?erro=${error}`,
      "Cache-Control": "no-store, private",
    },
  });
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  let security;
  try {
    security = getAppSecurityConfig();
  } catch {
    return new Response("Autenticação administrativa indisponível.", { status: 503 });
  }

  if (!isSameOriginRequest(request, security.origin)) {
    return new Response("Solicitação inválida.", { status: 403 });
  }

  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/x-www-form-urlencoded") {
    return new Response("Solicitação inválida.", { status: 415 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 4_096) return new Response("Solicitação inválida.", { status: 413 });

  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return new Response("Solicitação inválida.", { status: 400 });
  }
  if (rawBody.length > 4_096) return new Response("Solicitação inválida.", { status: 413 });

  const form = new URLSearchParams(rawBody);
  const emailValues = form.getAll("email");
  const passwordValues = form.getAll("password");
  const csrfValues = form.getAll("csrf");
  const email = emailValues.length === 1 ? normalizeAdminEmail(emailValues[0] ?? "") : "";
  const password = passwordValues.length === 1 ? passwordValues[0] ?? "" : "";
  const csrf = csrfValues.length === 1 ? csrfValues[0] : undefined;
  if (usesCentralAuth()) {
    try {
      const upstream = await centralAuthRequest(request, "/auth/login", {
        address: clientAddress, csrf, payload: { email, password },
      });
      if (upstream.status === 429) return failedLoginResponse(request, "limite");
      if (upstream.status === 401 || upstream.status === 400) return failedLoginResponse(request, "1");
      if (upstream.status === 403) return new Response("Solicitação inválida.", { status: 403 });
      if (!upstream.ok) throw new Error("Autenticação indisponível.");
      const json = request.headers.get("accept")?.includes("application/json");
      const response = json
        ? Response.json({ redirectTo: "/admin" }, { headers: { Location: "/admin" } })
        : new Response(null, { status: 303, headers: { Location: "/admin" } });
      copyAuthCookies(upstream, response.headers);
      response.headers.append("Set-Cookie", serializeCookie(sessionCookieName(security.secureCookies), "", {
        secure: security.secureCookies, maxAge: 0,
      }));
      return response;
    } catch {
      return new Response("Autenticação administrativa indisponível.", { status: 503 });
    }
  }
  const loginCookieName = loginCsrfCookieName(security.secureCookies);

  if (
    !verifyLoginChallenge(
      security.secret,
      readCookie(request, loginCookieName),
      csrf,
    )
  ) {
    return new Response("Solicitação inválida.", { status: 403 });
  }

  if (!isValidAdminEmail(email) || Buffer.byteLength(password, "utf8") > 1_024 || !password) {
    return failedLoginResponse(request, "1");
  }

  try {
    if (await consumeLoginRateLimit(email, clientAddress, security.secret)) {
      return failedLoginResponse(request, "limite");
    }

    const admin = await authenticateAdmin(email, password);
    if (!admin) return failedLoginResponse(request, "1");

    await clearAccountLoginRateLimit(email, security.secret);
    const session = await createAdminSession(admin, security.secret);
    const wantsJson = request.headers.get("accept")?.includes("application/json") ?? false;
    const response = new Response(wantsJson ? JSON.stringify({ redirectTo: "/admin" }) : null, {
      status: wantsJson ? 200 : 303,
      headers: {
        "Cache-Control": "no-store, private",
        "Referrer-Policy": "no-referrer",
        ...(wantsJson
          ? { "Content-Type": "application/json; charset=utf-8", Location: "/admin" }
          : { Location: "/admin" }),
      },
    });
    response.headers.append(
      "Set-Cookie",
      serializeCookie(sessionCookieName(security.secureCookies), session.sessionToken, {
        secure: security.secureCookies,
        maxAge: SESSION_DURATION_SECONDS,
      }),
    );
    response.headers.append(
      "Set-Cookie",
      serializeCookie(loginCookieName, "", { secure: security.secureCookies, maxAge: 0, sameSite: "Strict" }),
    );
    return response;
  } catch {
    return new Response("Autenticação administrativa indisponível.", {
      status: 503,
      headers: { "Cache-Control": "no-store, private" },
    });
  }
};
