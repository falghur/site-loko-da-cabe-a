import { journeys } from "../progression/journey-data.js";
import { beltTenure } from "../progression/tenure.js";
import {
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Injectable,
  Param,
  Post,
  Req,
  UseFilters,
  NotFoundException,
  ConflictException,
} from "@nestjs/common";
import { sql } from "@platform/database";
import { uuid, labels, assessment, clearance } from "../training-library/curriculum-contracts.js";
import { DatabaseService } from "../../../core/database/database.service.js";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { parse } from "../../automotive/inventory/contracts.js";
import { SchoolAccess } from "../content/access.js";
import { SchoolErrors } from "../content/controller.js";
import { Curricula, destinations, type Plan, type Scope } from "../training-library/curricula.js";
import { trainingScope } from "../training-library/scope.js";
import { validResults } from "./contracts.js";

type Student = {
  id: string;
  student: string;
  name: string;
  disciplineId: string;
  levelId: string;
  classes: string[];
  adult: boolean;
  today: string;
};
function matches(p: Plan, s: Student) {
  return (
    p.disciplineId === s.disciplineId &&
    p.levelId === s.levelId &&
    (p.audience === "all" || s.adult === (p.audience === "adult")) &&
    (!p.classes.length || p.classes.some((id) => s.classes.includes(id)))
  );
}
@Injectable()
export class CurricularAssessments {
  constructor(
    @Inject(DatabaseService) private database: DatabaseService,
    @Inject(Curricula) private curricula: Curricula,
  ) {}
  private get db() {
    return this.database.connections.martialArts.db;
  }
  private async roster(org: string, enrollment: string | null = null, student: string | null = null,includeMissing=false) {
    const { rows } = await this.db
      .execute<Student>(sql`SELECT e.id,s.id AS student,s.full_name AS name,d.id AS "disciplineId",
   level.id AS "levelId",s.date_of_birth<=(today-interval '18 years')::date AS adult,today::text,
   ARRAY(SELECT ec.class_id FROM platform.enrollment_classes ec JOIN platform.classes c ON c.organization_id=ec.organization_id
    AND c.id=ec.class_id AND c.active WHERE ec.organization_id=e.organization_id AND ec.enrollment_id=e.id
    AND ec.started_at<=now() AND (ec.ended_at IS NULL OR ec.ended_at>now())) AS classes
   FROM platform.enrollments e JOIN platform.students s ON s.organization_id=e.organization_id AND s.id=e.student_id AND s.status='active'
   JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id AND d.active
   LEFT JOIN platform.progression_current pc ON pc.organization_id=e.organization_id AND pc.student_id=s.id AND pc.discipline_id=d.id
   LEFT JOIN platform.progression_levels level ON level.organization_id=e.organization_id AND level.discipline_id=d.id AND level.id=pc.level_id AND level.active
   JOIN platform.school_settings school ON school.organization_id=e.organization_id
   CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE school.timezone)::date AS today) dates
   WHERE e.organization_id=${org} AND e.status='active' AND e.start_date<=today AND (e.end_date IS NULL OR e.end_date>=today)
   AND (${includeMissing} OR level.id IS NOT NULL) AND (${enrollment}::uuid IS NULL OR e.id=${enrollment}) AND (${student}::uuid IS NULL OR s.id=${student})
   ORDER BY s.full_name,e.id`);
    return rows;
  }
  async board(org: string, scope: Scope, live?:Plan[],includeMissing=false) {
    const plans = (live??await this.curricula.plans(org, true)).filter((p) => scope.permits(destinations(p)));
    const people = (await this.roster(org,null,null,includeMissing))
      .map((s) => ({
        ...s,
        classes: s.classes.filter((c) => scope.global || scope.assigned.some((a) => a.classId === c)),
        plans: plans.filter((p) => matches(p, s)).map((p) => p.id),
      }))
      .filter((s) => scope.global || s.classes.length);
    const { rows } = await this.db.execute<{
      plan: string;
      enrollment: string;
      item: string;
      result:string;
    }>(sql`SELECT id,curriculum_id AS plan,enrollment_id AS enrollment,
   item_id AS item,results->>item_id::text AS result,feedback,internal_notes AS internal,assessed_on::text AS date
   FROM platform.student_assessments WHERE organization_id=${org} AND curriculum_id IS NOT NULL ORDER BY created_at DESC,id`);
    return {
      people,
      history: rows.filter((r) => people.some((s) => s.id === r.enrollment && s.plans.includes(r.plan))),
    };
  }
  async teaching(org:string,scope:Scope,permissions:string[]){
    const plans=(await this.curricula.plans(org,true)).filter(p=>scope.permits(destinations(p)));
    const {people,history}=await this.board(org,scope,plans);
    const results=new Map<string,string>();
    for(const row of history){
      const key=row.enrollment+":"+row.plan+":"+row.item;
      if(!results.has(key))results.set(key,row.result);
    }
    let pending=0,developing=0;
    for(const person of people)for(const plan of plans){
      if(!person.plans.includes(plan.id))continue;
      for(const item of plan.document.modules.flatMap(m=>m.items)){
        if(!item.technical)continue;
        const status=results.get(person.id+":"+plan.id+":"+item.id);
        if(!status||status===labels[0])pending++;
        if(status===labels[1])developing++;
      }
    }
    const {rows:materials}=await this.db.execute<{title:string;targets:{classId:string|null;disciplineId:string}[]}>(sql`
      SELECT m.title,(SELECT jsonb_agg(jsonb_build_object('disciplineId',t.discipline_id,'classId',t.class_id))
      FROM platform.training_material_targets t WHERE t.organization_id=m.organization_id AND t.material_id=m.id) AS targets
      FROM platform.training_materials m WHERE m.organization_id=${org} AND m.state='published'
      ORDER BY m.published_at DESC,m.id LIMIT 80`);
    let trials:number|null=null;
    if(permissions.includes("martial_arts.inquiries.read")){
      const {rows:[row]}=await this.db.execute(sql`SELECT count(*)::int AS total FROM platform.experimental_inquiries
        WHERE organization_id=${org} AND status='scheduled' AND (scheduled_at AT TIME ZONE 'America/Sao_Paulo')::date=(now() AT TIME ZONE 'America/Sao_Paulo')::date
        AND (${scope.global} OR class_id IN (SELECT jsonb_array_elements_text(${JSON.stringify(scope.assigned.map(a=>a.classId))}::jsonb)::uuid))`);
      trials=Number(row.total);
    }
    return {pending,developing,trials,materials:materials.filter(m=>m.targets&&scope.permits(m.targets)).slice(0,3).map(m=>m.title)};
  }

