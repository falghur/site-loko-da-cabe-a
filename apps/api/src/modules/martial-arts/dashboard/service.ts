import {Inject,Injectable} from '@nestjs/common';import {sql} from '@platform/database';import {DatabaseService} from '../../../core/database/database.service.js';
@Injectable() export class SchoolDashboard{
 constructor(@Inject(DatabaseService) private readonly database:DatabaseService){}private get db(){return this.database.connections.martialArts.db;}
  async notifications(org: string, permissions: string[]) {
    const sources = [];
    if (permissions.includes("martial_arts.students.read")) sources.push(sql`
      SELECT 'registrations' AS source, count(*)::int AS total, max(created_at) AS latest
      FROM platform.student_registration_requests WHERE organization_id=${org} AND status='pending' AND anonymized_at IS NULL HAVING count(*) > 0`);
    if (permissions.includes("martial_arts.inquiries.read")) sources.push(sql`
      SELECT 'inquiries' AS source, count(*)::int AS total, max(created_at) AS latest
      FROM platform.experimental_inquiries WHERE organization_id=${org} AND status='new' HAVING count(*) > 0`);
    if (permissions.includes("martial_arts.portal.manage")) sources.push(sql`
      SELECT 'contracts' AS source, count(*)::int AS total, max(created_at) AS latest
      FROM platform.portal_contract_requests WHERE organization_id=${org} AND status='pending' HAVING count(*) > 0`);
    if (permissions.includes("martial_arts.store.orders.read")) sources.push(sql`
      SELECT 'orders' AS source, count(*)::int AS total, max(created_at) AS latest
      FROM platform.store_orders WHERE organization_id=${org} AND status='new' HAVING count(*) > 0`);
    if (permissions.includes("martial_arts.events.read")) sources.push(sql`
      SELECT 'events' AS source, count(*)::int AS total, max(created_at) AS latest
      FROM platform.school_event_registrations WHERE organization_id=${org} AND status='pending' HAVING count(*) > 0`);
    if (!sources.length) return [];
    const { rows } = await this.db.execute(sql`${sql.join(sources, sql` UNION ALL `)} ORDER BY latest DESC`);
    return rows;
  }

 async operational(org:string){const {rows:[row]}=await this.db.execute(sql`SELECT
 (SELECT count(*)::int FROM platform.students WHERE organization_id=${org} AND status='active') AS "activeStudents",
 (SELECT count(*)::int FROM platform.enrollments WHERE organization_id=${org} AND status='active') AS "activeEnrollments",
 (SELECT count(*)::int FROM platform.disciplines WHERE organization_id=${org} AND active) AS "activeDisciplines",
 (SELECT count(*)::int FROM platform.instructors WHERE organization_id=${org} AND active) AS "activeInstructors",
 (SELECT count(*)::int FROM platform.classes WHERE organization_id=${org} AND active) AS "activeClasses",
 (SELECT count(*)::int FROM platform.class_weekly_sessions s JOIN platform.classes c ON c.organization_id=s.organization_id AND c.id=s.class_id WHERE s.organization_id=${org} AND c.active AND s.weekday=extract(dow from (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo')))::int) AS "todayClasses",
 (SELECT count(*)::int FROM platform.attendance a JOIN platform.class_sessions s ON s.organization_id=a.organization_id AND s.id=a.session_id WHERE a.organization_id=${org} AND s.status='scheduled' AND s.session_date >= (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date-7 AND s.session_date <= (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date) AS "recentAttendance",
 (SELECT count(*)::int FROM platform.graduation_exams WHERE organization_id=${org} AND exam_date >= (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date) AS "upcomingExams",
 (SELECT count(*)::int FROM platform.experimental_inquiries WHERE organization_id=${org} AND status='new') AS "newInquiries",
 (SELECT count(*)::int FROM platform.experimental_inquiries WHERE organization_id=${org} AND status='scheduled' AND scheduled_at>=now()) AS "upcomingTrials"`);return row;}
 async financial(org:string){const {rows:[row]}=await this.db.execute(sql`WITH zone AS (SELECT COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo') AS name), today AS (SELECT (now() AT TIME ZONE name)::date AS day FROM zone), paid AS (SELECT charge_id,sum(amount_cents) FILTER(WHERE reversed_at IS NULL) AS amount FROM platform.payments WHERE organization_id=${org} GROUP BY charge_id), balances AS (SELECT c.due_date,c.cancelled_at,c.original_cents-c.discount_cents-COALESCE(p.amount,0) AS balance FROM platform.charges c LEFT JOIN paid p ON p.charge_id=c.id WHERE c.organization_id=${org}) SELECT
 (SELECT COALESCE(sum(amount_cents),0)::text FROM platform.payments,today WHERE organization_id=${org} AND reversed_at IS NULL AND payment_date>=date_trunc('month',today.day)::date AND payment_date<=today.day) AS "receivedThisMonth",
 COALESCE(sum(balance) FILTER(WHERE cancelled_at IS NULL),0)::text AS outstanding,
 COALESCE(sum(balance) FILTER(WHERE cancelled_at IS NULL AND due_date<(SELECT day FROM today)),0)::text AS overdue,
 count(*) FILTER(WHERE cancelled_at IS NULL AND balance>0 AND due_date BETWEEN (SELECT day FROM today) AND (SELECT day FROM today)+7)::int AS "dueWithinWeek" FROM balances`);return row;}
}
