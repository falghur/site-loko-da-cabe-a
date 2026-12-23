import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { sql } from '@platform/database';
import { boundary, cookie, cookieName, csrf, type AuthRequest } from '../../../core/auth/auth-request.js';
import { AuthService } from '../../../core/auth/auth.service.js';
import { DatabaseService } from '../../../core/database/database.service.js';

@Injectable()
export class SchoolAccess {
  constructor(@Inject(AuthService) private readonly auth: AuthService, @Inject(DatabaseService) private readonly database: DatabaseService) {}
  async notificationPermissions(request: AuthRequest, organizationId: string) {
    const config = boundary(request, false);
    const { row } = await this.auth.session(cookie(request, cookieName(config, 'session')));
    if (row.organization_id !== organizationId) throw new ForbiddenException('Acesso não autorizado.');
    const membership = await this.auth.requireMembership(row.user_id, organizationId, false);
    if (membership.kind !== "martial_arts") throw new ForbiddenException('Acesso não autorizado.');
    return membership.permissions;
  }

  async authorize(request: AuthRequest, organizationId: string, permission: string, mutation = false) {
    const config = boundary(request, mutation);
    const { row, csrf: token } = await this.auth.session(cookie(request, cookieName(config, 'session')));
    if (mutation) csrf(request, token);
    if (row.organization_id !== organizationId) throw new ForbiddenException('Acesso não autorizado.');
    const { rows } = await this.database.connections.core.db.execute(sql`
      SELECT 1 FROM platform.memberships m
      JOIN platform.organizations o ON o.id=m.organization_id AND o.kind='martial_arts'
      JOIN platform.sessions s ON s.id=${row.id} AND s.user_id=m.user_id AND s.organization_id=m.organization_id
      WHERE m.organization_id=${organizationId} AND m.user_id=${row.user_id} AND m.is_active
        AND s.revoked_at IS NULL AND s.expires_at > now()
        AND EXISTS (SELECT 1 FROM platform.role_permissions WHERE role_key=m.role_key AND permission_key=${permission})
    `);
    if (!rows.length) throw new ForbiddenException('Acesso não autorizado.');
    return row.user_id;
  }
  async authorizeEither(request: AuthRequest, organizationId: string, permissions: readonly [string, string], mutation = false) {
    const config = boundary(request, mutation);
    const { row, csrf: token } = await this.auth.session(cookie(request, cookieName(config, 'session')));
    if (mutation) csrf(request, token);
    if (row.organization_id !== organizationId) throw new ForbiddenException('Acesso não autorizado.');
    const { rows } = await this.database.connections.core.db.execute(sql`
      SELECT 1 FROM platform.memberships m
      JOIN platform.organizations o ON o.id=m.organization_id AND o.kind='martial_arts'
      JOIN platform.sessions s ON s.id=${row.id} AND s.user_id=m.user_id AND s.organization_id=m.organization_id
      WHERE m.organization_id=${organizationId} AND m.user_id=${row.user_id} AND m.is_active
        AND s.revoked_at IS NULL AND s.expires_at > now()
        AND (EXISTS (SELECT 1 FROM platform.role_permissions WHERE role_key=m.role_key AND permission_key=${permissions[0]})
          OR EXISTS (SELECT 1 FROM platform.role_permissions WHERE role_key=m.role_key AND permission_key=${permissions[1]}))
    `);
    if (!rows.length) throw new ForbiddenException('Acesso não autorizado.');
    return row.user_id;
  }
  async assignedTrainingClasses(org:string,actor:string){
    const {rows}=await this.database.connections.martialArts.db.execute<{classId:string;disciplineId:string;instructorId:string}>(sql`
      SELECT c.id AS "classId",c.discipline_id AS "disciplineId",i.id AS "instructorId"
      FROM platform.instructors i
      JOIN platform.class_instructors ci ON ci.organization_id=i.organization_id AND ci.instructor_id=i.id
      JOIN platform.classes c ON c.organization_id=i.organization_id AND c.id=ci.class_id AND c.active
      JOIN platform.instructor_disciplines link ON link.organization_id=i.organization_id AND link.instructor_id=i.id AND link.discipline_id=c.discipline_id
      JOIN platform.disciplines d ON d.organization_id=i.organization_id AND d.id=c.discipline_id AND d.active
      WHERE i.organization_id=${org} AND i.platform_user_id=${actor} AND i.active`);
    return rows;
  }
  async isSchool(organizationId: string) {
    const { rows } = await this.database.connections.core.db.execute(sql`SELECT 1 FROM platform.organizations WHERE id=${organizationId} AND kind='martial_arts'`);
    return rows.length > 0;
  }
  async authorizeAttendance(request:AuthRequest,organizationId:string,sessionId:string,mutation:boolean) {
    let actor:string;
    try { return await this.authorize(request,organizationId,mutation?'martial_arts.attendance.manage':'martial_arts.attendance.read',mutation); }
    catch(error) { if(!(error instanceof ForbiddenException)) throw error; }
    actor=await this.authorize(request,organizationId,mutation?'martial_arts.attendance.assigned.manage':'martial_arts.attendance.assigned.read',mutation);
    const {rows}=await this.database.connections.martialArts.db.execute(sql`SELECT 1 FROM platform.class_sessions s JOIN platform.class_instructors ci ON ci.organization_id=s.organization_id AND ci.class_id=s.class_id JOIN platform.instructors i ON i.organization_id=ci.organization_id AND i.id=ci.instructor_id WHERE s.organization_id=${organizationId} AND s.id=${sessionId} AND i.platform_user_id=${actor} AND i.active`);
    if(!rows.length) throw new ForbiddenException('Acesso não autorizado.');
    return actor;
  }

