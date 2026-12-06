import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { sql } from "@platform/database";
import { DatabaseService } from "../../../core/database/database.service.js";
import { validatePortalTargets } from "./portal-targets.js";
import type { PortalGrant } from "./portal-types.js";
import type { z } from "zod";
import type { createPortalInvitation, createPortalRecovery } from "./contracts.js";
import type { CoreTransaction } from "../database-types.js";

type InvitationInput = z.infer<typeof createPortalInvitation>;
type RecoveryInput = z.infer<typeof createPortalRecovery>;
type PreparedInvite = InvitationInput & { id: string; token: string; tokenDigest: string };

@Injectable()
export class PortalAccess {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  private get core() { return this.database.connections.core.db; }
  private get school() { return this.database.connections.martialArts.db; }

  async recipients(organizationId: string, search: string) {
    const pattern = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
    const [{ rows: students }, { rows: guardians }, { rows: relationships }] = await Promise.all([
      this.school.execute<{ id: string; fullName: string; preferredName: string | null; dateOfBirth: string; email: string | null; status: string }>(sql`
        SELECT id,full_name AS "fullName",preferred_name AS "preferredName",date_of_birth AS "dateOfBirth",email,status
        FROM platform.students WHERE organization_id=${organizationId}
          AND (${!search} OR full_name ILIKE ${pattern} ESCAPE '\\')
        ORDER BY full_name,id LIMIT 300
      `),
      this.school.execute<{ id: string; name: string; email: string | null; phone: string | null }>(sql`
        SELECT id,name,email,phone FROM platform.guardians WHERE organization_id=${organizationId}
          AND (${!search} OR name ILIKE ${pattern} ESCAPE '\\' OR COALESCE(email,'') ILIKE ${pattern} ESCAPE '\\')
        ORDER BY name,id LIMIT 300
      `),
      this.school.execute<{ studentId: string; guardianId: string; authorizedContact: boolean; responsiblePayer: boolean }>(sql`
        SELECT sg.student_id AS "studentId",sg.guardian_id AS "guardianId",
          sg.authorized_contact AS "authorizedContact",sg.responsible_payer AS "responsiblePayer"
        FROM platform.student_guardians sg JOIN platform.students s
          ON s.organization_id=sg.organization_id AND s.id=sg.student_id
        WHERE sg.organization_id=${organizationId} AND (${!search} OR s.full_name ILIKE ${pattern} ESCAPE '\\')
      `),
    ]);
    const names = new Map(students.map((student) => [String(student.id), student.fullName]));
    const dependents = new Map<string, Array<{ studentId: string; studentName: string; authorizedContact: boolean; responsiblePayer: boolean }>>();
    for (const link of relationships) {
      const guardianId = String(link.guardianId);
      const current = dependents.get(guardianId) ?? [];
      const studentId = String(link.studentId);
      const studentName = names.get(studentId);
      if (studentName) current.push({ studentId, studentName, authorizedContact: Boolean(link.authorizedContact), responsiblePayer: Boolean(link.responsiblePayer) });
      dependents.set(guardianId, current);
    }
    return {
      students: students.map((student) => ({ ...student, id: String(student.id), dateOfBirth: dateOnly(student.dateOfBirth) })),
      guardians: guardians.map((guardian) => ({
        ...guardian, id: String(guardian.id), dependents: (dependents.get(String(guardian.id)) ?? []).sort((a, b) => a.studentName.localeCompare(b.studentName, "pt-BR")),
      })),
    };
  }

