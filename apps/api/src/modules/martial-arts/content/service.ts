import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from '@platform/database';
import type { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';
import type { disciplineInput, settingsInput, instructorInput } from './contracts.js';

type Settings = z.infer<typeof settingsInput>;
type Discipline = z.infer<typeof disciplineInput>;
type Instructor = z.infer<typeof instructorInput>;
@Injectable()
export class SchoolContent {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private get db() { return this.database.connections.martialArts.db; }
  async settings(org: string) {
    const {rows:[row]} = await this.db.execute(sql`SELECT name,introduction,history,philosophy,values_text AS "valuesText",homepage_text AS "homepageText",telephone,whatsapp,whatsapp_message AS "whatsappMessage",email,address,social_url AS "socialUrl",social_links AS "socialLinks",business_hours AS "businessHours",timezone,experimental_enabled AS "experimentalEnabled",published,homepage_hero_media_id AS "homepageHeroMediaId",about_school_media_id AS "aboutSchoolMediaId",trial_class_media_id AS "trialClassMediaId",revision FROM platform.school_settings WHERE organization_id=${org}`);
    return row ?? null;
  }
  async saveSettings(org: string, actor: string, input: Settings) {
    return this.db.transaction(async tx=>{
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org}, 1010))`);
      const {rows:[current]}=await tx.execute(sql`SELECT revision,homepage_hero_media_id AS "homepageHeroMediaId",about_school_media_id AS "aboutSchoolMediaId",trial_class_media_id AS "trialClassMediaId" FROM platform.school_settings WHERE organization_id=${org} FOR UPDATE`);
      if(Number(current?.revision ?? 0)!==input.revision) throw new ConflictException('Os dados foram alterados. Atualize e tente novamente.');
      const mediaIds=[
        [input.homepageHeroMediaId,current?.homepageHeroMediaId],
        [input.aboutSchoolMediaId,current?.aboutSchoolMediaId],
        [input.trialClassMediaId,current?.trialClassMediaId],
      ].filter(([id,previous])=>typeof id==='string'&&id!==previous).map(([id])=>id as string);
      const uniqueMediaIds=[...new Set(mediaIds)];
      if(uniqueMediaIds.length){
        const {rows:valid}=await tx.execute(sql`SELECT id FROM platform.school_media WHERE organization_id=${org} AND id IN (${sql.join(uniqueMediaIds.map(id=>sql`${id}`),sql`, `)}) AND published AND removed_at IS NULL FOR SHARE`);
        if(valid.length!==uniqueMediaIds.length)throw new ConflictException('Selecione imagens publicadas da galeria desta organização.');
      }
      const socialLinks = input.socialLinks?.length ? input.socialLinks : input.socialUrl ? [{name:'Rede social',url:input.socialUrl}] : [];
      const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.school_settings (organization_id,name,introduction,history,philosophy,values_text,homepage_text,telephone,whatsapp,whatsapp_message,email,address,social_url,social_links,business_hours,timezone,experimental_enabled,published,homepage_hero_media_id,about_school_media_id,trial_class_media_id,revision,updated_by)
        VALUES (${org},${input.name},${input.introduction},${input.history},${input.philosophy},${input.valuesText},${input.homepageText},${input.telephone},${input.whatsapp},${input.whatsappMessage??null},${input.email},${input.address},${socialLinks[0]?.url??null},${JSON.stringify(socialLinks)}::jsonb,${input.businessHours},${input.timezone},${input.experimentalEnabled},${input.published},${input.homepageHeroMediaId},${input.aboutSchoolMediaId},${input.trialClassMediaId},${input.revision+1},${actor})
        ON CONFLICT (organization_id) DO UPDATE SET name=excluded.name,introduction=excluded.introduction,history=excluded.history,philosophy=excluded.philosophy,values_text=excluded.values_text,homepage_text=excluded.homepage_text,telephone=excluded.telephone,whatsapp=excluded.whatsapp,whatsapp_message=CASE WHEN ${input.whatsappMessage!==undefined} THEN excluded.whatsapp_message ELSE platform.school_settings.whatsapp_message END,email=excluded.email,address=excluded.address,social_url=excluded.social_url,social_links=excluded.social_links,business_hours=excluded.business_hours,timezone=excluded.timezone,experimental_enabled=excluded.experimental_enabled,published=excluded.published,homepage_hero_media_id=excluded.homepage_hero_media_id,about_school_media_id=excluded.about_school_media_id,trial_class_media_id=excluded.trial_class_media_id,revision=excluded.revision,updated_at=now(),updated_by=excluded.updated_by RETURNING revision`);
      await tx.execute(sql`INSERT INTO platform.school_content_events (organization_id,actor_id,resource_type,event_type,revision) VALUES (${org},${actor},'settings','updated',${input.revision+1})`);
      return row;
    });
  }
  async disciplines(org:string, publishedOnly:boolean) {
    const {rows}=await this.db.execute(sql`SELECT d.id,d.slug,d.name,d.summary,d.description,d.history,d.benefits,d.audience,d.display_order AS "displayOrder",d.active,d.published,d.revision,EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id) AS fixed,EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id AND f.discipline_id=d.id) AS official,CASE WHEN m.published AND m.removed_at IS NULL THEN m.id ELSE NULL END AS "photoMediaId",CASE WHEN m.published AND m.removed_at IS NULL THEN m.alt ELSE NULL END AS "photoAlt",v.width AS "photoWidth",v.height AS "photoHeight" FROM platform.disciplines d LEFT JOIN platform.school_media m ON m.organization_id=d.organization_id AND m.id=d.photo_media_id LEFT JOIN platform.school_media_variants v ON v.organization_id=m.organization_id AND v.media_id=m.id AND v.variant='medium' WHERE d.organization_id=${org} AND (${!publishedOnly} OR (d.active AND d.published AND (NOT EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id) OR EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id AND f.discipline_id=d.id)))) ORDER BY d.display_order,d.id LIMIT 100`);
    return rows;
  }
  async createDiscipline(org:string,actor:string,input:Discipline) {
    if(input.revision!==0) throw new ConflictException('Revisão inválida.');
    const {rows:fixed}=await this.db.execute(sql`SELECT 1 FROM platform.fixed_modalities WHERE organization_id=${org} LIMIT 1`);
    if(fixed.length)throw new ConflictException('Esta organização aceita somente as modalidades oficiais Krav Maga Bukan e Shen Zhen Tao.');
    if(input.photoMediaId){const {rows}=await this.db.execute(sql`SELECT 1 FROM platform.school_media WHERE organization_id=${org} AND id=${input.photoMediaId} AND published AND removed_at IS NULL`);if(!rows.length)throw new ConflictException('A fotografia precisa estar publicada na galeria.');}
    return this.db.transaction(async tx=>{
      const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.disciplines (organization_id,slug,name,summary,description,history,benefits,audience,display_order,photo_media_id,active,published) VALUES (${org},${input.slug},${input.name},${input.summary},${input.description},${input.history},${input.benefits},${input.audience},${input.displayOrder},${input.photoMediaId??null},${input.active},${input.published}) RETURNING id,revision`);
      if(!row) throw new NotFoundException();
      await tx.execute(sql`INSERT INTO platform.school_content_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'discipline',${row.id},'created',1)`);
      return row;
    });
  }
  async updateDiscipline(org:string,id:string,actor:string,input:Discipline) {
    const {rows:[current]}=await this.db.execute(sql`SELECT d.slug,d.name,d.active, f.slug AS "officialSlug",f.name AS "officialName" FROM platform.disciplines d LEFT JOIN platform.fixed_modalities f ON f.organization_id=d.organization_id AND f.discipline_id=d.id WHERE d.organization_id=${org} AND d.id=${id}`);
    if(!current)throw new ConflictException('Modalidade ausente ou alterada. Atualize e tente novamente.');
    if(current.officialSlug && (input.slug!==current.officialSlug || input.name!==current.officialName || !input.active))throw new ConflictException('O nome e o endereço público das modalidades oficiais são fixos e elas não podem ser desativadas.');
    const {rows:fixed}=await this.db.execute(sql`SELECT 1 FROM platform.fixed_modalities WHERE organization_id=${org} LIMIT 1`);
    if(fixed.length && !current.officialSlug)throw new ConflictException('Modalidade histórica: seus vínculos foram preservados e ela não pode ser publicada ou reativada.');
    if(input.photoMediaId){const {rows}=await this.db.execute(sql`SELECT 1 FROM platform.school_media WHERE organization_id=${org} AND id=${input.photoMediaId} AND published AND removed_at IS NULL`);if(!rows.length)throw new ConflictException('A fotografia precisa estar publicada na galeria.');}
    return this.db.transaction(async tx=>{
      const {rows:[row]}=await tx.execute(sql`UPDATE platform.disciplines SET slug=${input.slug},name=${input.name},summary=${input.summary},description=${input.description},history=${input.history},benefits=${input.benefits},audience=${input.audience},display_order=${input.displayOrder},photo_media_id=${input.photoMediaId??null},active=${input.active},published=${input.published},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND revision=${input.revision} RETURNING id,revision`);
      if(!row) throw new ConflictException('Modalidade ausente ou alterada. Atualize e tente novamente.');
      await tx.execute(sql`INSERT INTO platform.school_content_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'discipline',${id},'updated',${input.revision+1})`);
      return row;
    });
  }
  async instructors(org:string,publicOnly:boolean) {
    if(publicOnly) {
      const {rows}=await this.db.execute(sql`SELECT i.id,i.name,i.biography,i.qualifications,i.graduation,i.teaching_title AS "teachingTitle",
        COALESCE((SELECT jsonb_object_agg(link.discipline_id,link.graduation)
          FROM platform.instructor_disciplines link JOIN platform.disciplines d
          ON d.organization_id=link.organization_id AND d.id=link.discipline_id
          WHERE link.organization_id=i.organization_id AND link.instructor_id=i.id AND d.active AND d.published),'{}') AS ranks,
        ARRAY(SELECT c.id FROM platform.class_instructors ci JOIN platform.classes c ON c.organization_id=ci.organization_id AND c.id=ci.class_id
          JOIN platform.disciplines d ON d.organization_id=c.organization_id AND d.id=c.discipline_id
          WHERE ci.organization_id=i.organization_id AND ci.instructor_id=i.id AND c.active AND c.public_schedule AND d.active AND d.published) AS "classIds",
        CASE WHEN m.published AND m.removed_at IS NULL THEN m.id ELSE NULL END AS "photoMediaId",CASE WHEN m.published AND m.removed_at IS NULL THEN m.alt ELSE NULL END AS "photoAlt",v.width AS "photoWidth",v.height AS "photoHeight" FROM platform.instructors i LEFT JOIN platform.school_media m ON m.organization_id=i.organization_id AND m.id=i.photo_media_id LEFT JOIN platform.school_media_variants v ON v.organization_id=m.organization_id AND v.media_id=m.id AND v.variant='medium' WHERE i.organization_id=${org} AND i.active AND i.published ORDER BY i.name,i.id LIMIT 100`);
      return rows;
    }
    const {rows}=await this.db.execute(sql`SELECT i.id,i.name,i.biography,i.qualifications,i.graduation,i.teaching_title AS "teachingTitle",COALESCE(jsonb_object_agg(d.discipline_id,d.graduation) FILTER (WHERE d.discipline_id IS NOT NULL),'{}') AS ranks,i.phone,i.email,i.platform_user_id AS "platformUserId",i.active,i.published,i.revision,i.photo_media_id AS "photoMediaId",COALESCE(array_agg(d.discipline_id) FILTER (WHERE d.discipline_id IS NOT NULL),'{}') AS "disciplineIds" FROM platform.instructors i LEFT JOIN platform.instructor_disciplines d ON d.organization_id=i.organization_id AND d.instructor_id=i.id WHERE i.organization_id=${org} GROUP BY i.organization_id,i.id ORDER BY i.name,i.id LIMIT 100`);
    return rows;
  }
  async instructorUsers(org:string){const {rows}=await this.database.connections.core.db.execute(sql`SELECT u.id,u.name FROM platform.users u JOIN platform.memberships m ON m.user_id=u.id AND m.organization_id=${org} AND m.is_active WHERE u.is_active ORDER BY u.name,u.id LIMIT 200`);return rows;}
  async publicSchedule(org:string) {
    const {rows}=await this.db.execute(sql`SELECT c.id AS "classId",c.discipline_id AS "disciplineId",c.name AS class,d.name AS discipline,s.weekday,to_char(s.starts_at,'HH24:MI') AS "startsAt",to_char(s.ends_at,'HH24:MI') AS "endsAt",c.location FROM platform.classes c JOIN platform.disciplines d ON d.organization_id=c.organization_id AND d.id=c.discipline_id JOIN platform.class_weekly_sessions s ON s.organization_id=c.organization_id AND s.class_id=c.id WHERE c.organization_id=${org} AND c.active AND c.public_schedule AND d.active AND d.published ORDER BY s.weekday,s.starts_at,c.id LIMIT 200`);return rows;
  }
  async publicScheduleExceptions(org:string) {
    const {rows}=await this.db.execute(sql`SELECT c.id AS "classId",c.name AS class,d.name AS discipline,cs.occurrence_date AS "occurrenceDate",cs.session_date AS date,
      to_char(cs.occurrence_starts_at,'HH24:MI') AS "occurrenceStartsAt",to_char(cs.occurrence_ends_at,'HH24:MI') AS "occurrenceEndsAt",
      to_char(cs.starts_at,'HH24:MI') AS "startsAt",to_char(cs.ends_at,'HH24:MI') AS "endsAt",cs.status,
      CASE WHEN cs.status='cancelled' THEN 'cancelled' WHEN cs.session_date<>cs.occurrence_date OR cs.starts_at<>cs.occurrence_starts_at OR cs.ends_at<>cs.occurrence_ends_at THEN 'rescheduled' ELSE 'substitute' END AS kind,
      CASE WHEN i.active AND i.published THEN i.name ELSE NULL END AS "substituteInstructor"
      FROM platform.class_sessions cs JOIN platform.classes c ON c.organization_id=cs.organization_id AND c.id=cs.class_id
      JOIN platform.disciplines d ON d.organization_id=c.organization_id AND d.id=c.discipline_id
      LEFT JOIN platform.instructors i ON i.organization_id=cs.organization_id AND i.id=cs.substitute_instructor_id
      WHERE cs.organization_id=${org} AND cs.occurrence_date BETWEEN current_date AND current_date+90
        AND cs.occurrence_date IS NOT NULL AND c.active AND c.public_schedule AND d.active AND d.published
        AND (cs.status='cancelled' OR cs.session_date<>cs.occurrence_date OR cs.starts_at<>cs.occurrence_starts_at OR cs.ends_at<>cs.occurrence_ends_at OR cs.substitute_instructor_id IS NOT NULL)
      ORDER BY cs.occurrence_date,cs.starts_at,c.id LIMIT 200`);return rows;
  }
  async saveInstructor(org:string,id:string|null,actor:string,input:Instructor) {
    if(input.photoMediaId){const {rows}=await this.db.execute(sql`SELECT 1 FROM platform.school_media WHERE organization_id=${org} AND id=${input.photoMediaId} AND published AND removed_at IS NULL`);if(!rows.length)throw new ConflictException('A fotografia precisa estar publicada na galeria.');}
    return this.db.transaction(async tx=>{
      if(input.platformUserId) {
        // A platform association is accepted only for an active membership in this organization.
        const {rows}=await this.database.connections.core.db.execute(sql`SELECT 1 FROM platform.users u JOIN platform.memberships m ON m.user_id=u.id WHERE m.organization_id=${org} AND m.user_id=${input.platformUserId} AND m.is_active AND u.is_active`);
        if(!rows.length) throw new ConflictException('O usuário não possui vínculo ativo com a organização.');
      }
      if(input.disciplineIds.length) {
        const {rows}=await tx.execute(sql`SELECT id FROM platform.disciplines WHERE organization_id=${org} AND id IN (${sql.join(input.disciplineIds.map(id=>sql`${id}`),sql`, `)}) FOR SHARE`);
        if(rows.length!==input.disciplineIds.length) throw new ConflictException('Uma ou mais modalidades não estão disponíveis.');
      }
      const {rows:fixedModalities}=await tx.execute(sql`SELECT discipline_id AS id FROM platform.fixed_modalities WHERE organization_id=${org}`);
      const officialIds=new Set(fixedModalities.map(row=>String(row.id)));
      const {rows:existingLinks}=id?await tx.execute(sql`SELECT discipline_id AS id,graduation FROM platform.instructor_disciplines WHERE organization_id=${org} AND instructor_id=${id}`):{rows:[]};
      const existingIds=new Set(existingLinks.map(row=>String(row.id)));
      if(fixedModalities.length&&input.disciplineIds.some(value=>!officialIds.has(value)&&!existingIds.has(value)))throw new ConflictException('Novos vínculos de professores devem usar uma modalidade oficial.');
      let savedId:string;
      if(id) {
        const {rows:[row]}=await tx.execute(sql`UPDATE platform.instructors SET teaching_title=COALESCE(${input.teachingTitle??null},teaching_title),name=${input.name},biography=${input.biography},qualifications=${input.qualifications},graduation=${input.graduation},phone=${input.phone},email=${input.email},platform_user_id=${input.platformUserId},photo_media_id=${input.photoMediaId??null},active=${input.active},published=${input.published},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND revision=${input.revision} RETURNING id`);
        if(!row) throw new ConflictException('Professor ausente ou alterado. Atualize e tente novamente.');
        savedId=String(row.id);
        if(fixedModalities.length)await tx.execute(sql`DELETE FROM platform.instructor_disciplines WHERE organization_id=${org} AND instructor_id=${savedId} AND discipline_id IN (${sql.join([...officialIds].map(value=>sql`${value}`),sql`, `)})`);
        else await tx.execute(sql`DELETE FROM platform.instructor_disciplines WHERE organization_id=${org} AND instructor_id=${savedId}`);
      } else {
        if(input.revision!==0) throw new ConflictException('Revisão inválida.');
        const {rows:[row]}=await tx.execute(sql`INSERT INTO platform.instructors (organization_id,teaching_title,name,biography,qualifications,graduation,phone,email,platform_user_id,photo_media_id,active,published) VALUES (${org},${input.teachingTitle??''},${input.name},${input.biography},${input.qualifications},${input.graduation},${input.phone},${input.email},${input.platformUserId},${input.photoMediaId??null},${input.active},${input.published}) RETURNING id`);
        savedId=String(row.id);
      }
      for(const disciplineId of input.disciplineIds.filter(value=>!fixedModalities.length||officialIds.has(value))) await tx.execute(sql`INSERT INTO platform.instructor_disciplines (organization_id,instructor_id,discipline_id,graduation)
        VALUES (${org},${savedId},${disciplineId},${input.ranks?.[disciplineId]??existingLinks.find(link=>link.id===disciplineId)?.graduation??''})`);
      await tx.execute(sql`INSERT INTO platform.school_content_events (organization_id,actor_id,resource_type,resource_id,event_type,revision) VALUES (${org},${actor},'instructor',${savedId},${id?'updated':'created'},${input.revision+1})`);
      return {id:savedId,revision:input.revision+1};
    });
  }

}
