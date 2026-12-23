import {journeys,journal} from "../progression/journey-data.js";
import {decryptStudentPrivateText} from "../students/private-data.js";
import { beltTenure } from '../progression/tenure.js';
import { requestEmailLink } from "./email-recovery.js";
import { ConflictException, ForbiddenException, HttpException, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { createHash, createHmac, randomUUID } from "node:crypto";
import QRCode from "qrcode";
import { sql } from "@platform/database";
import { isValidAdminEmail, normalizeAdminEmail, validateAdminPassword } from "@platform/auth-security/admin-input";
import { hashAdminPassword, verifyAdminPassword } from "@platform/auth-security/password-hash";
import { createLoginChallenge, createOpaqueToken, hashSecret } from "@platform/auth-security/security";
import { DatabaseService } from "../../../core/database/database.service.js";
import { authSecret, UUID } from "../../../core/auth/auth.service.js";
import { attendanceSummaryQuery, percentage } from "../attendance/credit-query.js";
import { Enrollments } from "../enrollments/service.js";
import type { agreementInput } from "../enrollments/contracts.js";
import type { z } from "zod";
import type { MartialTransaction } from "../database-types.js";
import { validatePortalTargets } from "./portal-targets.js";
import type { PortalGrant } from "./portal-types.js";

const PORTAL_AUDIENCE = "martial_portal";

import { AcademicAssessments } from "../academic-assessments/service.js";

import { Achievements } from "../achievements/service.js";
@Injectable()
export class PortalAuth {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService, @Inject(Enrollments) private readonly enrollments: Enrollments, @Inject(AcademicAssessments) private readonly assessments: AcademicAssessments, @Inject(Achievements) private readonly achievements: Achievements) {}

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
    const hashKey = (key: string) => createHmac("sha256", secret).update(`martial-portal:${key}`).digest("hex");
    const accountKey = hashKey(lookupKey);
    const addressKey = hashKey(`address:${address || "unknown"}`);
    const keys = [accountKey, addressKey].sort();

    // Reserve both slots before password verification. A rejection rolls back both
    // increments so a locked address cannot also lock unrelated accounts.
    const windows = await this.core.transaction(async (tx) => {
      await tx.execute(sql`DELETE FROM platform.login_limits WHERE key_hash IN (
        SELECT key_hash FROM platform.login_limits WHERE opened_at < now() - interval '1 day' LIMIT 32 FOR UPDATE SKIP LOCKED
      )`);
      const reservations = [];
      let waitMinutes = 0;
      for (const key of keys) {
        const { rows: [slot] } = await tx.execute<{ attempts: number; opened: string; minutes: number }>(sql`
          INSERT INTO platform.login_limits (key_hash,attempts,opened_at) VALUES (${key},1,now())
          ON CONFLICT (key_hash) DO UPDATE SET
            attempts=CASE WHEN platform.login_limits.opened_at <= now()-interval '15 minutes' THEN 1
              ELSE least(platform.login_limits.attempts+1,10) END,
            opened_at=CASE WHEN platform.login_limits.opened_at <= now()-interval '15 minutes' THEN now()
              ELSE platform.login_limits.opened_at END
          RETURNING attempts, opened_at::text AS opened,
            ceil(extract(epoch FROM opened_at + interval '15 minutes' - now()) / 60)::integer AS minutes
        `);
        if (slot.attempts >= 10) waitMinutes = Math.max(waitMinutes, slot.minutes);
        reservations.push({ key, opened: slot.opened });
      }
      if (waitMinutes) {
        throw new HttpException(`Muitas tentativas. Tente novamente em ${waitMinutes} ${waitMinutes === 1 ? "minuto" : "minutos"}.`, 429);
      }
      return reservations;
    });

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
    const sessionId = randomUUID();
    const token = createOpaqueToken();
    const csrf = portalCsrf(secret, sessionId, token);
    await this.core.transaction(async tx => {
      // A successful login clears the account's failures, but removes only its
      // own reservation from the shared address, never another client's failures.
      for (const { key, opened } of windows) {
        const { rows: [slot] } = await tx.execute<{ attempts: number }>(sql`
          SELECT attempts FROM platform.login_limits
          WHERE key_hash=${key} AND opened_at=${opened}::timestamptz FOR UPDATE`);
        if (!slot) continue;
        if (key === accountKey || slot.attempts === 1) {
          await tx.execute(sql`DELETE FROM platform.login_limits WHERE key_hash=${key}`);
        } else {
          await tx.execute(sql`UPDATE platform.login_limits SET attempts=attempts-1 WHERE key_hash=${key}`);
        }
      }
      await tx.execute(sql`INSERT INTO platform.sessions
        (id,user_id,token_hash,csrf_token_hash,organization_id,expires_at,audience)
        VALUES (${sessionId},${user.id},${hashSecret(token)},${hashSecret(csrf)},${orgId},now()+interval '8 hours',${PORTAL_AUDIENCE})`);
    });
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
      personal_access AS "personalAccess",academic_access AS "academicAccess",financial_access AS "financialAccess",contract_access AS "contractAccess",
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

  async requestRecovery(identifier: string, address: string) {
    const org = await this.organizationId();
    // Delivery and eligibility checks must not affect public response timing.
    void requestEmailLink(this.core, org, identifier, address).catch(() => {
      console.error("Falha ao processar recuperação por e-mail.");
    });
    return { status: "accepted" };
  }

  async completeRecovery(token: string, password: string) {
    const issue = validateAdminPassword(password);
    if (issue) throw new ConflictException(issue);
    const orgId = await this.organizationId();
    const tokenDigest = digest(token);
    const { rows } = await this.core.execute(sql`SELECT 1 FROM platform.portal_accounts
      WHERE organization_id=${orgId} AND email_link_kind='reset' AND email_link_digest=${tokenDigest}
        AND email_link_expires_at>now() AND status='active'
      UNION ALL SELECT 1 FROM platform.portal_invitations WHERE organization_id=${orgId} AND purpose='recovery'
        AND token_digest=${tokenDigest} AND expires_at>now() AND consumed_at IS NULL AND revoked_at IS NULL`);
    if (!rows.length) throw new UnauthorizedException("Link inválido ou expirado. Solicite outro link.");
    const passwordHash = await hashAdminPassword(password);
    await this.core.transaction(async (tx) => {
      const { rows: [invite] } = await tx.execute<{ userId: string }>(sql`SELECT target_user_id AS "userId"
        FROM platform.portal_invitations WHERE organization_id=${orgId} AND purpose='recovery' AND token_digest=${tokenDigest}
          AND expires_at>now() AND consumed_at IS NULL AND revoked_at IS NULL FOR UPDATE`);
      if (!invite) {
        const { rows: [reset] } = await tx.execute(sql`SELECT platform.reset_portal_password_by_email(
          ${orgId},${tokenDigest},${passwordHash}) AS subject`);
        if (!reset?.subject) throw new UnauthorizedException("Link inválido ou expirado. Solicite outro link.");
        return;
      }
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
      personalAccess: boolean; academicAccess: boolean; financialAccess: boolean; contractAccess: boolean; childAccountAuthorized: boolean }>(sql`
      SELECT access_kind AS kind,student_id AS "studentId",guardian_id AS "guardianId",personal_access AS "personalAccess",
        academic_access AS "academicAccess",financial_access AS "financialAccess",contract_access AS "contractAccess",child_account_authorized AS "childAccountAuthorized"
      FROM platform.portal_access WHERE organization_id=${orgId} AND user_id=${userId} AND revoked_at IS NULL
      ORDER BY created_at,id`);
    const valid = new Map<string, {
      id: string; fullName: string; preferredName: string | null; dateOfBirth: string; kind: string;
      personalAccess: boolean; academicAccess: boolean; financialAccess: boolean; contractAccess: boolean; childAccountAuthorized: boolean;
    }>();
    for (const grant of rows) {
      if (!grant.studentId) continue;
      const { rows: [student] } = await this.school.execute<{ id: string; fullName: string; preferredName: string | null; dateOfBirth: string }>(sql`
        SELECT s.id,s.full_name AS "fullName",s.preferred_name AS "preferredName",s.date_of_birth AS "dateOfBirth"
        FROM platform.students s WHERE s.organization_id=${orgId} AND s.id=${grant.studentId}
          AND (${grant.kind === "student"} OR EXISTS (
            SELECT 1 FROM platform.student_guardians sg WHERE sg.organization_id=s.organization_id
              AND sg.student_id=s.id AND sg.guardian_id=${grant.guardianId}
              AND (${grant.personalAccess || grant.academicAccess || grant.contractAccess ? sql`sg.authorized_contact` : sql`false`}
                OR ${grant.financialAccess ? sql`sg.responsible_payer` : sql`false`})
          ))
      `);
      if (student) {
        const id = String(student.id);
        const current = valid.get(id);
        valid.set(id, { ...student, id, kind: grant.kind, dateOfBirth: dateOnly(student.dateOfBirth),
          personalAccess: Boolean(current?.personalAccess || grant.personalAccess),
          academicAccess: Boolean(current?.academicAccess || grant.academicAccess),
          financialAccess: Boolean(current?.financialAccess || grant.financialAccess),
          contractAccess: Boolean(current?.contractAccess || grant.contractAccess),
          childAccountAuthorized: Boolean(current?.childAccountAuthorized || grant.childAccountAuthorized) });
      }
    }
    return { dependents: [...valid.values()].sort((a, b) =>
      (a.preferredName || a.fullName).localeCompare(b.preferredName || b.fullName, "pt-BR")) };
  }

  async checkInStudent(userId:string,studentId:string) {
    await this.authorizedStudent(userId,studentId,"academicAccess");
    if(!await this.isStudentAccount(userId,studentId))throw new ForbiddenException("Use a própria conta do aluno para o check-in.");
    return this.organizationId();
  }

  async isStudentAccount(userId: string, studentId: string) {
    const orgId = await this.organizationId();
    const { rows: [row] } = await this.core.execute(sql`SELECT 1 FROM platform.portal_access
      WHERE organization_id=${orgId} AND user_id=${userId} AND student_id=${studentId}
        AND access_kind='student' AND academic_access AND revoked_at IS NULL LIMIT 1`);
    return Boolean(row);
  }

  async profile(userId: string, studentId: string) {
    const student = await this.authorizedStudent(userId, studentId, "personalAccess");
    return { id: student.id, name: student.fullName, preferredName: student.preferredName, dateOfBirth: student.dateOfBirth };
  }

  async studentCard(userId: string, studentId: string) {
    await this.authorizedStudent(userId, studentId, "academicAccess");
    const orgId = await this.organizationId();
    const { rows: [card] } = await this.school.execute(sql`
      SELECT s.full_name AS name, s.card_code AS "qrToken", s.card_number AS "cardCode",
        CASE WHEN regexp_replace(btrim(s.external_student_identifier),'[ .-]','','g') ~ '^[0-9]{11}$'
          THEN NULL ELSE s.external_student_identifier END AS "studentNumber",
        s.status AS "studentStatus", s.enrollment_date::text AS "practiceStart",
        school.name AS "schoolName",
        COALESCE(records.modalities, '[]'::jsonb) AS modalities
      FROM platform.students s
      LEFT JOIN platform.school_settings school ON school.organization_id=s.organization_id
      CROSS JOIN LATERAL (
        SELECT (now() AT TIME ZONE COALESCE(school.timezone, 'America/Sao_Paulo'))::date AS today
      ) clock
      LEFT JOIN LATERAL (
        SELECT jsonb_agg(to_jsonb(latest) ORDER BY latest.name, latest.id) AS modalities
        FROM (
          SELECT DISTINCT ON (d.id) d.id, d.name, level.name AS graduation,level.color AS "beltColor",
            e.start_date::text AS "practiceStart",
            CASE WHEN e.status='ended' OR e.end_date<clock.today THEN 'ended'
                 WHEN e.status='suspended' OR s.status='suspended' THEN 'suspended'
                 WHEN s.status<>'active' OR NOT d.active THEN 'inactive'
                 ELSE 'active' END AS status
          FROM platform.enrollments e
          JOIN platform.disciplines d ON (d.organization_id,d.id)=(e.organization_id,e.discipline_id)
          LEFT JOIN platform.progression_current current ON
            (current.organization_id,current.student_id,current.discipline_id)=(e.organization_id,e.student_id,e.discipline_id)
          LEFT JOIN platform.progression_levels level ON
            (level.organization_id,level.discipline_id,level.id)=(current.organization_id,current.discipline_id,current.level_id)
          WHERE (e.organization_id,e.student_id)=(s.organization_id,s.id) AND e.start_date<=clock.today
          ORDER BY d.id, (e.status<>'ended' AND (e.end_date IS NULL OR e.end_date>=clock.today)) DESC,
            e.start_date DESC,e.id
        ) latest
      ) records ON true
      WHERE s.organization_id=${orgId} AND s.id=${studentId}
    `);
    if (!card) throw new ForbiddenException("Acesso não autorizado.");
    const { qrToken, ...details } = card;
    const origin = process.env.MARTIAL_ARTS_APP_ORIGIN;
    if (!origin || !/^https:\/\//.test(origin) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
      throw new ConflictException("Origem de validação da carteirinha indisponível.");
    }
    // The fragment is consumed by the school site, never sent in the URL of an HTTP request.
    const url = new URL(`/carteirinha/#${qrToken}`, origin);
    const verificationQr = await QRCode.toDataURL(url.href, { errorCorrectionLevel: "M", margin: 4, scale: 8 });
    const {rows:[portrait]}=await this.school.execute<{ciphertext:string;guardian:string|null}>(sql`
      SELECT p.ciphertext,p.guardian_id AS guardian FROM platform.card_portraits p JOIN platform.students s
       ON s.organization_id=p.organization_id AND s.id=p.student_id
      WHERE p.organization_id=${orgId} AND p.student_id=${studentId} AND p.ciphertext IS NOT NULL AND s.status='active'
       AND (s.date_of_birth>(now() AT TIME ZONE 'America/Sao_Paulo')::date-interval '18 years')=(p.guardian_id IS NOT NULL)
       AND (p.guardian_id IS NULL OR EXISTS(SELECT 1 FROM platform.student_guardians g WHERE g.organization_id=p.organization_id
         AND g.student_id=p.student_id AND g.guardian_id=p.guardian_id AND g.authorized_contact))`);
    if(portrait){
      const {rows:[grant]}=await this.core.execute(sql`SELECT 1 FROM platform.portal_access WHERE organization_id=${orgId} AND student_id=${studentId}
        AND user_id=${userId} AND academic_access AND revoked_at IS NULL AND (access_kind='student' OR (guardian_id=${portrait.guardian} AND access_kind='guardian'))`);
      if(grant){
        const photo=decryptStudentPrivateText(portrait.ciphertext,orgId,studentId,"portrait");
        if(photo)return {...details,verificationQr,portrait:"data:image/webp;base64,"+photo};
      }
    }
    return { ...details, verificationQr };
  }

  async verifyCard(code: string, address: string) {
    const key = createHmac("sha256", authSecret()).update(`card-verify:${address || "unknown"}`).digest("hex");
    const { rows: [limit] } = await this.core.execute(sql`
      INSERT INTO platform.login_limits(key_hash,attempts,opened_at) VALUES(${key},1,now())
      ON CONFLICT(key_hash) DO UPDATE SET
        attempts=CASE WHEN platform.login_limits.opened_at<=now()-interval '15 minutes'
          THEN 1 ELSE least(platform.login_limits.attempts+1,21) END,
        opened_at=CASE WHEN platform.login_limits.opened_at<=now()-interval '15 minutes'
          THEN now() ELSE platform.login_limits.opened_at END
      RETURNING attempts`);
    if (Number(limit.attempts) > 20) throw new HttpException("Muitas consultas. Tente novamente mais tarde.", 429);
    const orgId = await this.organizationId();
    const lookup = code.length === 8 ? sql`card_number=${code}` : sql`card_code=${code}`;
    const { rows: [row] } = await this.school.execute<{ firstName: string | null }>(sql`
      SELECT substring(full_name FROM '[^[:space:]]+') AS "firstName"
      FROM platform.students
      WHERE organization_id=${orgId} AND ${lookup} AND status='active' LIMIT 1`);
    if (!row?.firstName) return { valid: false };
    return { valid: true, maskedName: `${row.firstName} *****` };
  }

  async academic(userId: string, studentId: string) {
    const student = await this.authorizedStudent(userId, studentId, "academicAccess");
    const orgId = await this.organizationId();
    const [enrollmentResult, attendance, schedule, contractResult] = await Promise.all([
      this.school.execute<{
        id: string; disciplineId: string; status: string; startDate: string; endDate: string | null;
        disciplineName: string; practiceMonths: number; graduation: { id: string; name: string; color: string | null; date: string } | null;
      }>(sql`
        WITH school_clock AS (
          SELECT (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${orgId}),'America/Sao_Paulo'))::date AS today
        )
        SELECT e.id,e.discipline_id AS "disciplineId",e.status,e.start_date AS "startDate",e.end_date AS "endDate",
          d.name AS "disciplineName",
          CASE WHEN e.start_date>clock.today THEN 0 ELSE GREATEST(0,
            (extract(year FROM age(LEAST(COALESCE(e.end_date,clock.today),clock.today),e.start_date))*12
             + extract(month FROM age(LEAST(COALESCE(e.end_date,clock.today),clock.today),e.start_date)))::int) END AS "practiceMonths",
          CASE WHEN current.level_id IS NULL THEN NULL ELSE jsonb_build_object(
            'id',level.id,'name',level.name,'color',level.color,'date',event.promotion_date) END AS graduation
        FROM platform.enrollments e
        JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id
        CROSS JOIN school_clock clock
        LEFT JOIN platform.progression_current current ON current.organization_id=e.organization_id
          AND current.student_id=e.student_id AND current.discipline_id=e.discipline_id
        LEFT JOIN platform.progression_levels level ON level.organization_id=current.organization_id
          AND level.discipline_id=e.discipline_id AND level.id=current.level_id
        LEFT JOIN platform.progression_events event ON event.organization_id=current.organization_id AND event.id=current.event_id
        WHERE e.organization_id=${orgId} AND e.student_id=${studentId}
        ORDER BY e.status='active' DESC,e.start_date DESC,e.id LIMIT 100
      `),
      this.attendanceSummary(orgId, studentId),
      this.scheduleData(orgId, studentId),
      this.school.execute<{enrollmentId:string;agreement:unknown}>(sql`
        SELECT link.enrollment_id AS "enrollmentId",jsonb_build_object(
          'planName',p.name,'startsOn',sp.starts_on,'endsOn',sp.ends_on,
          'modalities',(SELECT COALESCE(jsonb_agg(jsonb_build_object('disciplineId',m.discipline_id,'name',m.discipline_name,
            'weeklyLessons',m.weekly_lessons,'slots',(SELECT COALESCE(jsonb_agg(jsonb_build_object('className',slot.class_name_snapshot,
              'weekday',slot.weekday,'startsAt',to_char(slot.starts_at,'HH24:MI'),'endsAt',to_char(slot.ends_at,'HH24:MI')) ORDER BY slot.weekday,slot.starts_at),'[]'::jsonb)
              FROM platform.student_plan_class_slots slot WHERE slot.organization_id=m.organization_id AND slot.student_plan_id=m.student_plan_id
                AND slot.discipline_id=m.discipline_id)) ORDER BY m.discipline_name),'[]'::jsonb)
            FROM platform.student_plan_modalities m WHERE m.organization_id=sp.organization_id AND m.student_plan_id=sp.id)) AS agreement
        FROM platform.student_plan_enrollments link JOIN platform.enrollments e
          ON e.organization_id=link.organization_id AND e.id=link.enrollment_id AND e.student_id=${studentId}
        JOIN platform.student_plans sp ON sp.organization_id=link.organization_id AND sp.id=link.student_plan_id AND sp.active
        JOIN platform.financial_plans p ON p.organization_id=sp.organization_id AND p.id=sp.plan_id
        WHERE link.organization_id=${orgId} AND (sp.ends_on IS NULL OR sp.ends_on>=(now() AT TIME ZONE COALESCE(
          (SELECT timezone FROM platform.school_settings WHERE organization_id=${orgId}),'America/Sao_Paulo'))::date)
        ORDER BY sp.starts_on,sp.id
      `),
    ]);
    const enrollments = enrollmentResult.rows;
    const attendanceByDiscipline = new Map(attendance.map((item) => [String(item.disciplineId), item]));
    const agreementsByEnrollment = new Map<string,unknown[]>();
    for(const row of contractResult.rows){const key=String(row.enrollmentId),items=agreementsByEnrollment.get(key)??[];items.push(row.agreement);agreementsByEnrollment.set(key,items);}
    const enrichedEnrollments = enrollments.map((enrollment) => {
      const summary = attendanceByDiscipline.get(String(enrollment.disciplineId));
      return { ...enrollment, startDate: dateOnly(enrollment.startDate), endDate: enrollment.endDate ? dateOnly(enrollment.endDate) : null,
        graduation: enrollment.graduation ? { ...enrollment.graduation, date: dateOnly(enrollment.graduation.date) } : null,
        agreements: agreementsByEnrollment.get(String(enrollment.id))??[],
        attendance: summary ?? { disciplineId: enrollment.disciplineId, recorded: 0, attended: 0, monthlyRecorded: 0, monthlyAttended: 0, monthlyPercentage: null } };
    });
    const totals = attendance.reduce((value, item) => ({
      recorded: value.recorded + item.recorded,
      attended: value.attended + item.attended,
      monthlyRecorded: value.monthlyRecorded + item.monthlyRecorded,
      monthlyAttended: value.monthlyAttended + item.monthlyAttended,
    }), { recorded: 0, attended: 0, monthlyRecorded: 0, monthlyAttended: 0 });
    return {
      student: { id: student.id, name: student.preferredName || student.fullName },
      enrollments: enrichedEnrollments,
      attendance: { ...totals, monthlyPercentage: percentage(totals.monthlyAttended, totals.monthlyRecorded) },
      classes: schedule.classes,
      nextClass: schedule.nextClass,
    };
  }

  async attendanceHistory(userId: string, studentId: string) {
    await this.authorizedStudent(userId, studentId, "academicAccess");
    const orgId = await this.organizationId();
    const [itemResult, summary] = await Promise.all([
      this.school.execute<{ date: string; sessionStatus: string; className: string; disciplineId: string; disciplineName: string; startsAt: string; status: string }>(sql`
        WITH school_clock AS (
          SELECT COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${orgId}),'America/Sao_Paulo') AS timezone
        )
        SELECT cs.session_date AS date,cs.status AS "sessionStatus",c.name AS "className",c.discipline_id AS "disciplineId",
          d.name AS "disciplineName",to_char(cs.starts_at,'HH24:MI') AS "startsAt",a.status
        FROM platform.attendance a
        JOIN platform.class_sessions cs ON cs.organization_id=a.organization_id AND cs.id=a.session_id
        JOIN platform.classes c ON c.organization_id=cs.organization_id AND c.id=cs.class_id
        JOIN platform.disciplines d ON d.organization_id=c.organization_id AND d.id=c.discipline_id
        CROSS JOIN school_clock clock
        WHERE a.organization_id=${orgId} AND a.student_id=${studentId} AND cs.status<>'cancelled'
          AND (cs.session_date+cs.starts_at) <= (now() AT TIME ZONE clock.timezone)
        ORDER BY cs.session_date DESC,cs.starts_at DESC,cs.id DESC LIMIT 300
      `),
      this.attendanceSummary(orgId, studentId),
    ]);
    return {
      items: itemResult.rows.map((item) => ({ ...item, date: dateOnly(item.date) })),
      modalities: summary.map((item) => ({ disciplineId: item.disciplineId, disciplineName: item.disciplineName,
        recorded: item.recorded, attended: item.attended, monthlyRecorded: item.monthlyRecorded,
        monthlyAttended: item.monthlyAttended, monthlyPercentage: item.monthlyPercentage })),
      limited: itemResult.rows.length === 300,
    };
  }

  async schedule(userId: string, studentId: string) {
    await this.authorizedStudent(userId, studentId, "academicAccess");
    const orgId = await this.organizationId();
    const result = await this.scheduleData(orgId, studentId);
    return { ...result, upcoming: result.upcoming.slice(0, 30), limited: result.upcoming.length > 30 };
  }

  async achievementHistory(userId: string, studentId: string) {
    await this.authorizedStudent(userId, studentId, "academicAccess");
    const data=await this.achievements.forStudent(await this.organizationId(), studentId);
    const own=data.canExport && await this.isStudentAccount(userId,studentId);
    return {...data,birthday:!!data.birthday && own,canSuggest:own};
  }

  async progression(userId: string, studentId: string) {
    await this.authorizedStudent(userId, studentId, "academicAccess");
    const orgId = await this.organizationId();
    const [{ rows: modalities }, { rows: events }, assessments] = await Promise.all([
      this.school.execute<{ disciplineId: string; disciplineName: string; tenure: unknown; current: { id: string; name: string; color: string | null; date: string } | null }>(sql`
        SELECT d.id AS "disciplineId",d.name AS "disciplineName",timeline.tenure,
          (SELECT jsonb_agg(jsonb_build_object('id',b.id,'name',b.name,'color',b.color,'months',b.minimum_months)
            ORDER BY b.official_position) FROM platform.progression_levels b
            WHERE b.organization_id=d.organization_id AND b.discipline_id=d.id AND b.official_position IS NOT NULL) AS journey,
          CASE WHEN current.level_id IS NULL THEN NULL ELSE jsonb_build_object(
            'id',level.id,'name',level.name,'color',level.color,'date',event.promotion_date) END AS current
        FROM platform.disciplines d
        LEFT JOIN platform.progression_current current ON current.organization_id=d.organization_id
          AND current.discipline_id=d.id AND current.student_id=${studentId}
        LEFT JOIN platform.progression_levels level ON level.organization_id=current.organization_id
          AND level.discipline_id=current.discipline_id AND level.id=current.level_id
        LEFT JOIN platform.progression_events event ON event.organization_id=current.organization_id AND event.id=current.event_id
        ${beltTenure}
        WHERE d.organization_id=${orgId} AND (EXISTS (
          SELECT 1 FROM platform.enrollments e WHERE e.organization_id=d.organization_id AND e.student_id=${studentId} AND e.discipline_id=d.id
        ) OR current.student_id=${studentId})
        ORDER BY d.name,d.id LIMIT 100
      `),
      this.school.execute<{ id: string; disciplineId: string; disciplineName: string; previousLevel: string | null; newLevel: string; newLevelId:string; certificates:string[];
        promotionDate: string; eventType: string }>(sql`
        SELECT event.id,event.discipline_id AS "disciplineId",d.name AS "disciplineName",previous.name AS "previousLevel",
          ARRAY(SELECT cert.id FROM platform.school_certificates cert
            JOIN LATERAL (SELECT progression_id FROM platform.certificate_progression_links link
              WHERE link.organization_id=cert.organization_id AND link.certificate_id=cert.id ORDER BY link.revision DESC LIMIT 1) latest
              ON latest.progression_id=event.id
            WHERE cert.organization_id=event.organization_id AND cert.student_id=event.student_id AND cert.status='active'
            ORDER BY cert.issued_at DESC) AS certificates,
          next.id AS "newLevelId",next.name AS "newLevel",event.promotion_date AS "promotionDate",event.event_type AS "eventType"
        FROM platform.progression_events event
        JOIN platform.disciplines d ON d.organization_id=event.organization_id AND d.id=event.discipline_id
        JOIN platform.progression_levels next ON next.organization_id=event.organization_id
          AND next.discipline_id=event.discipline_id AND next.id=event.new_level_id
        LEFT JOIN platform.progression_levels previous ON previous.organization_id=event.organization_id
          AND previous.discipline_id=event.discipline_id AND previous.id=event.previous_level_id
        WHERE event.organization_id=${orgId} AND event.student_id=${studentId}
        ORDER BY event.promotion_date DESC,event.created_at DESC,event.id DESC
      `),
      this.assessments.sharedHistory(orgId, studentId),
    ]);
    return {
      modalities: modalities.map((item) => ({ ...item, current: item.current ? { ...item.current, date: dateOnly(item.current.date) } : null })),
      events: events.map((item) => ({ ...item, promotionDate: dateOnly(item.promotionDate) })),
      limited: false,
      journal:await journal(this.school,orgId,studentId,await journeys(this.school,orgId,[studentId])),
      assessments,
    };
  }

  private async attendanceSummary(organizationId: string, studentId: string) {
    const { rows } = await this.school.execute<{ disciplineId: string; disciplineName: string; recorded: number; attended: number;
      monthlyRecorded: number; monthlyAttended: number }>(attendanceSummaryQuery(organizationId,studentId));
    return rows.map((item) => ({ ...item, monthlyPercentage: percentage(item.monthlyAttended, item.monthlyRecorded) }));
  }

  private async scheduleData(organizationId: string, studentId: string) {
    const [{ rows: classes }, { rows: upcoming }] = await Promise.all([
      this.school.execute<{ classId: string; className: string; disciplineId: string; disciplineName: string; location: string | null;
        weekday: number | null; startsAt: string | null; endsAt: string | null }>(sql`
        WITH today AS (SELECT (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${organizationId}),'America/Sao_Paulo'))::date AS date), schedules AS (
          SELECT slot.class_id AS "classId",slot.class_name_snapshot AS "className",m.discipline_id AS "disciplineId",m.discipline_name AS "disciplineName",
            c.location,slot.weekday,to_char(slot.starts_at,'HH24:MI') AS "startsAt",to_char(slot.ends_at,'HH24:MI') AS "endsAt"
          FROM platform.student_plan_enrollments link JOIN platform.student_plans sp ON sp.organization_id=link.organization_id AND sp.id=link.student_plan_id
          JOIN platform.student_plan_modalities m ON m.organization_id=sp.organization_id AND m.student_plan_id=sp.id AND m.discipline_id=link.discipline_id
          JOIN platform.student_plan_class_slots slot ON slot.organization_id=m.organization_id AND slot.student_plan_id=m.student_plan_id AND slot.discipline_id=m.discipline_id
          LEFT JOIN platform.classes c ON c.organization_id=slot.organization_id AND c.id=slot.class_id CROSS JOIN today
          WHERE link.organization_id=${organizationId} AND link.student_id=${studentId} AND sp.active
            AND EXISTS(SELECT 1 FROM platform.enrollments e WHERE e.organization_id=link.organization_id AND e.id=link.enrollment_id
              AND e.student_id=link.student_id AND e.discipline_id=m.discipline_id AND e.status='active')
            AND sp.starts_on<=today.date AND (sp.ends_on IS NULL OR sp.ends_on>=today.date)
          UNION ALL
          SELECT c.id,c.name,d.id,d.name,c.location,weekly.weekday,to_char(weekly.starts_at,'HH24:MI'),to_char(weekly.ends_at,'HH24:MI')
          FROM platform.enrollments e JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id
          JOIN platform.classes c ON c.organization_id=ec.organization_id AND c.id=ec.class_id
          JOIN platform.disciplines d ON d.organization_id=c.organization_id AND d.id=c.discipline_id
          LEFT JOIN platform.class_weekly_sessions weekly ON weekly.organization_id=c.organization_id AND weekly.class_id=c.id CROSS JOIN today
          WHERE e.organization_id=${organizationId} AND e.student_id=${studentId} AND e.status='active'
            AND e.start_date<=today.date AND (e.end_date IS NULL OR e.end_date>=today.date)
            AND (ec.started_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${organizationId}),'America/Sao_Paulo'))::date<=today.date
            AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${organizationId}),'America/Sao_Paulo'))::date>=today.date)
            AND NOT EXISTS(SELECT 1 FROM platform.student_plan_enrollments link WHERE link.organization_id=e.organization_id AND link.enrollment_id=e.id)
        ) SELECT * FROM schedules ORDER BY "disciplineName",weekday,"startsAt","className" LIMIT 200
      `),
      this.school.execute<{ classId: string; className: string; disciplineId: string; disciplineName: string; location: string | null;
        date: string; startsAt: string; endsAt: string; status: string }>(sql`
        WITH school_clock AS (
          SELECT COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${organizationId}),'America/Sao_Paulo') AS timezone
        ), today AS (
          SELECT timezone,(now() AT TIME ZONE timezone)::date AS date,(now() AT TIME ZONE timezone)::time AS time FROM school_clock
        ), assigned AS (
          SELECT slot.class_id AS "classId",slot.class_name_snapshot AS "className",m.discipline_id AS "disciplineId",m.discipline_name AS "disciplineName",
            c.location,slot.weekly_session_id AS "weeklyId",slot.weekday,slot.starts_at,slot.ends_at,sp.starts_on AS "contractStart",sp.ends_on AS "contractEnd"
          FROM platform.student_plan_enrollments link JOIN platform.student_plans sp ON sp.organization_id=link.organization_id AND sp.id=link.student_plan_id
          JOIN platform.student_plan_modalities m ON m.organization_id=sp.organization_id AND m.student_plan_id=sp.id AND m.discipline_id=link.discipline_id
          JOIN platform.student_plan_class_slots slot ON slot.organization_id=m.organization_id AND slot.student_plan_id=m.student_plan_id AND slot.discipline_id=m.discipline_id
          LEFT JOIN platform.classes c ON c.organization_id=slot.organization_id AND c.id=slot.class_id CROSS JOIN today
          WHERE link.organization_id=${organizationId} AND link.student_id=${studentId} AND sp.active
            AND EXISTS(SELECT 1 FROM platform.enrollments e WHERE e.organization_id=link.organization_id AND e.id=link.enrollment_id
              AND e.student_id=link.student_id AND e.discipline_id=m.discipline_id AND e.status='active')
            AND (sp.ends_on IS NULL OR sp.ends_on>=today.date)
          UNION ALL
          SELECT c.id AS "classId",c.name AS "className",c.discipline_id AS "disciplineId",d.name AS "disciplineName",
            c.location,weekly.id AS "weeklyId",weekly.weekday,weekly.starts_at,weekly.ends_at,e.start_date AS "contractStart",e.end_date AS "contractEnd"
          FROM platform.enrollments e
          JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id
          JOIN platform.classes c ON c.organization_id=ec.organization_id AND c.id=ec.class_id
          JOIN platform.disciplines d ON d.organization_id=c.organization_id AND d.id=c.discipline_id
          JOIN platform.class_weekly_sessions weekly ON weekly.organization_id=c.organization_id AND weekly.class_id=c.id
          CROSS JOIN today
          WHERE e.organization_id=${organizationId} AND e.student_id=${studentId} AND e.status='active'
            AND e.start_date<=today.date AND (e.end_date IS NULL OR e.end_date>=today.date)
            AND (ec.started_at AT TIME ZONE today.timezone)::date<=today.date
            AND (ec.ended_at IS NULL OR (ec.ended_at AT TIME ZONE today.timezone)::date>=today.date)
            AND NOT EXISTS(SELECT 1 FROM platform.student_plan_enrollments link WHERE link.organization_id=e.organization_id AND link.enrollment_id=e.id)
        ), recurring AS (
          SELECT assigned."classId",assigned."className",assigned."disciplineId",assigned."disciplineName",assigned.location,
            COALESCE(session.session_date,occurrence.date) AS date,
            to_char(CASE WHEN session.status='rescheduled' THEN session.starts_at ELSE assigned.starts_at END,'HH24:MI') AS "startsAt",
            to_char(CASE WHEN session.status='rescheduled' THEN session.ends_at ELSE assigned.ends_at END,'HH24:MI') AS "endsAt",
            COALESCE(session.status,'scheduled') AS status
          FROM assigned CROSS JOIN today
          CROSS JOIN LATERAL (
            SELECT (today.date+day_offset.day)::date AS date FROM generate_series(0,90) AS day_offset(day)
            WHERE extract(dow FROM today.date+day_offset.day)::int=assigned.weekday
              AND (today.date+day_offset.day)::date>=assigned."contractStart"
              AND (assigned."contractEnd" IS NULL OR (today.date+day_offset.day)::date<=assigned."contractEnd")
          ) occurrence
          LEFT JOIN platform.class_sessions session ON session.organization_id=${organizationId}
            AND session.source_weekly_session_id=assigned."weeklyId" AND session.occurrence_date=occurrence.date
          WHERE (COALESCE(session.session_date,occurrence.date)>today.date
              OR (COALESCE(session.session_date,occurrence.date)=today.date
                AND CASE WHEN session.status='rescheduled' THEN session.starts_at ELSE assigned.starts_at END>today.time))
        ), manual AS (
          SELECT assigned."classId",assigned."className",assigned."disciplineId",assigned."disciplineName",assigned.location,
            session.session_date AS date,to_char(session.starts_at,'HH24:MI') AS "startsAt",
            to_char(session.ends_at,'HH24:MI') AS "endsAt",session.status
          FROM platform.enrollments e
          JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.ended_at IS NULL
          JOIN platform.classes c ON c.organization_id=ec.organization_id AND c.id=ec.class_id AND c.active
          JOIN platform.disciplines d ON d.organization_id=c.organization_id AND d.id=c.discipline_id
          JOIN platform.class_sessions session ON session.organization_id=c.organization_id AND session.class_id=c.id
            AND session.source_weekly_session_id IS NULL AND session.status='scheduled'
          JOIN LATERAL (SELECT c.id AS "classId",c.name AS "className",d.id AS "disciplineId",d.name AS "disciplineName",c.location) assigned ON true
          CROSS JOIN today
          WHERE e.organization_id=${organizationId} AND e.student_id=${studentId} AND e.status='active'
            AND NOT EXISTS(SELECT 1 FROM platform.student_plan_enrollments link WHERE link.organization_id=e.organization_id AND link.enrollment_id=e.id)
            AND (session.session_date>today.date OR (session.session_date=today.date AND session.starts_at>today.time))
        )
        SELECT * FROM recurring UNION ALL SELECT * FROM manual
        ORDER BY date,"startsAt","className" LIMIT 100
      `),
    ]);
    const changes=upcoming.filter(item=>item.status==="cancelled"||item.status==="rescheduled")
      .map(item=>({...item,date:dateOnly(item.date)}));
    const upcomingItems = upcoming.filter(item=>item.status!=="cancelled").map((item) => ({ ...item, date: dateOnly(item.date) }));
    return { classes, changes, upcoming: upcomingItems, nextClass: upcomingItems[0] ?? null };
  }

  async contractAccess(userId: string, studentId: string) {
    return this.authorizedStudent(userId, studentId, "contractAccess");
  }

  async contractOverview(userId: string, studentId: string) {
    await this.contractAccess(userId, studentId);
    const org = await this.organizationId();
    const [contracts, requests] = await Promise.all([
      this.contractSnapshot(org, studentId),
      this.school.execute(sql`SELECT id,request_type AS type,description,status,revision,created_at AS "createdAt",decided_at AS "decidedAt"
        FROM platform.portal_contract_requests WHERE organization_id=${org} AND student_id=${studentId} ORDER BY created_at DESC,id DESC LIMIT 50`),
    ]);
    return { contracts, requests: requests.rows };
  }

  async financialOverview(userId: string) {
    const org = await this.organizationId();
    const ownGrants = await this.core.execute<{ studentId: string }>(sql`SELECT student_id AS "studentId" FROM platform.portal_access
      WHERE organization_id=${org} AND user_id=${userId} AND access_kind='student' AND financial_access AND revoked_at IS NULL`);
    const individualMinorIds = ownGrants.rows.length ? await this.school.execute<{ id: string }>(sql`
      SELECT id FROM platform.students WHERE organization_id=${org} AND id IN (${sql.join(ownGrants.rows.map((grant) => sql`${grant.studentId}::uuid`), sql`, `)})
        AND date_of_birth > ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date
    `) : { rows: [] };
    const minorIds = new Set(individualMinorIds.rows.map((student) => String(student.id)));
    const authorized = (await this.dependents(userId)).dependents.filter((student) => student.financialAccess && !minorIds.has(student.id));
    if (!authorized.length) throw new ForbiddenException("Acesso financeiro não autorizado.");
    const studentIds = [...new Set(authorized.map((student) => student.id))];
    const ids = sql.join(studentIds.map((id) => sql`${id}::uuid`), sql`, `);
    const [{ rows: charges }, { rows: contracts }, { rows: purchases }] = await Promise.all([
      this.school.execute(sql`
        SELECT c.id,c.student_id AS "studentId",s.full_name AS "studentName",c.description,c.kind,
          c.period_start::text AS "periodStart",c.due_date::text AS "dueDate",c.original_cents::text AS "originalCents",
          c.discount_cents::text AS "discountCents",c.discount_reason AS "discountReason",c.discount_source AS "discountSource",
          c.discount_snapshot AS "discountSnapshot",c.cancelled_at AS "cancelledAt",
          COALESCE((SELECT sum(p.amount_cents) FILTER (WHERE p.reversed_at IS NULL) FROM platform.payments p
            WHERE p.organization_id=c.organization_id AND p.charge_id=c.id),0)::text AS "paidCents",
          COALESCE((SELECT json_agg(json_build_object('amountCents',p.amount_cents::text,'paymentDate',p.payment_date::text,
            'method',p.method,'reversedAt',p.reversed_at,'reversalReason',p.reversal_reason) ORDER BY p.payment_date,p.id)
            FROM platform.payments p WHERE p.organization_id=c.organization_id AND p.charge_id=c.id),'[]'::json) AS payments
        FROM platform.charges c JOIN platform.students s ON s.organization_id=c.organization_id AND s.id=c.student_id
        WHERE c.organization_id=${org} AND c.student_id IN (${ids}) ORDER BY c.due_date DESC,c.id LIMIT 500
      `),
      this.school.execute(sql`
        SELECT sp.id,sp.student_id AS "studentId",s.full_name AS "studentName",p.name AS "planName",
          sp.agreed_cents::text AS "agreedCents",sp.interval_months AS "intervalMonths",sp.starts_on::text AS "startsOn",
          sp.ends_on::text AS "endsOn",sp.due_day AS "dueDay",sp.active,
          COALESCE((SELECT json_agg(json_build_object('name',m.discipline_name,'weeklyLessons',m.weekly_lessons) ORDER BY m.discipline_name)
            FROM platform.student_plan_modalities m WHERE m.organization_id=sp.organization_id AND m.student_plan_id=sp.id),'[]'::json) AS modalities
        FROM platform.student_plans sp JOIN platform.students s ON s.organization_id=sp.organization_id AND s.id=sp.student_id
          JOIN platform.financial_plans p ON p.organization_id=sp.organization_id AND p.id=sp.plan_id
        WHERE sp.organization_id=${org} AND sp.student_id IN (${ids}) AND sp.active
          AND sp.starts_on <= (now() AT TIME ZONE 'America/Sao_Paulo')::date
          AND (sp.ends_on IS NULL OR sp.ends_on >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)
        ORDER BY sp.starts_on DESC,sp.id LIMIT 200
      `),
      this.school.execute(sql`
        SELECT sale.id,sale.student_id AS "studentId",s.full_name AS "studentName",sale.created_at AS "purchasedAt",
          sale.net_cents::text AS "amountCents",sale.charge_id AS "chargeId",o.status AS "orderStatus",
          o.reservation_expires_at AS "pickupExpiresAt",
          EXISTS(SELECT 1 FROM platform.store_sale_reversals reversal WHERE reversal.organization_id=sale.organization_id AND reversal.sale_id=sale.id) AS reversed,
          COALESCE((SELECT json_agg(json_build_object('name',i.name,'quantity',i.quantity,'unitCents',i.unit_cents::text)
            ORDER BY i.name) FROM platform.store_sale_items i WHERE i.organization_id=sale.organization_id AND i.sale_id=sale.id),'[]'::json) AS items
        FROM platform.store_sales sale JOIN platform.students s ON s.organization_id=sale.organization_id AND s.id=sale.student_id
          LEFT JOIN platform.store_orders o ON o.organization_id=sale.organization_id AND o.id=sale.order_id
        WHERE sale.organization_id=${org} AND sale.student_id IN (${ids})
        ORDER BY sale.created_at DESC,sale.id LIMIT 200
      `),
    ]);
    return { students: authorized.map(({ id, fullName, preferredName }) => ({ id, name: preferredName || fullName })), charges, contracts, purchases };
  }

  private async contractSnapshot(org: string, studentId: string, tx?: MartialTransaction) {
    const { rows } = await (tx ?? this.school).execute(sql`
        SELECT sp.id,p.name AS "planName",sp.starts_on::text AS "startsOn",sp.ends_on::text AS "endsOn",
          COALESCE((SELECT json_agg(json_build_object('disciplineId',m.discipline_id,'name',m.discipline_name,'weeklyLessons',m.weekly_lessons,
            'slots',COALESCE((SELECT json_agg(json_build_object('className',s.class_name_snapshot,'weekday',s.weekday,'startsAt',to_char(s.starts_at,'HH24:MI'),'endsAt',to_char(s.ends_at,'HH24:MI')) ORDER BY s.weekday,s.starts_at)
              FROM platform.student_plan_class_slots s WHERE s.organization_id=m.organization_id AND s.student_plan_id=m.student_plan_id AND s.discipline_id=m.discipline_id),'[]'::json)) ORDER BY m.discipline_name)
            FROM platform.student_plan_modalities m WHERE m.organization_id=sp.organization_id AND m.student_plan_id=sp.id),'[]'::json) AS modalities
        FROM platform.student_plans sp JOIN platform.financial_plans p ON p.organization_id=sp.organization_id AND p.id=sp.plan_id
        WHERE sp.organization_id=${org} AND sp.student_id=${studentId} AND sp.active
          AND (sp.ends_on IS NULL OR sp.ends_on >= (now() AT TIME ZONE 'America/Sao_Paulo')::date)
        ORDER BY sp.starts_on DESC,sp.id LIMIT 20
      `);
    return rows;
  }

  async requestContractChange(userId: string, studentId: string, input: { type: "plan" | "modalities" | "schedule"; description: string }) {
    await this.contractAccess(userId, studentId);
    const org = await this.organizationId();
    return this.school.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${studentId}, 1521))`);
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${studentId}, 1012))`);
      const { rows: [pending] } = await tx.execute(sql`SELECT id FROM platform.portal_contract_requests WHERE organization_id=${org} AND student_id=${studentId} AND status='pending'`);
      if (pending) throw new ConflictException("Já existe uma solicitação contratual pendente para este aluno.");
      const snapshot = await this.contractSnapshot(org, studentId, tx);
      const { rows: [request] } = await tx.execute(sql`INSERT INTO platform.portal_contract_requests
        (organization_id,student_id,requested_by,request_type,description,current_snapshot)
        VALUES (${org},${studentId},${userId},${input.type},${input.description},${JSON.stringify(snapshot)}::jsonb)
        RETURNING id,status,revision,created_at AS "createdAt"`);
      return request;
    });
  }

  async cancelContractChange(userId: string, studentId: string, requestId: string) {
    await this.contractAccess(userId, studentId);
    const org = await this.organizationId();
    const { rows: [request] } = await this.school.execute(sql`UPDATE platform.portal_contract_requests
      SET status='canceled',decided_at=now(),decided_by=${userId},revision=revision+1
      WHERE organization_id=${org} AND student_id=${studentId} AND id=${requestId} AND status='pending'
      RETURNING id,status,revision`);
    if (!request) throw new ConflictException("Solicitação inexistente ou já decidida.");
    return request;
  }

  async adminContractRequests(org: string) {
    const { rows } = await this.school.execute(sql`SELECT r.id,r.student_id AS "studentId",s.full_name AS "studentName",
      r.request_type AS type,r.description,r.current_snapshot AS "currentSnapshot",r.status,r.revision,r.created_at AS "createdAt",r.decided_at AS "decidedAt"
      FROM platform.portal_contract_requests r JOIN platform.students s ON s.organization_id=r.organization_id AND s.id=r.student_id
      WHERE r.organization_id=${org} ORDER BY CASE WHEN r.status='pending' THEN 0 ELSE 1 END,r.created_at DESC,r.id LIMIT 200`);
    return { items: rows };
  }

  async decideContractRequest(org: string, actor: string, id: string, revision: number, agreement: z.infer<typeof agreementInput> | null) {
    return this.school.transaction(async (tx) => {
      const { rows: [request] } = await tx.execute(sql`SELECT student_id AS "studentId",status,revision FROM platform.portal_contract_requests
        WHERE organization_id=${org} AND id=${id} FOR UPDATE`);
      if (!request || request.status !== "pending" || Number(request.revision) !== revision) throw new ConflictException("Solicitação inexistente, decidida ou alterada. Atualize a tela.");
      if (agreement && agreement.studentId !== String(request.studentId)) throw new ConflictException("O contrato deve pertencer ao aluno da solicitação.");
      const result = agreement ? await this.enrollments.createAgreementInTransaction(tx, org, actor, agreement) : null;
      const status = agreement ? "approved" : "rejected";
      await tx.execute(sql`UPDATE platform.portal_contract_requests SET status=${status},decided_at=now(),decided_by=${actor},revision=revision+1
        WHERE organization_id=${org} AND id=${id}`);
      return { id, status, revision: revision + 1, studentPlanId: result?.studentPlanId ?? null };
    });
  }

  private async authorizedStudent(userId: string, studentId: string, scope: "personalAccess" | "academicAccess" | "contractAccess") {
    const orgId = await this.organizationId();
    const { rows: grants } = await this.core.execute<{ kind: string; guardianId: string | null }>(sql`
      SELECT access_kind AS kind,guardian_id AS "guardianId" FROM platform.portal_access
      WHERE organization_id=${orgId} AND user_id=${userId} AND student_id=${studentId}
        AND revoked_at IS NULL AND ${sql.raw(scope === "personalAccess" ? "personal_access" : scope === "academicAccess" ? "academic_access" : "contract_access")}`);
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
        AND ((${hasStudentGrant} AND (${scope !== "contractAccess"} OR s.date_of_birth <= ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date)) OR ${verifiedGuardian})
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