  async list(organizationId: string) {
    const [{ rows: accounts }, { rows: accessRows }, { rows: invitations }] = await Promise.all([
      this.core.execute(sql`
        SELECT a.user_id AS "userId",u.name,u.email,u.username,a.status,a.created_at AS "createdAt",
          a.suspended_at AS "suspendedAt",
          ARRAY(SELECT DISTINCT x.access_kind FROM platform.portal_access x
            WHERE x.organization_id=a.organization_id AND x.user_id=a.user_id ORDER BY x.access_kind) AS roles
        FROM platform.portal_accounts a JOIN platform.users u ON u.id=a.user_id
        WHERE a.organization_id=${organizationId} ORDER BY u.name,u.id LIMIT 201
      `),
      this.core.execute(sql`
        SELECT id,user_id AS "userId",access_kind AS kind,student_id AS "studentId",guardian_id AS "guardianId",
          personal_access AS "personalAccess",academic_access AS "academicAccess",financial_access AS "financialAccess",contract_access AS "contractAccess",
          child_account_authorized AS "childAccountAuthorized",verified_by AS "verifiedBy",verified_at AS "verifiedAt",
          revoked_at AS "revokedAt"
        FROM platform.portal_access WHERE organization_id=${organizationId}
        ORDER BY created_at DESC,id DESC LIMIT 1000
      `),
      this.core.execute(sql`
        SELECT id,purpose,recipient_name AS "recipientName",recipient_email AS "recipientEmail",
          recipient_username AS "recipientUsername",target_user_id AS "targetUserId",created_by AS "createdBy",
          created_at AS "createdAt",expires_at AS "expiresAt",consumed_at AS "consumedAt",revoked_at AS "revokedAt",
          CASE WHEN consumed_at IS NOT NULL THEN 'used' WHEN revoked_at IS NOT NULL THEN 'revoked'
            WHEN expires_at <= now() THEN 'expired' ELSE 'pending' END AS status
        FROM platform.portal_invitations WHERE organization_id=${organizationId}
        ORDER BY created_at DESC,id DESC LIMIT 200
      `),
    ]);
    const studentIds = [...new Set(accessRows.flatMap((row) => row.studentId ? [String(row.studentId)] : []))];
    const guardianIds = [...new Set(accessRows.flatMap((row) => row.guardianId ? [String(row.guardianId)] : []))];
    const [{ rows: studentNames }, { rows: guardianNames }] = await Promise.all([
      studentIds.length ? this.school.execute(sql`
        SELECT id,full_name AS name FROM platform.students WHERE organization_id=${organizationId} AND id IN (${sql.join(studentIds.map((id) => sql`${id}`), sql`, `)})
      `) : Promise.resolve({ rows: [] }),
      guardianIds.length ? this.school.execute(sql`
        SELECT id,name FROM platform.guardians WHERE organization_id=${organizationId} AND id IN (${sql.join(guardianIds.map((id) => sql`${id}`), sql`, `)})
      `) : Promise.resolve({ rows: [] }),
    ]);
    const studentNameById = new Map(studentNames.map((row) => [String(row.id), String(row.name)]));
    const guardianNameById = new Map(guardianNames.map((row) => [String(row.id), String(row.name)]));
    return {
      accounts: accounts.slice(0, 200).map((account) => ({
        ...account, userId: String(account.userId), roles: account.roles as string[],
        access: accessRows.filter((row) => String(row.userId) === String(account.userId)).map((row) => ({
          ...row, id: String(row.id), studentId: row.studentId ? String(row.studentId) : null,
          guardianId: row.guardianId ? String(row.guardianId) : null,
          studentName: row.studentId ? studentNameById.get(String(row.studentId)) ?? "Aluno indisponível" : null,
          guardianName: row.guardianId ? guardianNameById.get(String(row.guardianId)) ?? "Responsável indisponível" : null,
        })),
      })),
      accountsHasMore: accounts.length > 200,
      invitations: invitations.map((item) => ({ ...item, id: String(item.id), targetUserId: item.targetUserId ? String(item.targetUserId) : null })),
    };
  }

  async createInvitations(organizationId: string, actorId: string, inputs: readonly InvitationInput[]) {
    await this.requireSchool(organizationId);
    for (const input of inputs) await validatePortalTargets(this.database, organizationId, input.accesses);
    const prepared: PreparedInvite[] = inputs.map((input) => {
      const token = randomBytes(32).toString("base64url");
      return { ...input, id: randomUUID(), token, tokenDigest: digest(token) };
    });
    await this.core.transaction(async (tx) => {
      for (const invite of prepared) {
        await this.insertActivationInvite(tx, organizationId, actorId, invite);
      }
    });
    const origin = this.publicOrigin();
    return { items: prepared.map(({ id, token, recipientName, recipientEmail, recipientUsername, accesses }) => ({
      id, purpose: "activation", recipientName, recipientEmail, recipientUsername,
      accessCount: accesses.length, invitationUrl: new URL(`/portal/ativar/#${token}`, origin).toString(),
    })) };
  }

