import type { AuthenticatedAdmin } from "./admin-auth";
import { getAppSecurityConfig } from "./environment";
import { readCookie } from "./security";

export function usesCentralAuth() {
  const mode = process.env.AUTOMOTIVE_AUTH_MODE ?? "legacy";
  if (mode !== "legacy" && mode !== "core") throw new Error("Modo de autenticação inválido.");
  return mode === "core";
}

function organizationId() {
  const value = process.env.AUTOMOTIVE_AUTH_ORGANIZATION_ID;
  if (!value || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)) {
    throw new Error("Organização Automotive não configurada.");
  }
  return value.toLowerCase();
}

export async function centralAuthRequest(request: Request, path: string, options?: {
  csrf?: string;
  payload?: { email: string; password: string };
  address?: string;
}) {
  const key = process.env.AUTH_BRIDGE_KEY;
  const origin = process.env.AUTH_INTERNAL_URL ?? "http://api:3000";
  const config = getAppSecurityConfig();
  if (!key || !/^[A-Za-z0-9_-]{43}$/.test(key)) throw new Error("Ponte de autenticação indisponível.");
  const headers = new Headers({ "x-auth-bridge": key });
  const forwarded = [];
  for (const kind of ["session", "login"]) {
    const name = `${config.secureCookies ? "__Host-" : ""}platform_auth_${kind}`;
    const value = readCookie(request, name);
    if (value && /^[A-Za-z0-9_.-]{1,256}$/.test(value)) forwarded.push(`${name}=${value}`);
  }
  if (forwarded.length) headers.set("Cookie", forwarded.join("; "));
  const submittedOrigin = request.headers.get("origin");
  if (submittedOrigin) headers.set("Origin", submittedOrigin);
  if (options?.csrf) headers.set("x-csrf-token", options.csrf);
  if (options?.address) headers.set("x-auth-address", options.address);
  if (options?.payload) headers.set("Content-Type", "application/json");
  return fetch(new URL(path, origin), {
    headers,
    method: options ? "POST" : "GET",
    body: options?.payload ? JSON.stringify({ ...options.payload, organizationId: organizationId() }) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(4_000),
  });
}

export async function centralAdminSession(request: Request): Promise<AuthenticatedAdmin | undefined> {
  const response = await centralAuthRequest(request, `/auth/automotive/${organizationId()}`);
  if (response.status === 401 || response.status === 403) return undefined;
  if (!response.ok) throw new Error("Autenticação central indisponível.");
  return await response.json() as AuthenticatedAdmin;
}

export function copyAuthCookies(source: Response, target: Headers) {
  for (const cookie of source.headers.getSetCookie()) target.append("Set-Cookie", cookie);
}