  async authorizeClassAttendance(request:AuthRequest,organizationId:string,classId:string) {
    let actor:string;
    try { return await this.authorize(request,organizationId,'martial_arts.attendance.read'); }
    catch(error) { if(!(error instanceof ForbiddenException)) throw error; }
    actor=await this.authorize(request,organizationId,'martial_arts.attendance.assigned.read');
    const {rows}=await this.database.connections.martialArts.db.execute(sql`SELECT 1 FROM platform.classes c JOIN platform.class_instructors ci ON ci.organization_id=c.organization_id AND ci.class_id=c.id JOIN platform.instructors i ON i.organization_id=ci.organization_id AND i.id=ci.instructor_id WHERE c.organization_id=${organizationId} AND c.id=${classId} AND i.platform_user_id=${actor} AND i.active`);
    if(!rows.length) throw new ForbiddenException('Acesso não autorizado.');
    return actor;
  }

  async authorizeEmergencyContact(request:AuthRequest,organizationId:string,studentId:string) {
    try {
      const actor=await this.authorize(request,organizationId,'martial_arts.students.read');
      await this.authorize(request,organizationId,'martial_arts.guardians.read');
      return actor;
    } catch(error) {
      if(!(error instanceof ForbiddenException)) throw error;
    }
    const actor=await this.authorize(request,organizationId,'martial_arts.attendance.assigned.read');
    const {rows}=await this.database.connections.martialArts.db.execute(sql`
      SELECT 1 FROM platform.enrollments e
      JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.ended_at IS NULL
      JOIN platform.class_instructors ci ON ci.organization_id=ec.organization_id AND ci.class_id=ec.class_id
      JOIN platform.instructors i ON i.organization_id=ci.organization_id AND i.id=ci.instructor_id AND i.active
      JOIN platform.students s ON s.organization_id=e.organization_id AND s.id=e.student_id AND s.status='active'
      WHERE e.organization_id=${organizationId} AND e.student_id=${studentId} AND e.status='active'
        AND i.platform_user_id=${actor} LIMIT 1
    `);
    if(!rows.length) throw new ForbiddenException('Acesso não autorizado.');
    return actor;
  }

}