  async regenerateInvitation(organizationId: string, actorId: string, oldId: string) {
    const { rows: [old] } = await this.core.execute(sql`
      SELECT purpose,recipient_name AS "recipientName",recipient_email AS "recipientEmail",recipient_username AS "recipientUsername",
        token_digest AS "tokenDigest",consumed_at AS "consumedAt"
      FROM platform.portal_invitations WHERE organization_id=${organizationId} AND id=${oldId}
    `);
    if (!old || old.purpose !== "activation") throw new NotFoundException("Convite não encontrado.");
    if (old.consumedAt) throw new ConflictException("Convite já utilizado; use recuperação assistida para a conta existente.");
    const { rows: accessRows } = await this.core.execute(sql`
      SELECT access_kind AS kind,student_id AS "studentId",guardian_id AS "guardianId",personal_access AS "personalAccess",
        academic_access AS "academicAccess",financial_access AS "financialAccess",contract_access AS "contractAccess",child_account_authorized AS "childAccountAuthorized",
        relationship_verified_at IS NOT NULL AS "relationshipVerified"
      FROM platform.portal_invitation_access WHERE organization_id=${organizationId} AND invitation_id=${oldId}
    `);
    const accesses = accessRows.map((row) => ({ ...row, studentId: row.studentId ? String(row.studentId) : null, guardianId: row.guardianId ? String(row.guardianId) : null })) as PortalGrant[];
    await validatePortalTargets(this.database, organizationId, accesses);
    const token = randomBytes(32).toString("base64url");
    const newInvite: PreparedInvite = {
      id: randomUUID(), token, tokenDigest: digest(token), recipientName: String(old.recipientName),
      recipientEmail: old.recipientEmail ? String(old.recipientEmail) : null,
      recipientUsername: old.recipientUsername ? String(old.recipientUsername) : null,
      identityVerified: true, accesses,
    };
    await this.core.transaction(async (tx) => {
      await tx.execute(sql`UPDATE platform.portal_invitations SET revoked_at=COALESCE(revoked_at,now()),revoked_by=COALESCE(revoked_by,${actorId})
        WHERE organization_id=${organizationId} AND id=${oldId} AND consumed_at IS NULL`);
      await tx.execute(sql`INSERT INTO platform.portal_access_events(organization_id,actor_id,invitation_id,event_type) VALUES (${organizationId},${actorId},${oldId},'invitation_revoked')`);
      await this.insertActivationInvite(tx, organizationId, actorId, newInvite);
    });
    return { id: newInvite.id, invitationUrl: new URL(`/portal/ativar/#${token}`, this.publicOrigin()).toString() };
  }

  async revokeInvitation(organizationId: string, actorId: string, invitationId: string) {
    return this.core.transaction(async (tx) => {
      const { rows: [invite] } = await tx.execute(sql`UPDATE platform.portal_invitations SET revoked_at=now(),revoked_by=${actorId}
        WHERE organization_id=${organizationId} AND id=${invitationId} AND consumed_at IS NULL AND revoked_at IS NULL RETURNING id`);
      if (!invite) throw new ConflictException("Convite não está pendente ou já foi utilizado.");
      await tx.execute(sql`INSERT INTO platform.portal_access_events(organization_id,actor_id,invitation_id,event_type) VALUES (${organizationId},${actorId},${invitationId},'invitation_revoked')`);
      return { revoked: true };
    });
  }

  async createRecoveryInvitation(organizationId: string, actorId: string, input: RecoveryInput) {
    const { rows: [account] } = await this.core.execute(sql`
      SELECT u.id,u.name,u.email,u.username FROM platform.portal_accounts a JOIN platform.users u ON u.id=a.user_id
      WHERE a.organization_id=${organizationId} AND a.user_id=${input.userId} AND a.status='active' AND u.is_active
    `);
    if (!account) throw new NotFoundException("Conta do portal não encontrada ou suspensa.");
    if (!account.email && !account.username) throw new ConflictException("A conta não tem e-mail nem usuário para entrar.");
    const token = randomBytes(32).toString("base64url");
    const tokenDigest = digest(token);
    const { rows: [invite] } = await this.core.transaction(async (tx) => {
      const { rows } = await tx.execute(sql`
        INSERT INTO platform.portal_invitations (
          organization_id,purpose,recipient_name,recipient_email,recipient_username,target_user_id,token_digest,
          created_by,identity_verified_by,identity_verified_at,expires_at
        ) VALUES (${organizationId},'recovery',${account.name},${account.email},${account.username},${input.userId},${tokenDigest},
          ${actorId},${actorId},now(),now()+interval '1 hour') RETURNING id
      `);
      await tx.execute(sql`INSERT INTO platform.portal_access_events(organization_id,actor_id,user_id,invitation_id,event_type)
        VALUES (${organizationId},${actorId},${input.userId},${rows[0].id},'recovery_created')`);
      return { rows };
    });
    return { id: String(invite.id), recipientName: account.name, invitationUrl: new URL(`/portal/recuperar-acesso/#${token}`, this.publicOrigin()).toString() };
  }

