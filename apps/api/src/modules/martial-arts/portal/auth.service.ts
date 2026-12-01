import { ConflictException, ForbiddenException, HttpException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { sql } from "@platform/database";
import { isValidAdminEmail, normalizeAdminEmail, validateAdminPassword } from "@platform/auth-security/admin-input";
import { hashAdminPassword, verifyAdminPassword } from "@platform/auth-security/password-hash";
import { createLoginChallenge, createOpaqueToken, hashSecret } from "@platform/auth-security/security";
import { DatabaseService } from "../../../core/database/database.service.js";
import { authSecret, UUID } from "../../../core/auth/auth.service.js";
import { validatePortalTargets } from "./portal-targets.js";
import type { PortalGrant } from "./portal-types.js";

const PORTAL_AUDIENCE = "martial_portal";

@Injectable()
export class PortalAuth {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  private get core() { return this.database.connections.core.db; }
  private get school() { return this.database.connections.martialArts.db; }

  async organizationId() {
    const id = process.env.MARTIAL_ARTS_PUBLIC_ORGANIZATION_ID ?? "";
    if (!UUID.test(id)) throw new ConflictException("O portal da escola ainda não está configurado.");
    const { rows } = await this.core.execute(sql`SELECT 1 FROM platform.organizations WHERE id=${id} AND kind='martial_arts'`);
    if (!rows.length) throw new ConflictException("O portal da escola ainda não está configurado.");
    return id.toLowerCase();
  }

  challenge() {
    return createLoginChallenge(authSecret());
  }

  async login(identifier: string, password: string, address: string) {
    const secret = authSecret();
    const normalized = identifier.trim().toLowerCase();
    const orgId = await this.organizationId();
    const lookupKey = `${normalized.includes("@") ? "email" : "username"}:${normalized}`;
    const keys = [lookupKey, `address:${address || "unknown"}`]
      .map((key) => createHmac("sha256", secret).update(`martial-portal:${key}`).digest("hex")).sort();
    const limited = await this.core.transaction(async (tx) => {
      await tx.execute(sql`DELETE FROM platform.login_limits WHERE key_hash IN (
        SELECT key_hash FROM platform.login_limits WHERE opened_at < now() - interval '1 day' LIMIT 32 FOR UPDATE SKIP LOCKED
      )`);
      const attempts: number[] = [];
      for (const key of keys) {
        const result = await tx.execute<{ attempts: number }>(sql`
          INSERT INTO platform.login_limits (key_hash,attempts,opened_at) VALUES (${key},1,now())
          ON CONFLICT (key_hash) DO UPDATE SET
            attempts=CASE WHEN platform.login_limits.opened_at <= now()-interval '15 minutes' THEN 1
              ELSE least(platform.login_limits.attempts+1,10) END,
            opened_at=CASE WHEN platform.login_limits.opened_at <= now()-interval '15 minutes' THEN now()
              ELSE platform.login_limits.opened_at END RETURNING attempts
        `);
        attempts.push(result.rows[0].attempts);
      }
      return attempts.some((value) => value >= 10);
    });
    if (limited) throw new HttpException("Muitas tentativas. Aguarde alguns minutos e tente novamente.", 429);

    const { rows } = await this.core.execute<{ id: string; name: string; email: string | null; username: string | null; password_hash: string; is_active: boolean }>(sql`
      SELECT id,name,email,username,password_hash,is_active FROM platform.users
      WHERE (email=${isValidAdminEmail(normalized) ? normalized : null} OR username=${normalized}) LIMIT 2
    `);
    const user = rows.length === 1 ? rows[0] : undefined;
    const valid = await verifyAdminPassword(user?.password_hash, password);
    if (!valid || !user?.is_active) throw new UnauthorizedException("Usuário ou senha inválidos.");
    const { rows: [account] } = await this.core.execute(sql`SELECT 1 FROM platform.portal_accounts
      WHERE organization_id=${orgId} AND user_id=${user.id} AND status='active'`);
    if (!account) throw new UnauthorizedException("Usuário ou senha inválidos.");
    const key = createHmac("sha256", secret).update(`martial-portal:${lookupKey}`).digest("hex");
    await this.core.execute(sql`DELETE FROM platform.login_limits WHERE key_hash=${key}`);
    const sessionId = randomUUID();
    const token = createOpaqueToken();
    const csrf = portalCsrf(secret, sessionId, token);
    await this.core.execute(sql`INSERT INTO platform.sessions
      (id,user_id,token_hash,csrf_token_hash,organization_id,expires_at,audience)
      VALUES (${sessionId},${user.id},${hashSecret(token)},${hashSecret(csrf)},${orgId},now()+interval '8 hours',${PORTAL_AUDIENCE})`);
    return { token, user: { id: user.id, name: user.name, email: user.email, username: user.username } };
  }

  async session(token: string | undefined) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new UnauthorizedException("Acesso ao portal necessário.");
    const orgId = await this.organizationId();
    const { rows: [row] } = await this.core.execute<{
      id: string; userId: string; name: string; email: string | null; username: string | null; csrfHash: string;
    }>(sql`
      SELECT s.id,s.user_id AS "userId",u.name,u.email,u.username,s.csrf_token_hash AS "csrfHash"
      FROM platform.sessions s JOIN platform.users u ON u.id=s.user_id AND u.is_active
      JOIN platform.portal_accounts a ON a.organization_id=s.organization_id AND a.user_id=s.user_id AND a.status='active'
      WHERE s.token_hash=${hashSecret(token)} AND s.audience=${PORTAL_AUDIENCE} AND s.organization_id=${orgId}
        AND s.revoked_at IS NULL AND s.expires_at>now()
    `);
    if (!row) throw new UnauthorizedException("Acesso ao portal necessário.");
    const csrf = portalCsrf(authSecret(), row.id, token);
    if (hashSecret(csrf) !== row.csrfHash) throw new UnauthorizedException("Acesso ao portal necessário.");
    return { row, csrf };
  }

  async logout(sessionId: string) {
    await this.core.execute(sql`UPDATE platform.sessions SET revoked_at=now()
      WHERE id=${sessionId} AND audience=${PORTAL_AUDIENCE} AND revoked_at IS NULL`);
  }

  async revokeToken(token: string | undefined) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return;
    await this.core.execute(sql`UPDATE platform.sessions SET revoked_at=now()
      WHERE token_hash=${hashSecret(token)} AND audience=${PORTAL_AUDIENCE} AND revoked_at IS NULL`);
  }

  async inspectInvitation(token: string) {
    const orgId = await this.organizationId();
    const { rows: [invite] } = await this.core.execute<{
      id: string; recipientName: string; recipientEmail: string | null; recipientUsername: string | null;
    }>(sql`SELECT id,recipient_name AS "recipientName",recipient_email AS "recipientEmail",recipient_username AS "recipientUsername"
      FROM platform.portal_invitations WHERE organization_id=${orgId} AND purpose='activation' AND token_digest=${digest(token)}
        AND expires_at>now() AND consumed_at IS NULL AND revoked_at IS NULL`);
    if (!invite) throw new UnauthorizedException("O link não está disponível. Solicite um novo acesso à escola.");
    const { rows } = await this.core.execute(sql`SELECT 1 FROM platform.users
      WHERE ${identityMatch(invite.recipientEmail, invite.recipientUsername)} LIMIT 1`);
    return { recipientName: invite.recipientName, requiresExistingPassword: rows.length > 0 };
  }

  async activate(token: string, password?: string, existingPassword?: string) {
    const orgId = await this.organizationId();
    const tokenDigest = digest(token);
    const { rows: [invite] } = await this.core.execute<{
      id: string; recipientName: string; recipientEmail: string | null; recipientUsername: string | null;
    }>(sql`SELECT id,recipient_name AS "recipientName",recipient_email AS "recipientEmail",recipient_username AS "recipientUsername"
      FROM platform.portal_invitations WHERE organization_id=${orgId} AND purpose='activation' AND token_digest=${tokenDigest}
        AND expires_at>now() AND consumed_at IS NULL AND revoked_at IS NULL`);
    if (!invite) throw new UnauthorizedException("O link não está disponível. Solicite um novo acesso à escola.");
    const { rows: grantRows } = await this.core.execute(sql`SELECT access_kind AS kind,student_id AS "studentId",guardian_id AS "guardianId",
      personal_access AS "personalAccess",academic_access AS "academicAccess",financial_access AS "financialAccess",
      child_account_authorized AS "childAccountAuthorized",relationship_verified_at IS NOT NULL AS "relationshipVerified"
      FROM platform.portal_invitation_access WHERE organization_id=${orgId} AND invitation_id=${invite.id}`);
    const grants = grantRows.map((row) => ({ ...row, studentId: row.studentId ? String(row.studentId) : null,
      guardianId: row.guardianId ? String(row.guardianId) : null })) as PortalGrant[];
    await validatePortalTargets(this.database, orgId, grants);

    const { rows: matchingUsers } = await this.core.execute<{ id: string; passwordHash: string; isActive: boolean }>(sql`
      SELECT id,password_hash AS "passwordHash",is_active AS "isActive" FROM platform.users
      WHERE ${identityMatch(invite.recipientEmail, invite.recipientUsername)} LIMIT 2
    `);
    if (matchingUsers.length > 1) throw new ConflictException("A escola precisa revisar os dados de identificação antes de liberar este acesso.");
    let expectedUserId: string | null = null;
    let expectedPasswordHash: string | null = null;
    let newPasswordHash: string | null = null;
    if (matchingUsers[0]) {
      if (!existingPassword || !await verifyAdminPassword(matchingUsers[0].passwordHash, existingPassword) || !matchingUsers[0].isActive) {
        throw new UnauthorizedException("Confirme a senha da conta existente para vincular o acesso escolar.");
      }
      expectedUserId = String(matchingUsers[0].id);
      expectedPasswordHash = matchingUsers[0].passwordHash;
    } else {
      if (!password) throw new ConflictException("Defina uma senha para ativar a conta.");
      const issue = validateAdminPassword(password);
      if (issue) throw new ConflictException(issue);
      newPasswordHash = await hashAdminPassword(password);
    }
    const sessionId = randomUUID();
    const sessionToken = createOpaqueToken();
    const csrf = portalCsrf(authSecret(), sessionId, sessionToken);
    const result = await this.core.execute<{ result_user_id: string; result_name: string; result_email: string | null; result_username: string | null }>(sql`
      SELECT * FROM platform.activate_portal_invitation(
        ${orgId},${tokenDigest},${expectedUserId},${expectedPasswordHash},${newPasswordHash},${sessionId},
        ${hashSecret(sessionToken)},${hashSecret(csrf)})
    `);
    const user = result.rows[0];
    return { token: sessionToken, user: { id: user.result_user_id, name: user.result_name,
      email: user.result_email, username: user.result_username } };
  }

  async completeRecovery(token: string, password: string) {
    const issue = validateAdminPassword(password);
    if (issue) throw new ConflictException(issue);
    const orgId = await this.organizationId();
    const tokenDigest = digest(token);
    const passwordHash = await hashAdminPassword(password);
    await this.core.transaction(async (tx) => {
      const { rows: [invite] } = await tx.execute<{ userId: string }>(sql`SELECT target_user_id AS "userId"
        FROM platform.portal_invitations WHERE organization_id=${orgId} AND purpose='recovery' AND token_digest=${tokenDigest}
          AND expires_at>now() AND consumed_at IS NULL AND revoked_at IS NULL FOR UPDATE`);
      if (!invite) throw new UnauthorizedException("O link não está disponível. Solicite um novo acesso à escola.");
      await tx.execute(sql`SELECT platform.complete_portal_recovery(${orgId},${tokenDigest},${passwordHash})`);
      await tx.execute(sql`UPDATE platform.sessions SET revoked_at=now() WHERE organization_id=${orgId}
        AND user_id=${invite.userId} AND audience=${PORTAL_AUDIENCE} AND revoked_at IS NULL`);
    });
    return { status: "ok" as const };
  }

  async changePassword(sessionId: string, userId: string, currentPassword: string, newPassword: string) {
    const issue = validateAdminPassword(newPassword);
    if (issue) throw new ConflictException(issue);
    const { rows: [user] } = await this.core.execute<{ passwordHash: string }>(sql`SELECT password_hash AS "passwordHash"
      FROM platform.users WHERE id=${userId} AND is_active`);
    if (!user || !await verifyAdminPassword(user.passwordHash, currentPassword)) throw new ForbiddenException("A senha atual não confere.");
    const replacement = await hashAdminPassword(newPassword);
    const orgId = await this.organizationId();
    await this.core.transaction(async (tx) => {
      await tx.execute(sql`SELECT platform.change_portal_password(${sessionId},${user.passwordHash},${replacement})`);
      await tx.execute(sql`UPDATE platform.sessions SET revoked_at=now() WHERE organization_id=${orgId}
        AND user_id=${userId} AND audience=${PORTAL_AUDIENCE} AND id<>${sessionId} AND revoked_at IS NULL`);
    });
    return { status: "ok" as const };
  }

  async dependents(userId: string) {
    const orgId = await this.organizationId();
    const { rows } = await this.core.execute<{ kind: string; studentId: string | null; guardianId: string | null;
      personalAccess: boolean; academicAccess: boolean; financialAccess: boolean; childAccountAuthorized: boolean }>(sql`
      SELECT access_kind AS kind,student_id AS "studentId",guardian_id AS "guardianId",personal_access AS "personalAccess",
        academic_access AS "academicAccess",financial_access AS "financialAccess",child_account_authorized AS "childAccountAuthorized"
      FROM platform.portal_access WHERE organization_id=${orgId} AND user_id=${userId} AND revoked_at IS NULL
      ORDER BY created_at,id`);
    const valid = new Map<string, {
      id: string; fullName: string; preferredName: string | null; dateOfBirth: string;
      personalAccess: boolean; academicAccess: boolean; financialAccess: boolean; childAccountAuthorized: boolean;
    }>();
    for (const grant of rows) {
      if (!grant.studentId) continue;
      const { rows: [student] } = await this.school.execute<{ id: string; fullName: string; preferredName: string | null; dateOfBirth: string }>(sql`
        SELECT s.id,s.full_name AS "fullName",s.preferred_name AS "preferredName",s.date_of_birth AS "dateOfBirth"
        FROM platform.students s WHERE s.organization_id=${orgId} AND s.id=${grant.studentId}
          AND (${grant.kind === "student"} OR EXISTS (
            SELECT 1 FROM platform.student_guardians sg WHERE sg.organization_id=s.organization_id
              AND sg.student_id=s.id AND sg.guardian_id=${grant.guardianId}
              AND (${grant.personalAccess || grant.academicAccess ? sql`sg.authorized_contact` : sql`false`}
                OR ${grant.financialAccess ? sql`sg.responsible_payer` : sql`false`})
          ))
      `);
      if (student) {
        const id = String(student.id);
        const current = valid.get(id);
        valid.set(id, { ...student, id, dateOfBirth: dateOnly(student.dateOfBirth),
          personalAccess: Boolean(current?.personalAccess || grant.personalAccess),
          academicAccess: Boolean(current?.academicAccess || grant.academicAccess),
          financialAccess: Boolean(current?.financialAccess || grant.financialAccess),
          childAccountAuthorized: Boolean(current?.childAccountAuthorized || grant.childAccountAuthorized) });
      }
    }
    return { dependents: [...valid.values()] };
  }

  async profile(userId: string, studentId: string) {
    const student = await this.authorizedStudent(userId, studentId, "personalAccess");
    return { id: student.id, name: student.fullName, preferredName: student.preferredName, dateOfBirth: student.dateOfBirth };
  }

  async academic(userId: string, studentId: string) {
    const student = await this.authorizedStudent(userId, studentId, "academicAccess");
    const orgId = await this.organizationId();
    const { rows } = await this.school.execute(sql`SELECT e.id,e.status,e.start_date AS "startDate",e.end_date AS "endDate",
      d.name AS "disciplineName" FROM platform.enrollments e
      LEFT JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id
      WHERE e.organization_id=${orgId} AND e.student_id=${studentId} ORDER BY e.start_date DESC,e.id LIMIT 100`);
    return { student: { id: student.id, name: student.preferredName || student.fullName }, enrollments: rows };
  }

  private async authorizedStudent(userId: string, studentId: string, scope: "personalAccess" | "academicAccess") {
    const orgId = await this.organizationId();
    const { rows: grants } = await this.core.execute<{ kind: string; guardianId: string | null }>(sql`
      SELECT access_kind AS kind,guardian_id AS "guardianId" FROM platform.portal_access
      WHERE organization_id=${orgId} AND user_id=${userId} AND student_id=${studentId}
        AND revoked_at IS NULL AND ${sql.raw(scope === "personalAccess" ? "personal_access" : "academic_access")}`);
    if (!grants.length) throw new ForbiddenException("Acesso não autorizado.");
    const hasStudentGrant = grants.some((grant) => grant.kind === "student");
    const guardianIds = grants.flatMap((grant) => grant.kind === "guardian" && grant.guardianId ? [grant.guardianId] : []);
    const verifiedGuardian = guardianIds.length ? sql`EXISTS (
      SELECT 1 FROM platform.student_guardians sg WHERE sg.organization_id=s.organization_id
        AND sg.student_id=s.id AND sg.guardian_id IN (${sql.join(guardianIds.map((id) => sql`${id}`), sql`, `)})
        AND sg.authorized_contact)` : sql`false`;
    const { rows: [student] } = await this.school.execute<{ id: string; fullName: string; preferredName: string | null; dateOfBirth: string }>(sql`
      SELECT s.id,s.full_name AS "fullName",s.preferred_name AS "preferredName",s.date_of_birth AS "dateOfBirth"
      FROM platform.students s WHERE s.organization_id=${orgId} AND s.id=${studentId}
        AND (${hasStudentGrant} OR ${verifiedGuardian})
    `);
    if (!student) throw new ForbiddenException("Acesso não autorizado.");
    return { ...student, id: String(student.id), dateOfBirth: dateOnly(student.dateOfBirth) };
  }
}

function digest(token: string) { return createHash("sha256").update(token).digest("hex"); }
function identityMatch(email: string | null, username: string | null) {
  return sql`(${email ? sql`email=${email}` : sql`false`} OR ${username ? sql`username=${username}` : sql`false`})`;
}
function portalCsrf(secret: Uint8Array, sessionId: string, token: string) {
  return createHmac("sha256", secret).update(`martial-portal-csrf:${sessionId}:${token}`).digest("base64url");
}
function dateOnly(value: unknown) { return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10); }