  async history(org: string, scope: Scope, id: string) {
    const plan = (await this.curricula.plans(org)).find((p) => p.id === id);
    if (!plan) throw new NotFoundException();
    scope.check(destinations(plan));
    const { rows } = await this.db.execute(sql`SELECT a.id,s.full_name AS name,a.assessed_on::text AS date,
   a.template_snapshot->'criteria'->0->>'name' AS technique,a.results->>a.item_id::text AS result,a.feedback,
   a.internal_notes AS internal,a.supersedes IS NOT NULL AS correction
   FROM platform.student_assessments a JOIN platform.students s ON s.organization_id=a.organization_id AND s.id=a.student_id
   WHERE a.organization_id=${org} AND a.curriculum_id=${id} ORDER BY a.created_at DESC,a.id`);
    return rows;
  }
  async summary(org: string, student: string) {
    const people = await this.roster(org, null, student);
    const { rows } = await this.db.execute<{
      plan: string;
      item: string;
      enrollment: string;
      result: string;
    }>(sql`SELECT curriculum_id AS plan,
    item_id AS item,enrollment_id AS enrollment,results->>item_id::text AS result FROM platform.student_assessments
    WHERE organization_id=${org} AND student_id=${student} AND curriculum_id IS NOT NULL AND published ORDER BY created_at DESC,id`);
    return (await this.curricula.plans(org, true)).flatMap((p) => {
      const s = people.find((x) => matches(p, x));
      if (!s) return [];
      const items = p.document.modules
        .flatMap((m) => m.items)
        .filter((i) => i.technical)
        .map((i) => ({
          id: i.id,
          required: i.required,
          result:
            rows.find((r) => r.plan === p.id && r.enrollment === s.id && r.item === i.id)?.result ?? labels[0],
        }));
      return [{ disciplineId: p.disciplineId, id: p.id, items }];
    });
  }
  async attention(org:string,scope:Scope){
    const roster=(await this.roster(org,null,null,true)).filter(p=>scope.global||p.classes.some(id=>scope.assigned.some(a=>a.classId===id)));
    const paths=await journeys(this.db,org,roster.map(s=>s.student));
    const active=paths.filter(p=>roster.some(r=>r.student===p.student && r.disciplineId===p.discipline));
    return {met:active.filter(p=>p.objective.state==="met").length,unknown:active.filter(p=>p.objective.state==="unknown").length};
  }
  async prepare(org: string, scope: Scope) {
    const board = await this.board(org, scope,undefined,true);
    const paths=await journeys(this.db,org,board.people.map(s=>s.student));
    const { rows } = await this.db.execute<{
      id: string;
    }>(sql`SELECT e.id,pc.event_id AS event,level.name AS level,d.name AS discipline,
    timeline.tenure,event.promotion_date::text AS since,decision.revision,decision.released,
    ARRAY(SELECT x.exam_date::text FROM platform.exam_participants a JOIN platform.graduation_exams x
      ON x.organization_id=a.organization_id AND x.id=a.exam_id
      WHERE a.organization_id=e.organization_id AND a.student_id=e.student_id AND x.discipline_id=d.id
      AND x.exam_date>=event.promotion_date ORDER BY x.exam_date DESC) AS exams
    FROM platform.enrollments e JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id
    LEFT JOIN platform.progression_current pc ON pc.organization_id=e.organization_id AND pc.student_id=e.student_id AND pc.discipline_id=d.id
    LEFT JOIN platform.progression_levels level ON level.organization_id=e.organization_id AND level.id=pc.level_id AND level.discipline_id=d.id
    LEFT JOIN platform.progression_events event ON event.organization_id=e.organization_id AND event.id=pc.event_id
    LEFT JOIN LATERAL (SELECT revision,released FROM platform.exam_clearances WHERE organization_id=e.organization_id
      AND enrollment_id=e.id AND event_id=pc.event_id ORDER BY revision DESC LIMIT 1) decision ON true
    ${beltTenure}
    WHERE e.organization_id=${org} AND e.status='active'`);
    return {
      ...board,
      people: board.people.flatMap((s) => {
        const entry = rows.find((r) => r.id === s.id);
        const objective=paths.find(p=>p.student===s.student && p.discipline===s.disciplineId)?.objective;
        return entry ? [{ ...s, ...entry, objective }] : [];
      }),
    };
  }
  async clearance(org: string, scope: Scope, body: unknown) {
    const input = parse(clearance, body);
    const [s] = await this.roster(org, input.enrollment);
    if (
      !s ||
      (!scope.global &&
        !scope.assigned.some((a) => a.disciplineId === s.disciplineId && s.classes.includes(a.classId)))
    )
      throw new NotFoundException();
    const { rows } = await this.db
      .execute(sql`INSERT INTO platform.exam_clearances(organization_id,enrollment_id,event_id,revision,released,actor_id)
    SELECT e.organization_id,e.id,pc.event_id,${input.revision + 1},${input.released},${scope.actor}
    FROM platform.enrollments e JOIN platform.progression_current pc ON pc.organization_id=e.organization_id
      AND pc.student_id=e.student_id AND pc.discipline_id=e.discipline_id
    WHERE e.organization_id=${org} AND e.id=${s.id} AND e.status='active' AND pc.event_id=${input.event}
    AND (SELECT coalesce(max(revision),0) FROM platform.exam_clearances WHERE organization_id=e.organization_id
      AND enrollment_id=e.id AND event_id=pc.event_id)=${input.revision}
    ON CONFLICT DO NOTHING RETURNING revision`);
    if (!rows.length) throw new ConflictException("Situação alterada. Recarregue a preparação.");
    return rows[0];
  }
  async study(org: string, scope: Scope, id: string) {
    const [s] = await this.roster(org, id);
    if (
      !s ||
      (!scope.global &&
        !scope.assigned.some((a) => a.disciplineId === s.disciplineId && s.classes.includes(a.classId)))
    )
      throw new NotFoundException();
    const permitted = (await this.curricula.plans(org, true)).filter(
      (p) => matches(p, s) && scope.permits(destinations(p)),
    );
    const data = await this.curricula.portal(org, s.student, "");
    const items = data.plans
      .filter((p) => permitted.some((c) => c.id === p.id))
      .flatMap((p) => p.modules.flatMap((m) => m.items))
      .filter((i) => i.required && i.available);
    return { total: items.length, done: items.filter((i) => i.viewed).length };
  }
  async record(org: string, scope: Scope, body: unknown) {
    const input = parse(assessment, body);
    const plan = (await this.curricula.plans(org, true)).find((p) => p.id === input.plan);
    if (!plan) throw new NotFoundException();
    scope.check(destinations(plan));
    const item = plan.document.modules.flatMap((m) => m.items).find((i) => i.id === input.item && i.technical);
    const [s] = await this.roster(org, input.enrollment);
    if (!s || !item || !matches(plan, s)) throw new NotFoundException("Aluno ou técnica indisponível.");
    const audience = s.adult ? "adult" : "child";
    const criteria = [
      { id: item.id, name: item.title, scale: { type: "qualitative" as const, options: [...labels] } },
    ];
    const results = { [item.id]: input.result };
    if (!validResults(criteria, results)) throw new ConflictException();
    return this.db.transaction(async (tx) => {
      const locked = await tx.execute(sql`SELECT e.id FROM platform.enrollments e
    JOIN platform.progression_current pc ON pc.organization_id=e.organization_id AND pc.student_id=e.student_id AND pc.discipline_id=e.discipline_id
    JOIN platform.curricula p ON p.organization_id=e.organization_id AND p.discipline_id=e.discipline_id AND p.level_id=pc.level_id
    WHERE e.organization_id=${org} AND e.id=${s.id} AND e.status='active' AND p.id=${plan.id} AND p.state='published'
    FOR UPDATE OF e,pc,p`);
      if (!locked.rows.length) throw new ConflictException();
      const {
        rows: [prior],
      } = await tx.execute(sql`SELECT id FROM platform.student_assessments WHERE organization_id=${org}
    AND enrollment_id=${s.id} AND curriculum_id=${plan.id} AND item_id=${item.id} ORDER BY created_at DESC,id LIMIT 1`);
      if ((prior?.id ?? null) !== input.prior)
        throw new ConflictException("Avaliação atualizada por outra pessoa. Recarregue.");
      const name = plan.document.title;
      const {
        rows: [template],
      } = await tx.execute(sql`INSERT INTO platform.academic_assessment_templates
    (organization_id,discipline_id,level_id,audience,name,description,criteria,active,curriculum_id,item_id)
    VALUES(${org},${plan.disciplineId},${plan.levelId},${audience},${name},'',${JSON.stringify(criteria)}::jsonb,false,${plan.id},${item.id})
    ON CONFLICT(organization_id,curriculum_id,item_id,audience) DO UPDATE SET active=false RETURNING id`);
      const snapshot = {
        id: template!.id,
        name: name + " · v" + plan.version,
        criteria,
        audience,
        disciplineId: plan.disciplineId,
        levelId: plan.levelId,
        disciplineName: plan.discipline,
        levelName: plan.level,
        revision: 1,
        description: "",
        active: false,
        classId: null,
      };
      const { rows } = await tx.execute(sql`INSERT INTO platform.student_assessments
     (organization_id,student_id,discipline_id,level_id,template_id,assessed_on,template_snapshot,results,feedback,internal_notes,
      created_by,published,curriculum_id,item_id,enrollment_id,supersedes)
     VALUES(${org},${s.student},${s.disciplineId},${s.levelId},${template!.id},${s.today},${JSON.stringify(snapshot)}::jsonb,
      ${JSON.stringify(results)}::jsonb,${input.feedback},${input.internal},${scope.actor},true,${plan.id},${item.id},${s.id},${input.prior}) RETURNING id`);
      return rows[0];
    });
  }
}