  async changeAccountStatus(organizationId: string, actorId: string, userId: string, status: "active" | "suspended") {
    return this.core.transaction(async (tx) => {
      const { rows: [current] } = await tx.execute(sql`SELECT status FROM platform.portal_accounts
        WHERE organization_id=${organizationId} AND user_id=${userId} FOR UPDATE`);
      if (!current) throw new NotFoundException("Conta do portal não encontrada.");
      if (current.status === status) return { status };
      await tx.execute(sql`UPDATE platform.portal_accounts SET status=${status},updated_by=${actorId},updated_at=now(),
        suspended_at=${status === "suspended" ? sql`now()` : null},suspended_by=${status === "suspended" ? actorId : null}
        WHERE organization_id=${organizationId} AND user_id=${userId}`);
      await tx.execute(sql`INSERT INTO platform.portal_access_events(organization_id,actor_id,user_id,event_type)
        VALUES (${organizationId},${actorId},${userId},${status === "suspended" ? "account_suspended" : "account_restored"})`);
      return { status };
    });
  }

  async revokeSessions(organizationId: string, actorId: string, userId: string) {
    const { rows: [account] } = await this.core.execute(sql`SELECT 1 FROM platform.portal_accounts WHERE organization_id=${organizationId} AND user_id=${userId}`);
    if (!account) throw new NotFoundException("Conta do portal não encontrada.");
    const { rows } = await this.core.transaction(async (tx) => {
      const result = await tx.execute(sql`UPDATE platform.sessions SET revoked_at=now()
        WHERE organization_id=${organizationId} AND user_id=${userId} AND audience='martial_portal' AND revoked_at IS NULL RETURNING id`);
      await tx.execute(sql`INSERT INTO platform.portal_access_events(organization_id,actor_id,user_id,event_type)
        VALUES (${organizationId},${actorId},${userId},'sessions_revoked')`);
      return { rows: result.rows };
    });
    return { revokedSessions: rows.length };
  }

  async revokeAccess(organizationId: string, actorId: string, accessId: string) {
    return this.core.transaction(async (tx) => {
      const { rows: [access] } = await tx.execute(sql`UPDATE platform.portal_access SET revoked_at=now(),revoked_by=${actorId}
        WHERE organization_id=${organizationId} AND id=${accessId} AND revoked_at IS NULL RETURNING id,user_id AS "userId"`);
      if (!access) throw new NotFoundException("Acesso do dependente não encontrado.");
      await tx.execute(sql`INSERT INTO platform.portal_access_events(organization_id,actor_id,user_id,access_id,event_type)
        VALUES (${organizationId},${actorId},${access.userId},${accessId},'access_revoked')`);
      return { revoked: true };
    });
  }

  private async insertActivationInvite(tx: CoreTransaction, organizationId: string, actorId: string, invite: PreparedInvite) {
    await tx.execute(sql`
      INSERT INTO platform.portal_invitations (
        organization_id,id,purpose,recipient_name,recipient_email,recipient_username,target_user_id,token_digest,
        created_by,identity_verified_by,identity_verified_at,expires_at
      ) VALUES (${organizationId},${invite.id},'activation',${invite.recipientName},${invite.recipientEmail},${invite.recipientUsername},NULL,
        ${invite.tokenDigest},${actorId},${actorId},now(),now()+interval '7 days')
    `);
    for (const grant of invite.accesses) {
      await tx.execute(sql`
        INSERT INTO platform.portal_invitation_access (
          organization_id,invitation_id,access_kind,student_id,guardian_id,personal_access,academic_access,financial_access,contract_access,
          child_account_authorized,relationship_verified_by,relationship_verified_at
        ) VALUES (
          ${organizationId},${invite.id},${grant.kind},${grant.studentId},${grant.guardianId},${grant.personalAccess},${grant.academicAccess},
          ${grant.financialAccess},${grant.contractAccess},${grant.childAccountAuthorized},${grant.relationshipVerified ? actorId : null},${grant.relationshipVerified ? sql`now()` : null}
        )
      `);
    }
    await tx.execute(sql`INSERT INTO platform.portal_access_events(organization_id,actor_id,invitation_id,event_type)
      VALUES (${organizationId},${actorId},${invite.id},'invitation_created')`);
  }

  private async requireSchool(organizationId: string) {
    const { rows } = await this.core.execute(sql`SELECT 1 FROM platform.organizations WHERE id=${organizationId} AND kind='martial_arts'`);
    if (!rows.length) throw new NotFoundException("Escola não encontrada.");
  }

  private publicOrigin() {
    const origin = process.env.MARTIAL_ARTS_APP_ORIGIN ?? "";
    try {
      const parsed = new URL(origin);
      if (parsed.origin !== origin || !["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw new Error();
      return origin;
    } catch { throw new ConflictException("Configure a origem pública de Artes Marciais para gerar convites."); }
  }
}

function digest(token: string) { return createHash("sha256").update(token).digest("hex"); }
function dateOnly(value: unknown) { return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10); }

