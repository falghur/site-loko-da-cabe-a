import {schoolReceipts} from "../finance/receipts.js";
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

 async operational(org:string, filters:{from?:string;to?:string;enrollmentStatus:string}, permissions:string[]=[]){const {rows:[row]}=await this.db.execute(sql`
 WITH school_day AS (
   SELECT (now() AT TIME ZONE coalesce((SELECT timezone FROM platform.school_settings
     WHERE organization_id=${org}),'America/Sao_Paulo'))::date AS today
 ), bounds AS (
   SELECT coalesce(${filters.from ?? null}::date,today-6) AS start_day,
     coalesce(${filters.to ?? null}::date,today) AS end_day FROM school_day
 ), marks AS (
   SELECT s.session_date, count(*) AS total, count(*) FILTER (WHERE a.status IN ('present','late')) AS attended
   FROM platform.attendance a JOIN platform.class_sessions s ON s.organization_id=a.organization_id AND s.id=a.session_id
   CROSS JOIN bounds
   WHERE a.organization_id=${org} AND s.status<>'cancelled' AND s.session_date BETWEEN start_day AND end_day
   GROUP BY s.session_date
 ), by_discipline AS (
   SELECT d.name, count(*) AS total FROM platform.enrollments e JOIN platform.disciplines d
     ON d.organization_id=e.organization_id AND d.id=e.discipline_id
   WHERE e.organization_id=${org} AND (${filters.enrollmentStatus}='all' OR e.status=${filters.enrollmentStatus}) GROUP BY d.id,d.name
 )
 SELECT
 (SELECT coalesce(jsonb_agg(jsonb_build_object('label',name,'value',total) ORDER BY total DESC,name),'[]'::jsonb)
   FROM by_discipline) AS disciplines,
 (SELECT jsonb_agg(jsonb_build_object('date',start_day+n,'total',coalesce(total,0),'attended',coalesce(attended,0))
   ORDER BY n) FROM bounds CROSS JOIN generate_series(0,end_day-start_day) n
   LEFT JOIN marks ON marks.session_date=start_day+n) AS days,
 (SELECT count(*)::int FROM platform.students WHERE organization_id=${org} AND status='active') AS "activeStudents",
 (SELECT count(*)::int FROM platform.enrollments WHERE organization_id=${org} AND status='active') AS "activeEnrollments",
 (SELECT count(*)::int FROM platform.disciplines WHERE organization_id=${org} AND active) AS "activeDisciplines",
 (SELECT count(*)::int FROM platform.instructors WHERE organization_id=${org} AND active) AS "activeInstructors",
 (SELECT count(*)::int FROM platform.classes WHERE organization_id=${org} AND active) AS "activeClasses",
 (SELECT count(*)::int FROM platform.class_weekly_sessions s JOIN platform.classes c ON c.organization_id=s.organization_id AND c.id=s.class_id WHERE s.organization_id=${org} AND c.active AND s.weekday=extract(dow from (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo')))::int) AS "todayClasses",
 (SELECT count(*)::int FROM platform.attendance a JOIN platform.class_sessions s ON s.organization_id=a.organization_id AND s.id=a.session_id
   CROSS JOIN school_day WHERE a.organization_id=${org} AND s.status<>'cancelled' AND s.session_date BETWEEN today-6 AND today) AS "recentAttendance",
 (SELECT count(*)::int FROM platform.school_events WHERE organization_id=${org}
   AND ${permissions.includes("martial_arts.events.read")} AND state='published' AND ends_at>=now()) AS "upcomingEvents",
 (SELECT count(*)::int FROM platform.graduation_exams WHERE ${permissions.includes("martial_arts.exams.read")} AND organization_id=${org} AND exam_date >= (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date) AS "upcomingExams",
 (SELECT count(*)::int FROM platform.experimental_inquiries WHERE ${permissions.includes("martial_arts.inquiries.read")} AND organization_id=${org} AND status='new') AS "newInquiries",
 (SELECT count(*)::int FROM platform.experimental_inquiries WHERE ${permissions.includes("martial_arts.inquiries.read")} AND organization_id=${org} AND status='scheduled' AND scheduled_at>=now()) AS "upcomingTrials"`);return row;}
 async financial(org:string,includeDirectSales=false){const {rows:[row]}=await this.db.execute(sql`WITH zone AS (SELECT COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo') AS name), today AS (SELECT (now() AT TIME ZONE name)::date AS day FROM zone), paid AS (SELECT charge_id,sum(amount_cents) FILTER(WHERE reversed_at IS NULL) AS amount FROM platform.payments WHERE organization_id=${org} GROUP BY charge_id), balances AS (SELECT c.due_date,c.cancelled_at,c.original_cents-c.discount_cents-COALESCE(p.amount,0) AS balance FROM platform.charges c LEFT JOIN paid p ON p.charge_id=c.id WHERE c.organization_id=${org}) SELECT
 (SELECT COALESCE(sum(amount_cents),0)::text FROM (${schoolReceipts(org,includeDirectSales)}) receipts,today WHERE reversed_at IS NULL AND payment_date>=date_trunc('month',today.day)::date AND payment_date<=today.day) AS "receivedThisMonth",
 COALESCE(sum(balance) FILTER(WHERE cancelled_at IS NULL),0)::text AS outstanding,
 COALESCE(sum(balance) FILTER(WHERE cancelled_at IS NULL AND due_date<(SELECT day FROM today)),0)::text AS overdue,
 count(*) FILTER(WHERE cancelled_at IS NULL AND balance>0 AND due_date BETWEEN (SELECT day FROM today) AND (SELECT day FROM today)+7)::int AS "dueWithinWeek" FROM balances`);return row;}
}