@Controller("admin/martial-arts/:org/curricula/assessment")
@UseFilters(SchoolErrors)
export class CurriculumAssessmentController {
  constructor(
    @Inject(SchoolAccess) private access: SchoolAccess,
    @Inject(CurricularAssessments) private service: CurricularAssessments,
  ) {}
  private async authorize(req: AuthRequest, org: string, write = false) {
    await this.access.authorize(req, org, "martial_arts.graduation.manage", write);
    return trainingScope(this.access, req, org, write);
  }
  @Get()
  @Header("Cache-Control", "private,no-store")
  async board(@Req() req: AuthRequest, @Param("org") raw: string) {
    const org = parse(uuid, raw);
    return this.service.board(org, await this.authorize(req, org));
  }
  @Get("teaching") @Header("Cache-Control","private,no-store")
  async teaching(@Req() req:AuthRequest,@Param("org") raw:string){
    const org=parse(uuid,raw);
    return this.service.teaching(org,await this.authorize(req,org),await this.access.notificationPermissions(req,org));
  }
  @Get("history/:id")
  @Header("Cache-Control", "private,no-store")
  async history(@Req() req: AuthRequest, @Param("org") raw: string, @Param("id") id: string) {
    const org = parse(uuid, raw);
    return this.service.history(org, await this.authorize(req, org), parse(uuid, id));
  }
  @Get("attention") @Header("Cache-Control","private,no-store")
  async attention(@Req() req:AuthRequest,@Param("org") raw:string){
    const org=parse(uuid,raw);
    await this.access.authorize(req,org,"martial_arts.exams.read");
    return this.service.attention(org,await this.authorize(req,org));
  }
  @Get("preparation")
  @Header("Cache-Control", "private,no-store")
  async prepare(@Req() req: AuthRequest, @Param("org") raw: string) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, "martial_arts.exams.read");
    return this.service.prepare(org, await this.authorize(req, org));
  }
  @Get("study/:id")
  @Header("Cache-Control", "private,no-store")
  async study(@Req() req: AuthRequest, @Param("org") raw: string, @Param("id") id: string) {
    const org = parse(uuid, raw);
    return this.service.study(org, await this.authorize(req, org), parse(uuid, id));
  }
  @Post("clearance")
  async clearance(@Req() req: AuthRequest, @Param("org") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    await this.access.authorize(req, org, "martial_arts.exams.manage", true);
    return this.service.clearance(org, await this.authorize(req, org, true), body);
  }
  @Post()
  async assess(@Req() req: AuthRequest, @Param("org") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    return this.service.record(org, await this.authorize(req, org, true), body);
  }
}
