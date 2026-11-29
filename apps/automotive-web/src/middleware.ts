import { defineMiddleware } from "astro:middleware";
import { centralAdminSession, usesCentralAuth } from "./lib/central-auth";
import { loadAdminSession } from "./lib/admin-auth";
import { getAppSecurityConfig } from "./lib/environment";
import {
  isSameOriginRequest,
  readCookie,
  sessionCookieName,
} from "./lib/security";
import { timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";

const SAFE_METHODS = new Set(["GET", "HEAD"]);

function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/api/admin" || pathname.startsWith("/api/admin/");
}

function isLoginPath(pathname: string): boolean {
  return pathname === "/admin/login" || pathname === "/admin/login/";
}

function isLoginEndpoint(pathname: string): boolean {
  return pathname === "/api/admin/login" || pathname === "/api/admin/login/";
}

function secureAdminResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store, private");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  // Native same-origin POST forms must retain their Origin header.
  headers.set("Referrer-Policy", "same-origin");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function forbidden(message = "Solicitação inválida."): Response {
  return new Response(message, {
    status: 403,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
}

function sameToken(left: string, right: string): boolean {
  const leftBytes = Buffer.from(left);
  const rightBytes = Buffer.from(right);
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

async function submittedCsrfToken(request: Request): Promise<string | undefined> {
  const headerToken = request.headers.get("x-csrf-token");
  if (headerToken) return headerToken.length <= 128 ? headerToken : undefined;

  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/x-www-form-urlencoded" && contentType !== "multipart/form-data") return undefined;

  try {
    const form = await request.clone().formData();
    const value = form.get("csrf");
    return typeof value === "string" && value.length <= 128 ? value : undefined;
  } catch {
    return undefined;
  }
}

export const onRequest = defineMiddleware(async (context, next) => {
  const pathname = context.url.pathname;
  if (!isAdminPath(pathname)) return next();

  let security;
  let central;
  try {
    security = getAppSecurityConfig();
    central = usesCentralAuth();
    if (central && new URL(security.origin).hostname !== "automotive.localhost") {
      throw new Error("A autenticação central requer o host dedicado.");
    }
  } catch {
    return secureAdminResponse(new Response("Autenticação administrativa indisponível.", { status: 503 }));
  }

  if (central && context.url.origin !== security.origin) {
    if (!SAFE_METHODS.has(context.request.method)) return secureAdminResponse(forbidden());
    return secureAdminResponse(Response.redirect(new URL(pathname + context.url.search, security.origin), 303));
  }

  const isPublicLoginPost = isLoginEndpoint(pathname) && context.request.method === "POST";
  if ((isLoginPath(pathname) && SAFE_METHODS.has(context.request.method)) || isPublicLoginPost) {
    return secureAdminResponse(await next());
  }

  let csrfToken: string | undefined;
  if (!SAFE_METHODS.has(context.request.method)) {
    if (!isSameOriginRequest(context.request, security.origin)) return secureAdminResponse(forbidden());
    csrfToken = await submittedCsrfToken(context.request);
    if (!csrfToken) return secureAdminResponse(forbidden());
  }

  const sessionToken = readCookie(context.request, sessionCookieName(security.secureCookies));
  let admin;
  try {
    admin = central
      ? await centralAdminSession(context.request)
      : sessionToken ? await loadAdminSession(sessionToken, security.secret) : undefined;
  } catch {
    return secureAdminResponse(new Response("Autenticação administrativa indisponível.", { status: 503 }));
  }

  if (!admin) {
    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
      return secureAdminResponse(Response.redirect(new URL("/admin/login", security.origin), 303));
    }
    return secureAdminResponse(
      Response.json({ erro: "Autenticação necessária." }, { status: 401 }),
    );
  }

  if (!SAFE_METHODS.has(context.request.method) && !sameToken(csrfToken ?? "", admin.csrfToken)) {
    return secureAdminResponse(forbidden());
  }

  context.locals.admin = admin;
  return secureAdminResponse(await next());
});
