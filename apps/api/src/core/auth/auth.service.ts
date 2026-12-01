import { ForbiddenException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { createHmac, randomUUID } from "node:crypto";
import { sql } from "@platform/database";
import { normalizeAdminEmail, isValidAdminEmail } from "@platform/auth-security/admin-input";
import { verifyAdminPassword } from "@platform/auth-security/password-hash";
import { createOpaqueToken, createSessionCsrfToken, hashSecret, safeEqual } from "@platform/auth-security/security";
import { DatabaseService } from "../database/database.service.js";

const ACCESS = "automotive.admin.access";
export const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

type SessionRow = {
  id: string; user_id: string; name: string; email: string; organization_id: string | null;
  csrf_token_hash: string; platform_admin: boolean;
};
type Membership = {
  id: string;
  name: string;
  role: string;
  kind: "automotive" | "martial_arts" | null;
  automotiveAccess: boolean;
  permissions: string[];
};

export function authSettings() {
  const origin = process.env.AUTH_ORIGIN ?? "http://localhost:4321";
  const url = new URL(origin);
  const secret = authSecret();
  const raw = secret.toString("base64url");
  const bridge = process.env.AUTH_BRIDGE_KEY ?? "";
  if (origin !== url.origin || !["http:", "https:"].includes(url.protocol) ||
      url.hostname !== "automotive.localhost" ||
      bridge === raw || !/^[A-Za-z0-9_-]{43}$/.test(bridge)) {
    throw new Error("Configuração de autenticação local inválida.");
  }
  return { origin, bridge, secure: url.protocol === "https:", sharedAdmin: false };
}

export function authSecret() {
  const raw = process.env.AUTH_SECRET ?? "";
  const secret = Buffer.from(raw, "base64url");
  if (secret.length !== 32 || raw !== secret.toString("base64url")) {
    throw new Error("Segredo de autenticação inválido.");
  }
  return secret;
}

export function sharedAdminAuthSettings() {
  const origin = process.env.ADMIN_AUTH_ORIGIN ?? "";
  const bridge = process.env.ADMIN_AUTH_BRIDGE_KEY ?? "";
  const url = URL.parse(origin);
  if (url?.origin !== origin || url.protocol !== "http:" || url.hostname !== "admin.localhost" ||
      !/^[A-Za-z0-9_-]{43}$/.test(bridge) || bridge === process.env.AUTH_BRIDGE_KEY ||
      bridge === process.env.AUTH_SECRET) return null;
  return { origin, bridge, secure: false, sharedAdmin: true };
}

@Injectable()
export class AuthService {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  private get db() { return this.database.connections.core.db; }

  async login(email: string, password: string, address: string, organizationId?: string) {
    const secret = authSecret();
    const normalized = normalizeAdminEmail(email);
    const keys = [`email:${normalized}`, `address:${address}`]
      .map((key) => createHmac("sha256", secret).update(key).digest("hex")).sort();
    const limited = await this.db.transaction(async (tx) => {
      await tx.execute(sql`DELETE FROM platform.login_limits WHERE key_hash IN (
        SELECT key_hash FROM platform.login_limits WHERE opened_at < now() - interval '1 day' LIMIT 32 FOR UPDATE SKIP LOCKED
      )`);
      const limits = [];
      for (const key of keys) {
        const result = await tx.execute<{ attempts: number }>(sql`
          INSERT INTO platform.login_limits (key_hash, attempts, opened_at) VALUES (${key}, 1, now())
          ON CONFLICT (key_hash) DO UPDATE SET
            attempts = CASE WHEN platform.login_limits.opened_at <= now() - interval '15 minutes' THEN 1
                            ELSE least(platform.login_limits.attempts + 1, 10) END,
            opened_at = CASE WHEN platform.login_limits.opened_at <= now() - interval '15 minutes' THEN now()
                             ELSE platform.login_limits.opened_at END
          RETURNING attempts`);
        limits.push(result.rows[0].attempts);
      }
      return limits.some((attempts) => attempts >= 10);
    });
    if (limited) return { status: "limited" as const };

    const user = isValidAdminEmail(normalized) ? (await this.db.execute<{
      id: string; password_hash: string; is_active: boolean;
    }>(sql`SELECT id, password_hash, is_active FROM platform.users WHERE email = ${normalized}`)).rows[0] : undefined;
    const valid = await verifyAdminPassword(user?.password_hash, password);
    if (!valid || !user?.is_active) return { status: "invalid" as const };

    if (organizationId) await this.requireMembership(user.id, organizationId, true);
    const accountKey = createHmac("sha256", secret).update(`email:${normalized}`).digest("hex");
    await this.db.execute(sql`DELETE FROM platform.login_limits WHERE key_hash = ${accountKey}`);
    const id = randomUUID();
    const token = createOpaqueToken();
    const csrf = createSessionCsrfToken(secret, id, token);
    await this.db.execute(sql`
      INSERT INTO platform.sessions (id, user_id, token_hash, csrf_token_hash, organization_id, expires_at)
      VALUES (${id}, ${user.id}, ${hashSecret(token)}, ${hashSecret(csrf)}, ${organizationId ?? null}, now() + interval '8 hours')
    `);
    return { status: "ok" as const, token };
  }

  async session(token: string | undefined) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new UnauthorizedException("Autenticação necessária.");
    const { rows: [row] } = await this.db.execute<SessionRow>(sql`
      SELECT s.id, s.user_id, u.name, u.email, s.organization_id, s.csrf_token_hash,
             EXISTS (SELECT 1 FROM platform.platform_administrators a WHERE a.user_id = u.id) AS platform_admin
      FROM platform.sessions s JOIN platform.users u ON u.id = s.user_id
      WHERE s.token_hash = ${hashSecret(token)} AND s.audience = 'admin'
        AND s.revoked_at IS NULL AND s.expires_at > now() AND u.is_active
    `);
    if (!row) throw new UnauthorizedException("Autenticação necessária.");
    const csrf = createSessionCsrfToken(authSecret(), row.id, token);
    if (!safeEqual(hashSecret(csrf), row.csrf_token_hash)) throw new UnauthorizedException("Autenticação necessária.");
    return { row, csrf };
  }

  async organizations(userId: string): Promise<Membership[]> {
    const { rows } = await this.db.execute<Membership>(sql`
      SELECT o.id, o.name, o.kind, m.role_key AS role,
             o.kind IS NOT DISTINCT FROM 'automotive' AND EXISTS (SELECT 1 FROM platform.role_permissions rp
                     WHERE rp.role_key = m.role_key AND rp.permission_key = ${ACCESS}) AS "automotiveAccess",
             CASE WHEN o.kind = 'automotive' THEN ARRAY(
               SELECT rp.permission_key FROM platform.role_permissions rp
               WHERE rp.role_key = m.role_key AND rp.permission_key LIKE 'automotive.%' ORDER BY rp.permission_key
             ) WHEN o.kind = 'martial_arts' THEN ARRAY(
               SELECT rp.permission_key FROM platform.role_permissions rp
               WHERE rp.role_key = m.role_key AND rp.permission_key LIKE 'martial_arts.%' ORDER BY rp.permission_key
             ) ELSE ARRAY[]::text[] END AS permissions
      FROM platform.memberships m JOIN platform.organizations o ON o.id = m.organization_id
      WHERE m.user_id = ${userId} AND m.is_active
      ORDER BY o.id
    `);
    return rows;
  }

  async requireMembership(userId: string, organizationId: string, administrative = false) {
    const membership = (await this.organizations(userId)).find(({ id }) => id === organizationId);
    if (!membership || (administrative && !membership.automotiveAccess)) throw new ForbiddenException("Acesso não autorizado.");
    return membership;
  }

  async select(sessionId: string, userId: string, organizationId: string) {
    await this.requireMembership(userId, organizationId);
    await this.db.execute(sql`UPDATE platform.sessions SET organization_id = ${organizationId}
      WHERE id = ${sessionId} AND revoked_at IS NULL AND expires_at > now()`);
  }

  async logout(sessionId: string) {
    await this.db.execute(sql`UPDATE platform.sessions SET revoked_at = now() WHERE id = ${sessionId} AND revoked_at IS NULL`);
  }
}
