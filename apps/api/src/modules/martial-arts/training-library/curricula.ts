import {
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  Post,
  Req,
  UseFilters,
  BadRequestException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { sql } from "@platform/database";
import { z } from "zod";
import type { AuthRequest } from "../../../core/auth/auth-request.js";
import { DatabaseService } from "../../../core/database/database.service.js";
import { SchoolAccess } from "../content/access.js";
import { SchoolErrors } from "../content/controller.js";
import { parse } from "../../automotive/inventory/contracts.js";
import { trainingScope } from "./scope.js";
import { TrainingLibrary } from "./service.js";
import { TrainingRoutines } from "./routines.service.js";

import { uuid, input, command } from "./curriculum-contracts.js";
export type Plan = z.infer<typeof input> & {
  id: string;
  version: number;
  revision: number;
  series: string;
  state: string;
  discipline: string;
  level: string;
  color: string;
};
export type Scope = Awaited<ReturnType<typeof trainingScope>>;
export const destinations = (p: z.infer<typeof input>) =>
  (p.classes.length ? p.classes : [null]).map((classId) => ({
    disciplineId: p.disciplineId,
    graduationId: p.levelId,
    classId,
  }));
const invalid = (message: string): never => {
  throw new BadRequestException(message);
};
const unique = (values: string[]) => new Set(values).size === values.length;

@Injectable()
export class Curricula {
  constructor(
    @Inject(DatabaseService) private database: DatabaseService,
    @Inject(TrainingLibrary) private library: TrainingLibrary,
    @Inject(TrainingRoutines) private routines: TrainingRoutines,
  ) {}
  private get db() {
    return this.database.connections.martialArts.db;
  }
  async plans(org: string, live = false) {
    const { rows } = await this.db
      .execute<Plan>(sql`SELECT p.id,p.series,p.version,p.revision,p.state,p.audience,p.document,
    p.class_ids AS classes,p.discipline_id AS "disciplineId",p.level_id AS "levelId",d.name AS discipline,l.name AS level,l.color
    FROM platform.curricula p JOIN platform.disciplines d ON d.organization_id=p.organization_id AND d.id=p.discipline_id
    JOIN platform.progression_levels l ON l.organization_id=p.organization_id AND l.id=p.level_id
    WHERE p.organization_id=${org} AND (${!live} OR p.state='published') ORDER BY p.created_at DESC`);
    return rows;
  }
  async catalog(org: string, scope: Scope) {
    const options = scope.restrict(await this.library.options(org));
    const { rows: levels } = await this.db
      .execute(sql`SELECT id FROM platform.progression_levels WHERE organization_id=${org}
    AND active AND official_position IS NOT NULL`);
    const { rows: classes } = await this.db.execute(
      sql`SELECT id,min_age AS min,max_age AS max FROM platform.classes WHERE organization_id=${org} AND active`,
    );
    const { rows: refs } = await this.db.execute<{
      id: string;
      title: string;
      kind: string;
      targets: { disciplineId: string; classId: string | null }[];
    }>(sql`
    SELECT m.id,m.title,'material' AS kind,jsonb_agg(jsonb_build_object('disciplineId',t.discipline_id,'classId',t.class_id)) AS targets
    FROM platform.training_materials m JOIN platform.training_material_targets t ON t.organization_id=m.organization_id AND t.material_id=m.id
    WHERE m.organization_id=${org} AND m.state='published' GROUP BY m.id,m.title
    UNION ALL SELECT r.id,r.title,'routine',jsonb_agg(jsonb_build_object('disciplineId',t.discipline_id,'classId',t.class_id))
    FROM platform.training_routines r JOIN platform.training_routine_targets t ON t.organization_id=r.organization_id AND t.routine_id=r.id
    WHERE r.organization_id=${org} AND r.state='published' GROUP BY r.id,r.title`);
    return {
      global: scope.global,
      disciplines: options.disciplines,
      levels: options.graduations.filter((l) => levels.some((x) => x.id === l.id)),
      classes: options.classes.map((c) => ({ ...c, ...classes.find((x) => x.id === c.id) })),
      refs: refs.filter((r) => scope.permits(r.targets)),
      plans: (await this.plans(org)).filter((p) => scope.permits(destinations(p))),
    };
  }
  async change(org: string, scope: Scope, body: unknown) {
    const { action, id, revision, data } = parse(command, body);
    const catalog = await this.catalog(org, scope);
    const old = catalog.plans.find((p) => p.id === id);
    if ((id || action !== "save") && !old) throw new NotFoundException();
    if (old && old.revision !== revision) throw new ConflictException("Reabra esta versão antes de salvar.");
    const p = (action === "save" ? data : old) ?? invalid("Informe os dados do currículo.");
    scope.check(destinations(p));
    const items = p.document.modules.flatMap((m) => m.items);
    if (!["archive", "withdraw"].includes(action)) {
      if (
        !catalog.levels.some((l) => l.id === p.levelId && l.disciplineId === p.disciplineId) ||
        !catalog.disciplines.some((d) => d.id === p.disciplineId)
      )
        invalid("Escolha uma graduação oficial ativa.");
      if (
        !unique(p.classes) ||
        p.classes.some(
          (id) =>
            !catalog.classes.some(
              (c) =>
                c.id === id &&
                c.disciplineId === p.disciplineId &&
                !(p.audience === "child" && Number(c.min) >= 18) &&
                !(p.audience === "adult" && c.max != null && Number(c.max) < 18),
            ),
        )
      )
        invalid("Turma incompatível.");
      if (
        !unique(items.map((i) => i.id)) ||
        items.some((i) =>
          i.kind === "text"
            ? i.ref !== null
            : !catalog.refs.some(
                (r) =>
                  r.id === i.ref && r.kind === i.kind && r.targets.some((t) => t.disciplineId === p.disciplineId),
              ),
        )
      )
        invalid("Confira os itens e os vínculos publicados desta modalidade.");
    }
    if (action === "publish" && (!items.length || p.document.modules.some((m) => !m.items.length)))
      invalid("Preencha cada módulo antes de publicar.");
    return this.db.transaction(async (tx) => {
      const actor = scope.actor;
      if (!old || action === "version" || action === "copy") {
        const series = old && action === "version" ? old.series : randomUUID();
        const { rows } =
          await tx.execute(sql`INSERT INTO platform.curricula(organization_id,series,version,discipline_id,level_id,audience,class_ids,document,created_by,updated_by)
      VALUES(${org},${series},(SELECT coalesce(max(version),0)+1 FROM platform.curricula WHERE organization_id=${org} AND series=${series}),
      ${p.disciplineId},${p.levelId},${p.audience},ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(p.classes)}::jsonb)::uuid),
      ${JSON.stringify(p.document)}::jsonb,${actor},${actor}) RETURNING id`);
        return rows[0];
      }
      if (
        (action === "save" && old.state !== "draft") ||
        (action === "publish" && !["draft", "withdrawn"].includes(old.state)) ||
        (action === "withdraw" && old.state !== "published") ||
        old.state === "archived"
      )
        invalid("Ação indisponível para esta versão.");
      if (action === "publish") {
        const { rows } = await tx.execute<{ id: string }>(
          sql`SELECT id FROM platform.curricula WHERE organization_id=${org} AND series=${old.series} AND state='published' FOR UPDATE`,
        );
        for (const row of rows) {
          const prior = catalog.plans.find((c) => c.id === row.id);
          if (!prior) throw new ConflictException("Outra versão está em uso.");
          const updated =
            await tx.execute(sql`UPDATE platform.curricula SET state='withdrawn',revision=revision+1,updated_by=${actor}
        WHERE organization_id=${org} AND id=${row.id} AND revision=${prior.revision} RETURNING id`);
          if (!updated.rows.length) throw new ConflictException();
        }
      }
      const state =
        action === "publish"
          ? "published"
          : action === "withdraw"
            ? "withdrawn"
            : action === "archive"
              ? "archived"
              : "draft";
      const { rows } =
        await tx.execute(sql`UPDATE platform.curricula SET updated_by=${actor},revision=revision+1,state=${state},
     discipline_id=${p.disciplineId},level_id=${p.levelId},audience=${p.audience},document=${JSON.stringify(p.document)}::jsonb,
     class_ids=ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(p.classes)}::jsonb)::uuid)
     WHERE organization_id=${org} AND id=${old.id} AND revision=${old.revision} RETURNING id`);
      if (!rows.length) throw new ConflictException("Versão alterada. Atualize a lista.");
      return rows[0];
    });
  }
  async portal(org: string, student: string, user: string) {
    const library = await this.library.listForStudent(org, user, student, true);
    if (!library.available) return { plans: [], available: false };
    const published = await this.plans(org, true);
    const needsRoutines = published.some((p) =>
      p.document.modules.some((m) => m.items.some((i) => i.kind === "routine")),
    );
    const routines = needsRoutines ? await this.routines.portalData(org, student, true, false) : { routines: [] };
    const { rows: views } = await this.db.execute(sql`SELECT curriculum_id,item_id FROM platform.curriculum_views
    WHERE organization_id=${org} AND student_id=${student}`);
    const plans = [];
    for (const p of published) {
      if (
        !library.modalities?.some((m) => m.id === p.disciplineId && m.allowed) ||
        !(await this.library.eligibleTargets(org, student, p.audience, destinations(p))).length
      )
        continue;
      const modules = p.document.modules.map((m) => ({
        ...m,
        items: m.items.map((i) => {
          const material = library.items.find(
            (a) => a.id === i.ref && a.targets.some((t) => t.disciplineId === p.disciplineId),
          );
          const routine = routines.routines.find(
            (a) =>
              a.id === i.ref &&
              Array.isArray(a.targets) &&
              a.targets.some((t) => t.disciplineId === p.disciplineId),
          );
          const video = material?.assets.find((a) => a.assetType === "video");
          const available = i.kind === "text" || Boolean(i.kind === "material" ? material : routine);
          if (!available)
            return {
              id: i.id,
              available: false,
              required: i.required,
              viewed: false,
              position: undefined,
              duration: undefined,
            };
          return {
            ...i,
            available,
            position: video?.position,
            duration: video?.durationSeconds,
            viewed: views.some((v) => v.curriculum_id === p.id && v.item_id === i.id),
          };
        }),
      }));
      plans.push({
        id: p.id,
        disciplineId: p.disciplineId,
        version: p.version,
        discipline: p.discipline,
        level: p.level,
        color: p.color,
        current: library.levels?.some((l) => l.id === p.levelId && l.current),
        ...p.document,
        modules,
      });
    }
    return { plans, available: true, modalities: library.modalities, levels: library.levels };
  }
  async view(org: string, student: string, user: string, id: string, item: string) {
    const { plans } = await this.portal(org, student, user);
    if (!plans.find((p) => p.id === id)?.modules.some((m) => m.items.some((i) => i.id === item && i.available)))
      throw new NotFoundException();
    await this.db
      .execute(sql`INSERT INTO platform.curriculum_views(organization_id,curriculum_id,student_id,item_id)
    VALUES(${org},${id},${student},${item}) ON CONFLICT DO NOTHING`);
    return { viewed: true };
  }
}

@Controller("admin/martial-arts/:org/curricula")
@UseFilters(SchoolErrors)
export class CurriculumController {
  constructor(
    @Inject(SchoolAccess) private access: SchoolAccess,
    @Inject(Curricula) private service: Curricula,
  ) {}
  @Get()
  @Header("Cache-Control", "private,no-store")
  async list(@Req() req: AuthRequest, @Param("org") raw: string) {
    const org = parse(uuid, raw);
    return this.service.catalog(org, await trainingScope(this.access, req, org));
  }
  @Post()
  async save(@Req() req: AuthRequest, @Param("org") raw: string, @Body() body: unknown) {
    const org = parse(uuid, raw);
    return this.service.change(org, await trainingScope(this.access, req, org, true), body);
  }
}
