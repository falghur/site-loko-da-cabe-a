import { Buffer } from "node:buffer";
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SESSION_DURATION_SECONDS = 8 * 60 * 60;
export const LOGIN_CHALLENGE_DURATION_SECONDS = 15 * 60;

export interface LoginChallenge {
  token: string;
  signedCookie: string;
}

export function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.byteLength === rightBuffer.byteLength && timingSafeEqual(leftBuffer, rightBuffer);
}

export function hashSecret(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function sessionTokenHash(token: string): string {
  return hashSecret(token);
}

export function createSessionCsrfToken(secret: Uint8Array, sessionId: string, sessionToken: string): string {
  return createHmac("sha256", secret).update(`admin-csrf:${sessionId}:${sessionToken}`).digest("base64url");
}

export function createLoginChallenge(secret: Uint8Array, now = Date.now()): LoginChallenge {
  const timestamp = Math.floor(now / 1000).toString();
  const nonce = randomBytes(32).toString("base64url");
  const token = `${timestamp}.${nonce}`;
  const signature = createHmac("sha256", secret).update(`login-csrf:${token}`).digest("base64url");
  return { token, signedCookie: `${token}.${signature}` };
}

export function verifyLoginChallenge(
  secret: Uint8Array,
  cookieValue: string | undefined,
  submittedToken: string | undefined,
  now = Date.now(),
): boolean {
  if (!cookieValue || !submittedToken || cookieValue.length > 256 || submittedToken.length > 128) return false;

  const parts = cookieValue.split(".");
  if (parts.length !== 3) return false;

  const [timestamp, nonce, signature] = parts;
  if (!/^\d{1,12}$/.test(timestamp) || !/^[A-Za-z0-9_-]{43}$/.test(nonce)) return false;

  const issuedAt = Number(timestamp);
  const nowSeconds = Math.floor(now / 1000);
  if (issuedAt > nowSeconds + 30 || nowSeconds - issuedAt > LOGIN_CHALLENGE_DURATION_SECONDS) return false;

  const expected = createHmac("sha256", secret).update(`login-csrf:${timestamp}.${nonce}`).digest("base64url");
  return safeEqual(signature, expected) && safeEqual(submittedToken, `${timestamp}.${nonce}`);
}

export function isSameOriginRequest(request: Request, appOrigin: string): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === appOrigin && origin === appOrigin;
  } catch {
    return false;
  }
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;

  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }

  return undefined;
}

export function sessionCookieName(secure: boolean): string {
  return secure ? "__Host-prime_admin_session" : "prime_admin_session";
}

export function loginCsrfCookieName(secure: boolean): string {
  return secure ? "__Host-prime_admin_login_csrf" : "prime_admin_login_csrf";
}

export function serializeCookie(
  name: string,
  value: string,
  options: { secure: boolean; maxAge: number; httpOnly?: boolean; sameSite?: "Lax" | "Strict" },
): string {
  const pieces = [
    `${name}=${value}`,
    "Path=/",
    `Max-Age=${Math.max(0, Math.floor(options.maxAge))}`,
    `SameSite=${options.sameSite ?? "Lax"}`,
  ];
  if (options.httpOnly !== false) pieces.push("HttpOnly");
  if (options.secure) pieces.push("Secure");
  return pieces.join("; ");
}

export function createOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}
