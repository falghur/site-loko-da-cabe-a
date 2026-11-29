import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { getDatabasePool } from "./database";
import { hashSecret, sessionTokenHash, createOpaqueToken, createSessionCsrfToken } from "./security";
import { normalizeAdminEmail } from "./admin-input";
import { verifyAdminPassword } from "./password-hash";
export { isValidAdminEmail, normalizeAdminEmail, validateAdminPassword } from "./admin-input";
export { hashAdminPassword } from "./password-hash";
const LOGIN_LIMIT = 10;
const LOGIN_WINDOW_SECONDS = 15 * 60;
let cleanupTick = 0;

export interface AdminIdentity {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface AuthenticatedAdmin extends AdminIdentity {
  sessionId: string;
  csrfToken: string;
}

interface AdminRow extends AdminIdentity {
  password_hash: string;
  is_active: boolean;
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

export async function authenticateAdmin(email: string, password: string): Promise<AdminIdentity | undefined> {
  const normalizedEmail = normalizeAdminEmail(email);
  const result = await getDatabasePool().query<AdminRow>(
    `SELECT id, name, email, role, password_hash, is_active
       FROM admin_users
      WHERE email = $1
      LIMIT 1`,
    [normalizedEmail],
  );
  const admin = result.rows[0];
  const passwordMatches = await verifyAdminPassword(admin?.password_hash, password);

  if (!admin || !admin.is_active || admin.role !== "admin" || !passwordMatches) return undefined;
  return { id: admin.id, name: admin.name, email: admin.email, role: admin.role };
}

export async function consumeLoginRateLimit(
  email: string,
  clientAddress: string | undefined,
  secret: Uint8Array,
): Promise<boolean> {
  const pool = getDatabasePool();
  const identifiers = [
    createHmac("sha256", secret).update(`login-rate:email:${normalizeAdminEmail(email)}`).digest("hex"),
    createHmac("sha256", secret).update(`login-rate:ip:${clientAddress || "unknown"}`).digest("hex"),
  ];
  const client = await pool.connect();
  let limited = false;
  try {
    await client.query("BEGIN");
    const clock = await client.query<{ now: Date }>("SELECT now() AS now");
    const now = clock.rows[0]?.now ?? new Date();
    for (const keyHash of identifiers) {
      await client.query(
        `INSERT INTO admin_login_limits (key_hash, attempts, window_started_at, last_attempt_at)
         VALUES ($1, 0, $2, $2)
         ON CONFLICT (key_hash) DO NOTHING`,
        [keyHash, now],
      );
      const currentResult = await client.query<{
        attempts: number;
        window_started_at: Date;
        blocked_until: Date | null;
      }>(
        `SELECT attempts, window_started_at, blocked_until
           FROM admin_login_limits
          WHERE key_hash = $1
          FOR UPDATE`,
        [keyHash],
      );
      const current = currentResult.rows[0];
      if (!current) throw new Error("Registro do limitador indisponível.");

      if (current.blocked_until && current.blocked_until > now) {
        limited = true;
        await client.query("UPDATE admin_login_limits SET last_attempt_at = $2 WHERE key_hash = $1", [keyHash, now]);
        continue;
      }

      const windowExpired = current.window_started_at.getTime() <= now.getTime() - LOGIN_WINDOW_SECONDS * 1_000;
      const attempts = windowExpired ? 1 : current.attempts + 1;
      const blockedUntil = attempts >= LOGIN_LIMIT ? new Date(now.getTime() + LOGIN_WINDOW_SECONDS * 1_000) : null;
      limited ||= blockedUntil !== null;
      await client.query(
        `UPDATE admin_login_limits
            SET attempts = $2,
                window_started_at = $3,
                last_attempt_at = $4,
                blocked_until = $5
          WHERE key_hash = $1`,
        [keyHash, attempts, windowExpired ? now : current.window_started_at, now, blockedUntil],
      );
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }

  cleanupTick += 1;
  if (cleanupTick % 1_024 === 1) {
    await pool.query(
      `WITH stale AS (
         SELECT key_hash FROM admin_login_limits
          WHERE last_attempt_at < now() - interval '1 day'
          ORDER BY last_attempt_at
          LIMIT 1_000
       )
       DELETE FROM admin_login_limits AS limits USING stale WHERE limits.key_hash = stale.key_hash`,
    );
  }

  return limited;
}

export async function clearAccountLoginRateLimit(email: string, secret: Uint8Array): Promise<void> {
  const keyHash = createHmac("sha256", secret)
    .update(`login-rate:email:${normalizeAdminEmail(email)}`)
    .digest("hex");
  await getDatabasePool().query("DELETE FROM admin_login_limits WHERE key_hash = $1", [keyHash]);
}

export async function createAdminSession(
  admin: AdminIdentity,
  secret: Uint8Array,
): Promise<{ sessionToken: string; csrfToken: string }> {
  const sessionId = randomUUID();
  const sessionToken = createOpaqueToken();
  const csrfToken = createSessionCsrfToken(secret, sessionId, sessionToken);
  await getDatabasePool().query(
    `INSERT INTO admin_sessions (id, admin_user_id, token_hash, csrf_token_hash, expires_at)
     VALUES ($1, $2, $3, $4, now() + interval '8 hours')`,
    [sessionId, admin.id, sessionTokenHash(sessionToken), hashSecret(csrfToken)],
  );
  return { sessionToken, csrfToken };
}

export async function loadAdminSession(
  sessionToken: string,
  secret: Uint8Array,
): Promise<AuthenticatedAdmin | undefined> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(sessionToken)) return undefined;

  const result = await getDatabasePool().query<
    AdminIdentity & { session_id: string; csrf_token_hash: string }
  >(
    `SELECT sessions.id AS session_id,
            sessions.csrf_token_hash,
            users.id,
            users.name,
            users.email,
            users.role
       FROM admin_sessions AS sessions
       JOIN admin_users AS users ON users.id = sessions.admin_user_id
      WHERE sessions.token_hash = $1
        AND sessions.revoked_at IS NULL
        AND sessions.expires_at > now()
        AND users.is_active = TRUE
        AND users.role = 'admin'
      LIMIT 1`,
    [sessionTokenHash(sessionToken)],
  );
  const row = result.rows[0];
  if (!row) return undefined;

  const csrfToken = createSessionCsrfToken(secret, row.session_id, sessionToken);
  if (!constantTimeEqual(hashSecret(csrfToken), row.csrf_token_hash)) return undefined;

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    sessionId: row.session_id,
    csrfToken,
  };
}

export async function revokeAdminSession(sessionId: string): Promise<void> {
  await getDatabasePool().query(
    `UPDATE admin_sessions
        SET revoked_at = now()
      WHERE id = $1
        AND revoked_at IS NULL`,
    [sessionId],
  );
}
