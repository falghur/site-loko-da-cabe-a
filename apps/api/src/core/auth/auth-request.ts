import { ForbiddenException } from "@nestjs/common";
import { safeEqual } from "@platform/auth-security/security";
import { authSettings, sharedAdminAuthSettings } from "./auth.service.js";

export type AuthRequest = { headers: Record<string, string | undefined> };
export function requestHeader(request: AuthRequest, name: string): string | undefined {
  const value = request.headers[name];
  return typeof value === "string" ? value : undefined;
}

export function boundary(request: AuthRequest, mutation = false) {
  const key = requestHeader(request, "x-auth-bridge");
  const admin = sharedAdminAuthSettings();
  const settings = key && admin && safeEqual(key, admin.bridge) ? admin : authSettings();
  if (!key || !safeEqual(key, settings.bridge) || (mutation && requestHeader(request, "origin") !== settings.origin)) {
    throw new ForbiddenException("Solicitação não autorizada.");
  }
  return settings;
}

export function cookie(request: AuthRequest, name: string): string | undefined {
  return requestHeader(request, "cookie")?.split(";").map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
}

export function csrf(request: AuthRequest, expected: string) {
  const submitted = requestHeader(request, "x-csrf-token");
  if (!submitted || submitted.length > 128 || !safeEqual(submitted, expected)) {
    throw new ForbiddenException("Solicitação inválida.");
  }
}

export function cookieName(config: { secure: boolean; sharedAdmin: boolean }, kind: "session" | "login") {
  return `${config.secure ? "__Host-" : ""}${config.sharedAdmin ? "platform_admin_auth" : "platform_auth"}_${kind}`;
}

