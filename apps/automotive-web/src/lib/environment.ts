import { Buffer } from "node:buffer";

export interface AppSecurityConfig {
  origin: string;
  secret: Buffer;
  secureCookies: boolean;
}

export function getAppSecurityConfig(): AppSecurityConfig {
  const rawOrigin = process.env.APP_ORIGIN?.trim();
  const rawSecret = process.env.APP_SECRET?.trim();

  if (!rawOrigin || !rawSecret) {
    throw new Error("Configuração de segurança ausente.");
  }

  let originUrl: URL;
  try {
    originUrl = new URL(rawOrigin);
  } catch {
    throw new Error("APP_ORIGIN inválido.");
  }

  if (
    !["http:", "https:"].includes(originUrl.protocol) ||
    originUrl.username ||
    originUrl.password ||
    originUrl.pathname !== "/" ||
    originUrl.search ||
    originUrl.hash
  ) {
    throw new Error("APP_ORIGIN deve conter somente a origem pública da aplicação.");
  }

  const secret = Buffer.from(rawSecret, "base64url");
  if (!/^[A-Za-z0-9_-]{43,}$/.test(rawSecret) || secret.byteLength < 32 || secret.toString("base64url") !== rawSecret) {
    throw new Error("APP_SECRET deve conter ao menos 32 bytes aleatórios em base64url.");
  }

  const secureCookies = originUrl.protocol === "https:";
  if (process.env.NODE_ENV === "production" && !secureCookies) {
    throw new Error("APP_ORIGIN precisa usar HTTPS em produção.");
  }

  return { origin: originUrl.origin, secret, secureCookies };
}
