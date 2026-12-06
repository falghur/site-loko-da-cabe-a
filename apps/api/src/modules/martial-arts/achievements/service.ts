import { BadRequestException, ConflictException, Inject, Injectable } from "@nestjs/common";
import { sql } from "@platform/database";
import type { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";
import type { achievementInput, recognitionInput, awardCorrectionInput } from "./contracts.js";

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

  async forStudent(org: string, studentId: string) {
    const { rows: [student] } = await this.db.execute<{ adult: boolean; today: string }>(sql`
      SELECT s.date_of_birth<=clock.today-interval '18 years' AS adult,clock.today::text AS today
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
    return {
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
