import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import { sql } from "@platform/database";
import { boundary, cookie, cookieName, csrf, type AuthRequest } from "../../../core/auth/auth-request.js";
import { AuthService } from "../../../core/auth/auth.service.js";
import { DatabaseService } from "../../../core/database/database.service.js";

@Injectable()
export class InventoryAccess {
  constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(DatabaseService) private readonly database: DatabaseService,
  ) {}

  async notificationPermissions(request: AuthRequest, organizationId: string) {
    const config = boundary(request, false);
    const { row } = await this.auth.session(cookie(request, cookieName(config, 'session')));
    if (row.organization_id !== organizationId) throw new ForbiddenException('Acesso não autorizado.');
    const membership = await this.auth.requireMembership(row.user_id, organizationId, true);
    if (membership.kind !== "automotive") throw new ForbiddenException('Acesso não autorizado.');
    return membership.permissions;
  }

  async authorize(request: AuthRequest, organizationId: string, permission: string, mutation = false) {
    const config = boundary(request, mutation);
    const { row, csrf: token } = await this.auth.session(cookie(request, cookieName(config, "session")));
    if (mutation) csrf(request, token);
    if (row.organization_id !== organizationId) throw new ForbiddenException("Acesso não autorizado.");

    const { rows } = await this.database.connections.core.db.execute(sql`
      SELECT 1 FROM platform.memberships m
      JOIN platform.organizations o ON o.id=m.organization_id AND o.kind='automotive'
      JOIN platform.sessions s ON s.id=${row.id} AND s.user_id=m.user_id AND s.organization_id=m.organization_id
      WHERE m.organization_id=${organizationId} AND m.user_id=${row.user_id} AND m.is_active
        AND s.revoked_at IS NULL AND s.expires_at > now()
        AND EXISTS (SELECT 1 FROM platform.role_permissions WHERE role_key=m.role_key AND permission_key='automotive.admin.access')
        AND EXISTS (SELECT 1 FROM platform.role_permissions WHERE role_key=m.role_key AND permission_key=${permission})
    `);
    if (!rows.length) throw new ForbiddenException("Acesso não autorizado.");
    return row.user_id;
  }

  async authorizeEither(request: AuthRequest, organizationId: string, permissions: readonly [string, string], mutation = false) {
    const config = boundary(request, mutation);
    const { row, csrf: token } = await this.auth.session(cookie(request, cookieName(config, "session")));
    if (mutation) csrf(request, token);
    if (row.organization_id !== organizationId) throw new ForbiddenException("Acesso não autorizado.");
    const { rows } = await this.database.connections.core.db.execute(sql`
      SELECT 1 FROM platform.memberships m
      JOIN platform.organizations o ON o.id=m.organization_id AND o.kind='automotive'
      JOIN platform.sessions s ON s.id=${row.id} AND s.user_id=m.user_id AND s.organization_id=m.organization_id
      WHERE m.organization_id=${organizationId} AND m.user_id=${row.user_id} AND m.is_active
        AND s.revoked_at IS NULL AND s.expires_at > now()
        AND EXISTS (SELECT 1 FROM platform.role_permissions WHERE role_key=m.role_key AND permission_key='automotive.admin.access')
        AND EXISTS (SELECT 1 FROM platform.role_permissions WHERE role_key=m.role_key
          AND (permission_key=${permissions[0]} OR permission_key=${permissions[1]}))
    `);
    if (!rows.length) throw new ForbiddenException("Acesso não autorizado.");
    return row.user_id;
  }

  async publicOrganization(organizationId: string) {
    const { rows } = await this.database.connections.core.db.execute(sql`
      SELECT 1 FROM platform.organizations WHERE id=${organizationId} AND kind='automotive'
    `);
    return rows.length > 0;
  }
}
