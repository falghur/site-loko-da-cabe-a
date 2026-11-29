import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { isValidAdminEmail, normalizeAdminEmail, validateAdminPassword } from "@platform/auth-security/admin-input";
import { hashAdminPassword } from "@platform/auth-security/password-hash";
import { sql } from "@platform/database";
import { z } from "zod";
import { DatabaseService } from "../database/database.service.js";

const scope = z.object({ organizationId: z.uuid(), role: z.string().max(64) });
const email = z.string().max(254).transform(normalizeAdminEmail).refine(isValidAdminEmail);
export const panelAccessChange = z.discriminatedUnion("action", [
  scope.extend({ action: z.literal("created"), email, name: z.string().trim().min(1).max(120), password: z.string().max(1024) }).strict(),
  scope.extend({ action: z.literal("linked"), email }).strict(),
  scope.extend({ action: z.literal("changed"), userId: z.uuid(), active: z.boolean() }).strict(),
]);
export const panelAccessQuery = z.strictObject({
  organizationId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
});

@Injectable()
export class PanelAccess {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  async list(query: z.infer<typeof panelAccessQuery>) {
    const db = this.database.connections.core.db;
    const { rows: organizations } = await db.execute<{ id: string; name: string; kind: string }>(sql`
      SELECT id,name,kind FROM platform.organizations WHERE kind IN ('automotive','martial_arts') ORDER BY name,id
    `);
    const current = query.organizationId ?? organizations[0]?.id ?? null;
    if (!current) return { organizations, organizationId: null, roles: [], items: [], hasMore: false };
    const organization = organizations.find(({ id }) => id === current);
    if (!organization) throw new NotFoundException("Organização indisponível.");
    const pageSize = 30;
    const [{ rows: roles }, { rows: accounts }] = await Promise.all([
      db.execute<{ key: string }>(sql`SELECT key FROM platform.panel_assignable_roles WHERE kind=${organization.kind} ORDER BY key`),
      db.execute(sql`
        SELECT u.id,u.name,u.email,m.role_key AS role,m.is_active AS active,
          NOT EXISTS (SELECT 1 FROM platform.platform_administrators a WHERE a.user_id=u.id) AS manageable
        FROM platform.memberships m JOIN platform.users u ON u.id=m.user_id
        WHERE m.organization_id=${current}
        ORDER BY u.name,u.id LIMIT ${pageSize + 1} OFFSET ${(query.page - 1) * pageSize}
      `),
    ]);
    return { organizations, organizationId: current, roles: roles.map(({ key }) => key), items: accounts.slice(0, pageSize), hasMore: accounts.length > pageSize };
  }

  async change(sessionId: string, input: z.infer<typeof panelAccessChange>) {
    let hash: string | null = null;
    if (input.action === "created") {
      const issue = validateAdminPassword(input.password);
      if (issue) throw new BadRequestException(issue);
      hash = await hashAdminPassword(input.password);
    }
    try {
      await this.database.connections.core.db.execute(sql`
        SELECT platform.manage_panel_access(${sessionId}::uuid,${input.organizationId}::uuid,${input.action}::text,
          ${input.action === "changed" ? input.userId : null}::uuid,
          ${input.action === "changed" ? null : input.email}::text,
          ${input.action === "created" ? input.name : null}::text,${hash}::text,${input.role}::text,
          ${input.action === "changed" ? input.active : true}::boolean)
      `);
    } catch (error) {
      const cause: unknown = error instanceof Error ? error.cause : null;
      const code = cause && typeof cause === "object" && "code" in cause ? cause.code : undefined;
      if (code === "42501") throw new ForbiddenException("Acesso não autorizado.");
      if (code === "22023") throw new BadRequestException("Perfil indisponível para esta empresa.");
      if (code === "P0002") throw new NotFoundException("Conta ou vínculo indisponível.");
      if (code === "23505") throw new ConflictException("Conta ou vínculo já cadastrado.");
      throw error;
    }
  }
}
