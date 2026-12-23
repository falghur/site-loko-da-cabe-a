import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { sql } from "@platform/database";
import type { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";
import type { challengeInput, achievementInput, recognitionInput, awardCorrectionInput } from "./contracts.js";

import { officialAchievementSources } from "./sources.js";

type DefinitionInput = z.infer<typeof achievementInput>;
export type AchievementDefinition = DefinitionInput & { id: string };
const fields = sql`id,name,description,icon,discipline_id AS "disciplineId",audience,rule,threshold,hidden,state,revision`;

@Injectable()
export class Achievements {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private get db() { return this.database.connections.martialArts.db; }

  async definitions(org: string) {
    const { rows } = await this.db.execute<AchievementDefinition>(sql`
      SELECT ${fields} FROM platform.achievement_definitions
      WHERE organization_id=${org} ORDER BY name,id`);
    return rows;
  }

  async saveDefinition(org: string, id: string | null, input: DefinitionInput) {
    if (input.disciplineId) {
      const { rows } = await this.db.execute(sql`SELECT 1 FROM platform.disciplines
        WHERE organization_id=${org} AND id=${input.disciplineId}`);
      if (!rows.length) throw new BadRequestException("Modalidade inválida.");
    }
    if (!id) {
      if (input.revision !== 0) throw new BadRequestException("Revisão inicial inválida.");
      const { rows: [created] } = await this.db.execute<AchievementDefinition>(sql`
        INSERT INTO platform.achievement_definitions
          (organization_id,name,description,icon,discipline_id,audience,rule,threshold,hidden,state)
        VALUES (${org},${input.name},${input.description},${input.icon},${input.disciplineId},
          ${input.audience},${input.rule},${input.threshold},${input.hidden},${input.state})
        RETURNING ${fields}`);
      return created;
    }
    const { rows: [saved] } = await this.db.execute<AchievementDefinition>(sql`
      UPDATE platform.achievement_definitions SET name=${input.name},description=${input.description},
        icon=${input.icon},discipline_id=${input.disciplineId},audience=${input.audience},rule=${input.rule},
        threshold=${input.threshold},hidden=${input.hidden},state=${input.state},revision=revision+1
      WHERE organization_id=${org} AND id=${id} AND revision=${input.revision}
      RETURNING ${fields}`);
    if (!saved) throw new ConflictException("Conquista alterada ou indisponível. Atualize a página.");
    return saved;
  }

  async grant(org: string, actor: string, input: z.infer<typeof recognitionInput>) {
    return this.db.transaction(async tx => {
      const { rows: [definition] } = await tx.execute<AchievementDefinition>(sql`
        SELECT ${fields} FROM platform.achievement_definitions
        WHERE organization_id=${org} AND id=${input.achievementId} AND state='active' AND rule='manual' FOR SHARE`);
      if (!definition) throw new BadRequestException("Selecione um reconhecimento manual ativo.");
      const { rows: [award] } = await tx.execute(sql`
        INSERT INTO platform.student_achievement_awards (organization_id,student_id,achievement_id,
          definition_snapshot,awarded_on,message,private_justification,source,created_by)
        SELECT s.organization_id,s.id,${definition.id},${JSON.stringify(definition)}::jsonb,
          ${input.awardedOn}::date,${input.message},${input.privateJustification},'manual',${actor}
        FROM platform.students s
        WHERE s.organization_id=${org} AND s.id=${input.studentId}
          AND s.date_of_birth<=${input.awardedOn}::date
          AND ${input.awardedOn}::date<=(now() AT TIME ZONE COALESCE(
            (SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date
          AND (${definition.audience}='all' OR
            ((s.date_of_birth+interval '18 years')::date<=${input.awardedOn}::date)=${definition.audience === "adult"})
          AND EXISTS (SELECT 1 FROM platform.enrollments e WHERE e.organization_id=s.organization_id
            AND e.student_id=s.id AND (${definition.disciplineId}::uuid IS NULL OR e.discipline_id=${definition.disciplineId})
            AND e.start_date<=${input.awardedOn}::date AND (e.end_date IS NULL OR e.end_date>=${input.awardedOn}::date))
        ON CONFLICT (organization_id,student_id,achievement_id) DO NOTHING RETURNING id,revision`);
      if (!award) throw new ConflictException("Reconhecimento já concedido ou aluno e data incompatíveis.");
      await tx.execute(sql`INSERT INTO platform.achievement_award_events
        (organization_id,award_id,actor_id,action,revision,justification)
        VALUES (${org},${award.id},${actor},'grant',1,${input.privateJustification})`);
      return award;
    });
  }


  async challenge(org:string,actor:string,x:z.infer<typeof challengeInput>){
    const {rows:[record]}=await this.db.execute(x.action==="create"?sql`
      INSERT INTO platform.collective_challenges(organization_id,title,source,target,starts_on,ends_on,created_by)
      VALUES(${org},${x.title},${x.source},${x.target},${x.starts},${x.ends},${actor}) RETURNING id`:sql`
      UPDATE platform.collective_challenges SET archived_at=now(),archived_by=${actor}
      WHERE organization_id=${org} AND id=${x.id} AND archived_at IS NULL RETURNING id`);
    if(!record)throw new ConflictException("Desafio indisponível.");
    return record;
  }

  async collective(org:string,student:string|null=null){
    const {rows}=await this.db.execute(sql`
      WITH clock AS (SELECT coalesce((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo') AS zone),
      facts AS (
        SELECT 'attendance' AS source,a.student_id,s.session_date AS day FROM platform.attendance a
        JOIN platform.class_sessions s ON s.organization_id=a.organization_id AND s.id=a.session_id
        WHERE a.organization_id=${org} AND a.credit_kind IN ('regular','replacement') AND a.status IN ('present','late') AND s.status='scheduled'
        UNION ALL SELECT 'events',r.student_id,(e.starts_at AT TIME ZONE clock.zone)::date
        FROM platform.school_event_registrations r JOIN platform.school_events e ON e.organization_id=r.organization_id AND e.id=r.event_id CROSS JOIN clock
        WHERE r.organization_id=${org} AND r.attendance_status='present' AND e.state IN ('published','completed')
        UNION ALL SELECT 'assessments',a.student_id,a.assessed_on FROM platform.student_assessments a
        WHERE a.organization_id=${org} AND a.published AND NOT EXISTS(SELECT 1 FROM platform.student_assessments b WHERE b.organization_id=a.organization_id AND b.supersedes=a.id)
        UNION ALL SELECT 'awards',student_id,awarded_on FROM platform.student_achievement_awards
        WHERE organization_id=${org} AND NOT revoked AND definition_snapshot->>'rule'<>'practice_days'
      )
      SELECT c.id,c.title,c.target,c.source,c.starts_on::text AS starts,c.ends_on::text AS ends,count(DISTINCT f.student_id)::int AS total
      FROM platform.collective_challenges c CROSS JOIN clock
      CROSS JOIN LATERAL (SELECT (now() AT TIME ZONE clock.zone)::date AS today) t
      LEFT JOIN facts f ON f.source=c.source AND f.day BETWEEN c.starts_on AND least(c.ends_on,t.today)
      WHERE c.organization_id=${org} AND c.archived_at IS NULL AND (${student}::uuid IS NULL OR
        (t.today BETWEEN c.starts_on AND c.ends_on AND EXISTS(SELECT 1 FROM platform.enrollments e WHERE e.organization_id=c.organization_id
          AND e.student_id=${student} AND e.status='active' AND t.today BETWEEN e.start_date AND coalesce(e.end_date,'infinity'))))
      GROUP BY c.organization_id,c.id ORDER BY c.starts_on DESC,c.id`);
    return rows;
  }
  async forStudent(org: string, studentId: string) {
    const { rows: [student] } = await this.db.execute<{ birthday:boolean; adult: boolean; today: string }>(sql`
      SELECT to_char(s.date_of_birth,'MMDD')=to_char(clock.today,'MMDD') AS birthday,s.date_of_birth<=clock.today-interval '18 years' AS adult,clock.today::text AS today
      FROM platform.students s CROSS JOIN LATERAL (
        SELECT (now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings
          WHERE organization_id=${org}),'America/Sao_Paulo'))::date AS today
      ) clock WHERE s.organization_id=${org} AND s.id=${studentId}`);
    if (!student) throw new BadRequestException("Aluno indisponível.");
    const sources = await officialAchievementSources(this.database, org, studentId);
    const definitions = (await this.definitions(org)).filter(item => item.state === "active" &&
      (item.audience === "all" || (item.audience === "adult") === student.adult));
    const { rows: existingAutomatic } = await this.db.execute<{ definition: AchievementDefinition }>(sql`
      SELECT definition_snapshot AS definition FROM platform.student_achievement_awards
      WHERE organization_id=${org} AND student_id=${studentId} AND source='automatic'`);
    const historicIds = new Set(existingAutomatic.map(item => item.definition.id));
    const evaluationDefinitions = [
      ...definitions.filter(item => !historicIds.has(item.id)),
      ...existingAutomatic.map(item => item.definition),
    ];
    const progress = new Map<string, number>();
    for (const definition of evaluationDefinitions) {
      const matches = (discipline: string) => !definition.disciplineId || discipline === definition.disciplineId;
      let value = 0;
      if (definition.rule === "attendance") value = sources.attendance.filter(item => matches(item.disciplineId)).reduce((sum,item) => sum+item.attended,0);
      if (definition.rule === "practice_days") {
        const days = sources.enrollments.filter(item => matches(item.disciplineId)).map(item => item.practiceDays);
        value = Math.max(0,...days);
      }
      if (definition.rule === "graduation") value = sources.graduations.filter(item => matches(item.disciplineId)).reduce((sum,item) => sum+item.milestones,0);
      if (definition.rule === "multiple_modalities") value = sources.enrollments.filter(item => item.active).length;
      progress.set(definition.id,value);
      if (definition.rule === "manual") continue;
      await this.db.transaction(async tx => {
        const { rows: [current] } = await tx.execute<{ id: string; revoked: boolean; revision: number }>(sql`
          SELECT id,revoked,revision FROM platform.student_achievement_awards
          WHERE organization_id=${org} AND student_id=${studentId} AND achievement_id=${definition.id}
          FOR UPDATE`);
        const qualified = value >= definition.threshold;
        if (current) {
          if (current.revoked === !qualified) return;
          const { rows: [changed] } = await tx.execute<{ revision: number }>(sql`
            UPDATE platform.student_achievement_awards SET revoked=${!qualified},revision=revision+1
            WHERE organization_id=${org} AND id=${current.id} RETURNING revision`);
          await tx.execute(sql`
            INSERT INTO platform.achievement_award_events
              (organization_id,award_id,action,revision,justification)
            VALUES (${org},${current.id},${qualified ? "restore" : "revoke"},${changed.revision},
              'Reavaliação de registros oficiais corrigidos.')`);
          return;
        }
        if (!qualified) return;
        const { rows: [award] } = await tx.execute(sql`
          INSERT INTO platform.student_achievement_awards (organization_id,student_id,achievement_id,
            definition_snapshot,awarded_on,message,private_justification,source)
          VALUES (${org},${studentId},${definition.id},${JSON.stringify(definition)}::jsonb,
            ${student.today}::date,'','','automatic')
          ON CONFLICT (organization_id,student_id,achievement_id) DO NOTHING RETURNING id`);
        if (award) await tx.execute(sql`
          INSERT INTO platform.achievement_award_events (organization_id,award_id,action,revision,justification)
          VALUES (${org},${award.id},'grant',1,'Critério confirmado nos registros oficiais da escola.')`);
      });
    }
    const { rows: awards } = await this.db.execute<{ id:string; achievementId:string; definition:AchievementDefinition; awardedOn:string; message:string }>(sql`
      SELECT id,achievement_id AS "achievementId",definition_snapshot AS definition,
        awarded_on::text AS "awardedOn",message
      FROM platform.student_achievement_awards WHERE organization_id=${org} AND student_id=${studentId} AND NOT revoked
      ORDER BY awarded_on DESC,id`);
    const { rows: blocked } = await this.db.execute<{achievementId:string}>(sql`
      SELECT achievement_id AS "achievementId" FROM platform.student_achievement_awards
      WHERE organization_id=${org} AND student_id=${studentId}`);
    const awardedIds = new Set(blocked.map(item => item.achievementId));
    const {rows:promotions}=await this.db.execute(sql`
      SELECT p.id,p.discipline_id AS "disciplineId",d.name AS discipline,l.name AS name,l.color,p.promotion_date::text AS day
      FROM platform.progression_events p
      JOIN platform.progression_levels l ON l.organization_id=p.organization_id AND l.discipline_id=p.discipline_id AND l.id=p.new_level_id
      JOIN platform.disciplines d ON d.organization_id=p.organization_id AND d.id=p.discipline_id
      WHERE p.organization_id=${org} AND p.student_id=${studentId} AND p.event_type='promotion'
        AND p.promotion_date<=${student.today}::date
      ORDER BY p.promotion_date DESC,p.created_at DESC LIMIT 100`);
    const {rows:years}=await this.db.execute(sql`
      WITH milestones AS (
        SELECT s.session_date AS day,'classes' AS kind FROM platform.attendance a
        JOIN platform.class_sessions s ON s.organization_id=a.organization_id AND s.id=a.session_id
        WHERE a.organization_id=${org} AND a.student_id=${studentId} AND a.status IN ('present','late') AND s.status='scheduled'
        UNION ALL SELECT promotion_date,'promotions' FROM platform.progression_events
        WHERE organization_id=${org} AND student_id=${studentId} AND event_type NOT IN ('initial','correction')
        UNION ALL SELECT start_date,'starts' FROM platform.enrollments WHERE organization_id=${org} AND student_id=${studentId}
        UNION ALL SELECT (e.starts_at AT TIME ZONE coalesce(settings.timezone,'America/Sao_Paulo'))::date,'events'
        FROM platform.school_event_registrations r JOIN platform.school_events e ON e.organization_id=r.organization_id AND e.id=r.event_id
        LEFT JOIN platform.school_settings settings ON settings.organization_id=e.organization_id
        WHERE r.organization_id=${org} AND r.student_id=${studentId} AND r.attendance_status='present' AND e.state IN ('published','completed')
        UNION ALL SELECT a.assessed_on,'techniques' FROM platform.student_assessments a
        WHERE a.organization_id=${org} AND a.student_id=${studentId} AND a.published AND a.curriculum_id IS NOT NULL
        AND a.results->>a.item_id::text='Domínio confirmado'
        AND NOT EXISTS(SELECT 1 FROM platform.student_assessments b WHERE b.organization_id=a.organization_id AND b.supersedes=a.id)
        UNION ALL SELECT awarded_on,'awards' FROM platform.student_achievement_awards
        WHERE organization_id=${org} AND student_id=${studentId} AND NOT revoked
      )
      SELECT extract(year FROM day)::int AS year,kind,count(*)::int AS total FROM milestones
      WHERE day<=${student.today}::date GROUP BY 1,2 ORDER BY 1 DESC,2`);
    return {
      promotions,challenges:await this.collective(org,studentId),birthday:student.adult && student.birthday,years,canExport:student.adult===true,
      awards,
      upcoming: definitions.filter(item => !item.hidden && !awardedIds.has(item.id)).map(item => ({
        id:item.id,name:item.name,description:item.description,icon:item.icon,disciplineId:item.disciplineId,
        rule:item.rule,threshold:item.threshold,progress:Math.min(item.threshold,progress.get(item.id) ?? 0),
      })),
    };
  }

  async adminAwards(org: string, studentId: string) {
    const { rows } = await this.db.execute(sql`
      SELECT id,definition_snapshot AS definition,awarded_on::text AS "awardedOn",message,
        private_justification AS "privateJustification",source,revoked,revision
      FROM platform.student_achievement_awards WHERE organization_id=${org} AND student_id=${studentId}
      ORDER BY awarded_on DESC,id`);
    return rows;
  }

  async correct(org: string, id: string, actor: string, input: z.infer<typeof awardCorrectionInput>) {
    return this.db.transaction(async tx => {
      const { rows: [current] } = await tx.execute<{revoked:boolean}>(sql`
        SELECT revoked FROM platform.student_achievement_awards
        WHERE organization_id=${org} AND id=${id} AND revision=${input.revision} FOR UPDATE`);
      if (!current) throw new ConflictException("Reconhecimento alterado ou indisponível.");
      const { rows: [saved] } = await tx.execute(sql`
        UPDATE platform.student_achievement_awards SET awarded_on=${input.awardedOn}::date,
          message=${input.message},private_justification=${input.privateJustification},
          revoked=${input.revoked},revision=revision+1
        WHERE organization_id=${org} AND id=${id}
          AND ${input.awardedOn}::date<=(now() AT TIME ZONE COALESCE(
            (SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date
        RETURNING id,revision,revoked`);
      if (!saved) throw new BadRequestException("A data do reconhecimento deve ser até hoje.");
      const action = input.revoked !== current.revoked ? (input.revoked ? "revoke" : "restore") : "correct";
      await tx.execute(sql`INSERT INTO platform.achievement_award_events
        (organization_id,award_id,actor_id,action,revision,justification)
        VALUES (${org},${id},${actor},${action},${saved.revision},${input.privateJustification})`);
      return saved;
    });
  }
}
