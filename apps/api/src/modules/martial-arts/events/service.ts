import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { sql } from "@platform/database";
import type { z } from "zod";
import { DatabaseService } from "../../../core/database/database.service.js";
import type { eventInput, registrationInput, decisionInput, attendanceInput, attendanceBatchInput } from "./contracts.js";
import { SchoolCertificates } from "../certificates/service.js";

const publicVideo = sql`visibility='public' AND gallery_visible AND published AND publication_authorized AND state='ready'`;
const publicPhoto = sql`published AND removed_at IS NULL`;
type Event = z.infer<typeof eventInput>;
const cols = sql`id,name,description,event_type AS "eventType",to_jsonb(starts_at) AS "startsAt",to_jsonb(ends_at) AS "endsAt",location,capacity,to_jsonb(registration_opens_at) AS "registrationOpensAt",to_jsonb(registration_closes_at) AS "registrationClosesAt",paid,price_cents AS "priceCents",discipline_id AS "disciplineId",graduation_level_id AS "graduationLevelId",audience,class_id AS "classId",state,revision,
  website_visible AS "websiteVisible",participation_notes AS "participationNotes",
  photo_ids AS "photoIds",video_ids AS "videoIds"`;
@Injectable()
export class SchoolEvents {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService, @Inject(SchoolCertificates) private readonly certificates: SchoolCertificates) {}
  private get db(){return this.database.connections.martialArts.db;}
  async website(org: string) {
    const {rows} = await this.db.execute(sql`
      SELECT e.id,e.name,e.description,e.event_type AS "eventType",to_jsonb(e.starts_at) AS "startsAt",
        to_jsonb(e.ends_at) AS "endsAt",e.location,e.audience,e.paid,e.price_cents AS "priceCents",
        e.participation_notes AS "participationNotes", d.slug AS discipline,
        coalesce(s.timezone,'America/Sao_Paulo') AS timezone,
        CASE WHEN e.state='completed' OR e.ends_at<=now() THEN 'past'
             WHEN e.starts_at<=now() THEN 'ongoing' ELSE 'upcoming' END AS status,
        (e.state='published' AND e.ends_at>now() AND now() BETWEEN e.registration_opens_at AND e.registration_closes_at
          AND (e.capacity IS NULL OR e.capacity > (SELECT count(*) FROM platform.school_event_registrations r
            WHERE r.organization_id=e.organization_id AND r.event_id=e.id AND r.status='confirmed'))) AS "canRegister",
        ARRAY(SELECT m.id FROM platform.school_media m WHERE m.organization_id=e.organization_id
          AND m.id=ANY(e.photo_ids) AND ${publicPhoto} ORDER BY array_position(e.photo_ids,m.id)) AS "photoIds",
        ARRAY(SELECT v.id FROM platform.video_media v WHERE v.organization_id=e.organization_id
          AND v.id=ANY(e.video_ids) AND ${publicVideo} ORDER BY array_position(e.video_ids,v.id)) AS "videoIds"
      FROM platform.school_events e
      JOIN platform.school_settings s ON s.organization_id=e.organization_id AND s.published
      LEFT JOIN platform.classes c ON c.organization_id=e.organization_id AND c.id=e.class_id
      LEFT JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=coalesce(e.discipline_id,c.discipline_id)
      WHERE e.organization_id=${org} AND e.website_visible AND e.state IN ('published','completed')
        AND ((e.discipline_id IS NULL AND e.class_id IS NULL) OR
          (d.active AND d.published AND d.slug IN ('shen-zhen-tao','krav-maga-bukan')))
      ORDER BY e.starts_at,e.id`);
    return rows;
  }
  async options(org:string){
    const [{rows:disciplines},{rows:levels},{rows:classes},{rows:students}]=await Promise.all([
      this.db.execute(sql`SELECT id,name FROM platform.disciplines WHERE organization_id=${org} ORDER BY name LIMIT 300`),
      this.db.execute(sql`SELECT id,discipline_id AS "disciplineId",name FROM platform.progression_levels WHERE organization_id=${org} ORDER BY discipline_id,display_order,id LIMIT 1000`),
      this.db.execute(sql`SELECT id,discipline_id AS "disciplineId",name FROM platform.classes WHERE organization_id=${org} ORDER BY name LIMIT 500`),
      this.db.execute(sql`SELECT id,full_name AS name FROM platform.students WHERE organization_id=${org} AND status='active' ORDER BY full_name LIMIT 1000`),
    ]);
    const [{rows: photos},{rows: videos}] = await Promise.all([
      this.db.execute(sql`SELECT id,alt AS name FROM platform.school_media WHERE organization_id=${org}
        AND ${publicPhoto} ORDER BY display_order,id LIMIT 100`),
      this.db.execute(sql`SELECT id,title AS name FROM platform.video_media WHERE organization_id=${org}
        AND ${publicVideo} ORDER BY display_order,id`),
    ]);
    return {disciplines,levels,classes,students,photos,videos};
  }
  async list(org:string){
    const {rows}=await this.db.execute(sql`SELECT ${cols},(SELECT count(*)::int FROM platform.school_event_registrations r WHERE r.organization_id=e.organization_id AND r.event_id=e.id AND r.status='confirmed') AS "confirmedCount" FROM platform.school_events e WHERE organization_id=${org} ORDER BY starts_at DESC,id LIMIT 500`); return rows;
  }
  async save(org:string,actor:string,id:string|null,v:Event){
    return this.db.transaction(async tx=>{
      const photos = sql`string_to_array(${v.photoIds.join(",")}, ',')::uuid[]`;
      const videos = sql`string_to_array(${v.videoIds.join(",")}, ',')::uuid[]`;
      if (v.photoIds.length || v.videoIds.length) {
        const {rows: [valid]} = await tx.execute(sql`SELECT
          (SELECT count(*) FROM platform.school_media WHERE organization_id=${org} AND id=ANY(${photos}) AND ${publicPhoto})=${v.photoIds.length}
          AND (SELECT count(*) FROM platform.video_media WHERE organization_id=${org} AND id=ANY(${videos}) AND ${publicVideo})=${v.videoIds.length} AS ok`);
        if (!valid.ok) throw new BadRequestException("Selecione somente mídias públicas disponíveis, sem repetições.");
      }
      if(v.disciplineId){const {rows:[d]}=await tx.execute(sql`SELECT 1 FROM platform.disciplines WHERE organization_id=${org} AND id=${v.disciplineId} FOR SHARE`);if(!d)throw new BadRequestException("Modalidade inválida.");}
      if(v.graduationLevelId){const {rows:[g]}=await tx.execute(sql`SELECT 1 FROM platform.progression_levels WHERE organization_id=${org} AND discipline_id=${v.disciplineId} AND id=${v.graduationLevelId} FOR SHARE`);if(!g)throw new BadRequestException("Graduação inválida para a modalidade.");}
      if(v.classId){const {rows:[c]}=await tx.execute(sql`SELECT discipline_id AS "disciplineId" FROM platform.classes WHERE organization_id=${org} AND id=${v.classId} FOR SHARE`);if(!c||(v.disciplineId&&String(c.disciplineId)!==v.disciplineId))throw new BadRequestException("Turma incompatível com a modalidade.");}
      if(!id){if(v.revision!==0)throw new BadRequestException("Revisão inicial inválida.");const {rows:[r]}=await tx.execute(sql`INSERT INTO platform.school_events(organization_id,name,description,event_type,starts_at,ends_at,location,capacity,registration_opens_at,registration_closes_at,paid,price_cents,discipline_id,graduation_level_id,audience,class_id,state,website_visible,participation_notes,photo_ids,video_ids,created_by) VALUES(${org},${v.name},${v.description},${v.eventType},${v.startsAt},${v.endsAt},${v.location},${v.capacity},${v.registrationOpensAt},${v.registrationClosesAt},${v.paid},${v.priceCents},${v.disciplineId},${v.graduationLevelId},${v.audience},${v.classId},${v.state},${v.websiteVisible},${v.participationNotes},${photos},${videos},${actor}) RETURNING id,revision`);await this.eventLog(tx,org,String(r.id),actor,"event_updated",1);return r;}
      const { rows: [previous] } = await tx.execute(sql`SELECT state FROM platform.school_events WHERE organization_id=${org} AND id=${id} FOR UPDATE`);
      const {rows:[r]}=await tx.execute(sql`UPDATE platform.school_events SET name=${v.name},description=${v.description},event_type=${v.eventType},starts_at=${v.startsAt},ends_at=${v.endsAt},location=${v.location},capacity=${v.capacity},registration_opens_at=${v.registrationOpensAt},registration_closes_at=${v.registrationClosesAt},paid=${v.paid},price_cents=${v.priceCents},discipline_id=${v.disciplineId},graduation_level_id=${v.graduationLevelId},audience=${v.audience},class_id=${v.classId},state=${v.state},website_visible=${v.websiteVisible},participation_notes=${v.participationNotes},photo_ids=${photos},video_ids=${videos},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND revision=${v.revision} RETURNING id,revision`);if(!r)throw new ConflictException("Evento alterado ou indisponível.");await this.eventLog(tx,org,id,actor,v.state==="canceled"?"event_canceled":"event_updated",Number(r.revision));
      if(previous?.state==="published"&&v.state==="published"&&v.notifyChanges){
        await tx.execute(sql`INSERT INTO platform.portal_notifications
         (organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href)
         SELECT organization_id,requested_by_user_id,student_id,'event_registration',
          CASE WHEN request_kind='guardian' THEN 'contract' ELSE 'academic' END,
          'event-change:'||id::text||':'||${Number(r.revision)}::text,'Evento atualizado',
          'Confira a programação e as orientações atualizadas na agenda de eventos.',
          '/portal/alunos/'||student_id::text||'/eventos/'
         FROM platform.school_event_registrations WHERE organization_id=${org} AND event_id=${id}
          AND requested_by_user_id IS NOT NULL AND status IN ('pending','confirmed')
         ON CONFLICT DO NOTHING`);
      }
      if(v.state==="canceled"||v.state==="draft"){if(v.state==="canceled"){const {rows:canceled}=await tx.execute(sql`UPDATE platform.school_event_registrations SET status='canceled',revision=revision+1,updated_at=now() WHERE organization_id=${org} AND event_id=${id} AND status IN ('pending','confirmed') RETURNING id,student_id AS "studentId",requested_by_user_id AS "requestedBy",request_kind AS "requestKind",revision`);for(const registration of canceled){await this.eventLog(tx,org,id,actor,"canceled",Number(registration.revision),String(registration.id),{reason:"event_canceled"});if(registration.requestedBy&&registration.requestKind!=="admin")await this.notifyRegistration(tx,org,String(registration.requestedBy),String(registration.studentId),String(registration.id),Number(registration.revision),"canceled",v.name,String(registration.requestKind));}}await this.certificates.revokeForEvent(tx,org,id,actor,v.state==="canceled"?"Evento cancelado.":"Evento voltou a rascunho.");}else if(previous?.state==="completed"&&v.state!=="completed"){await this.certificates.revokeForEvent(tx,org,id,actor,"Evento deixou de estar concluído.",true);}return r;
    });
  }
  async portalEvents(org:string,student:string){const {rows}=await this.db.execute(sql`SELECT e.id,e.name,e.description,e.event_type AS "eventType",to_jsonb(e.starts_at) AS "startsAt",to_jsonb(e.ends_at) AS "endsAt",
    COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=e.organization_id),'America/Sao_Paulo') AS timezone,
    e.participation_notes AS "participationNotes",e.location,e.capacity,to_jsonb(e.registration_opens_at) AS "registrationOpensAt",to_jsonb(e.registration_closes_at) AS "registrationClosesAt",e.paid,e.price_cents AS "priceCents",e.discipline_id AS "disciplineId",d.name AS "disciplineName",e.graduation_level_id AS "graduationLevelId",e.audience,e.class_id AS "classId",e.state,e.revision,(SELECT count(*)::int FROM platform.school_event_registrations r WHERE r.organization_id=e.organization_id AND r.event_id=e.id AND r.status='confirmed') AS "confirmedCount",(SELECT json_build_object('id',r.id,'status',r.status,'attendanceStatus',r.attendance_status,'participationConfirmedAt',r.participation_confirmed_at,'chargeId',NULL) FROM platform.school_event_registrations r WHERE r.organization_id=e.organization_id AND r.event_id=e.id AND r.student_id=${student}) AS registration FROM platform.school_events e JOIN platform.students s ON s.organization_id=e.organization_id AND s.id=${student} LEFT JOIN platform.disciplines d ON d.organization_id=e.organization_id AND d.id=e.discipline_id WHERE e.organization_id=${org} AND e.state IN ('published','completed','canceled') AND (e.discipline_id IS NULL OR EXISTS(SELECT 1 FROM platform.enrollments en WHERE en.organization_id=e.organization_id AND en.student_id=s.id AND en.discipline_id=e.discipline_id AND en.status='active' AND en.start_date<=CURRENT_DATE AND (en.end_date IS NULL OR en.end_date>=CURRENT_DATE))) AND (e.class_id IS NULL OR EXISTS(SELECT 1 FROM platform.enrollment_classes ec JOIN platform.enrollments en ON en.organization_id=ec.organization_id AND en.id=ec.enrollment_id WHERE ec.organization_id=e.organization_id AND ec.class_id=e.class_id AND ec.ended_at IS NULL AND en.student_id=s.id AND en.status='active' AND CURRENT_DATE BETWEEN en.start_date AND coalesce(en.end_date,'infinity'::date))) AND (e.graduation_level_id IS NULL OR EXISTS(SELECT 1 FROM platform.progression_current pc WHERE pc.organization_id=e.organization_id AND pc.student_id=s.id AND pc.discipline_id=e.discipline_id AND pc.level_id=e.graduation_level_id)) AND (e.audience='all' OR (e.audience='adult')=(s.date_of_birth<=CURRENT_DATE-INTERVAL '18 years')) ORDER BY (e.state='published' AND e.ends_at>now()) DESC, CASE WHEN e.ends_at>now() THEN e.starts_at END,e.starts_at DESC LIMIT 200`);return rows;}
  async register(org:string,eventId:string,user:string,input:z.infer<typeof registrationInput>,kind:"student"|"guardian"|"admin",actor:string|null=null){
    return this.db.transaction(async tx=>{
      const {rows:[event]}=await tx.execute(sql`SELECT id,starts_at AS start,ends_at AS finish,registration_opens_at AS opens,registration_closes_at AS closes,capacity,paid,state,audience,discipline_id AS discipline,graduation_level_id AS level,class_id AS class FROM platform.school_events WHERE organization_id=${org} AND id=${eventId} FOR UPDATE`);
      if(!event)throw new NotFoundException("Evento não encontrado.");
      const studentId=input.studentId;
      const {rows:[s]}=await tx.execute(sql`SELECT id,date_of_birth,(date_of_birth>((now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date-interval '18 years')) AS minor FROM platform.students WHERE organization_id=${org} AND id=${studentId} FOR SHARE`);if(!s)throw new NotFoundException("Aluno não encontrado.");if(event.paid&&kind==="student"&&s.minor)throw new ForbiddenException("Conta de menor não pode autorizar inscrição paga.");
      const {rows:[eligible]}=await tx.execute(sql`SELECT
        (date_of_birth<=((now() AT TIME ZONE COALESCE((SELECT timezone FROM platform.school_settings WHERE organization_id=${org}),'America/Sao_Paulo'))::date-interval '18 years')) AS adult,
        EXISTS(SELECT 1 FROM platform.enrollments en WHERE en.organization_id=s.organization_id AND en.student_id=s.id AND en.status='active' AND en.start_date<=CURRENT_DATE AND (en.end_date IS NULL OR en.end_date>=CURRENT_DATE) AND (${event.discipline}::uuid IS NULL OR en.discipline_id=${event.discipline})) AS modality,
        (${event.class}::uuid IS NULL OR EXISTS(SELECT 1 FROM platform.enrollment_classes ec JOIN platform.enrollments en ON en.organization_id=ec.organization_id AND en.id=ec.enrollment_id WHERE ec.organization_id=s.organization_id AND ec.class_id=${event.class} AND en.student_id=s.id AND en.status='active')) AS class,
        (${event.level}::uuid IS NULL OR EXISTS(SELECT 1 FROM platform.progression_current pc WHERE pc.organization_id=s.organization_id AND pc.student_id=s.id AND pc.discipline_id=${event.discipline} AND pc.level_id=${event.level})) AS level
        FROM platform.students s WHERE s.organization_id=${org} AND s.id=${studentId}`);
      if(!eligible||!eligible.modality||!eligible.class||!eligible.level||(event.audience!=="all"&&Boolean(eligible.adult)!==(event.audience==="adult")))throw new ConflictException("Aluno sem matrícula ou perfil elegível para este evento.");
      if(event.state!=="published"||Date.now()>=new Date(String(event.finish)).getTime()||Date.now()<new Date(String(event.opens)).getTime()||Date.now()>new Date(String(event.closes)).getTime())throw new ConflictException("Inscrições indisponíveis.");
      if(kind==="guardian"){const {rows:[g]}=await this.database.connections.core.db.execute(sql`SELECT 1 FROM platform.portal_access WHERE organization_id=${org} AND user_id=${user} AND student_id=${studentId} AND access_kind='guardian' AND academic_access AND contract_access AND revoked_at IS NULL`);if(!g)throw new ForbiddenException("Responsável sem autorização contratual explícita.");}
      const {rows:[count]}=await tx.execute(sql`SELECT count(*)::int AS count FROM platform.school_event_registrations WHERE organization_id=${org} AND event_id=${event.id} AND status IN ('pending','confirmed')`);if(event.capacity&&Number(count.count)>=Number(event.capacity))throw new ConflictException("Evento sem vagas disponíveis.");
      const {rows:[r]}=await tx.execute(sql`INSERT INTO platform.school_event_registrations(organization_id,event_id,student_id,requested_by_user_id,requested_by_actor_id,request_kind) VALUES(${org},${event.id},${studentId},${kind==='admin'?null:user},${actor},${kind}) ON CONFLICT(organization_id,event_id,student_id) DO NOTHING RETURNING id,revision`);if(!r)throw new ConflictException("Já existe inscrição deste aluno neste evento.");await this.eventLog(tx,org,String(event.id),actor,"created",1,String(r.id));return r;
    });
  }
  async decide(org:string,id:string,actor:string,v:z.infer<typeof decisionInput>){return this.db.transaction(async tx=>{const {rows:[r]}=await tx.execute(sql`SELECT r.event_id AS "eventId",r.student_id AS "studentId",r.requested_by_user_id AS "requestedBy",r.request_kind AS "requestKind",r.revision,r.status,e.name,e.paid,r.charge_id,r.attendance_status,e.state,e.starts_at>now() AS upcoming,e.price_cents AS price,e.capacity,e.starts_at AS start FROM platform.school_event_registrations r JOIN platform.school_events e ON e.organization_id=r.organization_id AND e.id=r.event_id WHERE r.organization_id=${org} AND r.id=${id} FOR UPDATE OF e,r`);if(!r||Number(r.revision)!==v.revision)throw new ConflictException("Inscrição alterada ou indisponível.");
    if(v.action==="cancel"){
      if(r.status!=="confirmed"||r.charge_id||r.paid||r.state!=="published"||!r.upcoming||r.attendance_status!=="unmarked")
        throw new ConflictException("Revise a situação financeira, a data e a participação antes de cancelar.");
      const {rows:[saved]}=await tx.execute(sql`UPDATE platform.school_event_registrations SET status='canceled',revision=revision+1,updated_at=now()
        WHERE organization_id=${org} AND id=${id} RETURNING revision`);
      await this.eventLog(tx,org,String(r.eventId),actor,"canceled",Number(saved.revision),id,{reason:"individual"});
      if(r.requestedBy)await tx.execute(sql`INSERT INTO platform.portal_notifications
        (organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href)
        VALUES(${org},${r.requestedBy},${r.studentId},'event_registration',${r.requestKind==="guardian"?"contract":"academic"},
         ${`event-registration:${id}:${saved.revision}`},'Inscrição cancelada',${`A escola cancelou sua inscrição em ${r.name}.`},
         ${`/portal/alunos/${r.studentId}/eventos/`}) ON CONFLICT DO NOTHING`);
      return saved;
    }
    if(r.status!=="pending")throw new ConflictException("Inscrição alterada ou indisponível.");
    if(v.action==="confirm"){const {rows:[count]}=await tx.execute(sql`SELECT count(*)::int AS count FROM platform.school_event_registrations WHERE organization_id=${org} AND event_id=${r.eventId} AND status='confirmed'`);if(r.capacity&&Number(count.count)>=Number(r.capacity))throw new ConflictException("Evento sem vagas disponíveis.");}
    let chargeId:string|null=null;if(v.action==="confirm"&&r.paid){const due=new Date(String(r.start));const dueDate=due.toISOString().slice(0,10);const {rows:[charge]}=await tx.execute(sql`INSERT INTO platform.charges(organization_id,student_id,kind,description,original_cents,discount_cents,discount_reason,discount_source,due_date,created_by) VALUES(${org},${r.studentId},'other',${`Evento: ${r.name}`},${r.price},0,NULL,'none',${dueDate},${actor}) RETURNING id`);chargeId=String(charge.id);await tx.execute(sql`INSERT INTO platform.finance_events(organization_id,actor_id,resource_type,resource_id,event_type) VALUES(${org},${actor},'charge',${chargeId},'issued')`);}
    const {rows:[saved]}=await tx.execute(sql`UPDATE platform.school_event_registrations SET status=${v.action==="confirm"?"confirmed":"rejected"},charge_id=${chargeId},revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} RETURNING revision`);await this.eventLog(tx,org,String(r.eventId),actor,v.action==="confirm"?"confirmed":"rejected",Number(saved.revision),id,{chargeId});if(r.requestedBy&&r.requestKind!=="admin")await this.notifyRegistration(tx,org,String(r.requestedBy),String(r.studentId),id,Number(saved.revision),v.action==="confirm"?"confirmed":"rejected",String(r.name),String(r.requestKind));return saved;});}
  async attendance(org:string,id:string,actor:string,v:z.infer<typeof attendanceInput>){return this.db.transaction(tx=>this.updateAttendance(tx,org,id,actor,v,null));}
  async attendanceBatch(org:string,eventId:string,actor:string,input:z.infer<typeof attendanceBatchInput>){return this.db.transaction(async tx=>{const updated=[];for(const item of input.items)updated.push(await this.updateAttendance(tx,org,item.registrationId,actor,item,eventId));return {updated:updated.length,eventId};});}
  async adminRegistrations(org:string,event:string){const {rows}=await this.db.execute(sql`SELECT r.id,r.event_id AS "eventId",r.student_id AS "studentId",s.full_name AS "studentName",r.request_kind AS "requestKind",r.status,r.charge_id AS "chargeId",r.attendance_status AS "attendanceStatus",r.participation_confirmed_at AS "participationConfirmedAt",r.revision FROM platform.school_event_registrations r JOIN platform.students s ON s.organization_id=r.organization_id AND s.id=r.student_id WHERE r.organization_id=${org} AND r.event_id=${event} ORDER BY s.full_name,r.id LIMIT 1000`);return rows;}
  private async notifyRegistration(tx:any,org:string,user:string,student:string,registration:string,revision:number,status:"confirmed"|"rejected"|"canceled",eventName:string,requestKind:string){const title=status==="confirmed"?"Inscrição confirmada":status==="rejected"?"Inscrição não aprovada":"Evento cancelado";const message=status==="confirmed"?`Sua inscrição em ${eventName} foi confirmada.`:status==="rejected"?`Sua inscrição em ${eventName} não foi aprovada.`:`Sua inscrição em ${eventName} foi cancelada porque o evento foi cancelado.`;await tx.execute(sql`INSERT INTO platform.portal_notifications(organization_id,recipient_user_id,student_id,category,required_scope,source_key,title,message,href) VALUES(${org},${user},${student},'event_registration',${requestKind==="guardian"?"contract":"academic"},${`event-registration:${registration}:${revision}`},${title},${message},${`/portal/alunos/${student}/eventos/`}) ON CONFLICT DO NOTHING`);}
  private async updateAttendance(tx:any,org:string,id:string,actor:string,v:z.infer<typeof attendanceInput>,eventId:string|null){const {rows:[r]}=await tx.execute(sql`UPDATE platform.school_event_registrations SET attendance_status=${v.status},participation_confirmed_at=CASE WHEN ${v.status}='present' AND ${v.confirmParticipation} THEN COALESCE(participation_confirmed_at,now()) ELSE NULL END,participation_confirmed_by=CASE WHEN ${v.status}='present' AND ${v.confirmParticipation} THEN ${actor}::uuid ELSE NULL::uuid END,revision=revision+1,updated_at=now() WHERE organization_id=${org} AND id=${id} AND (${eventId}::uuid IS NULL OR event_id=${eventId}::uuid) AND revision=${v.revision} AND status='confirmed' RETURNING event_id AS "eventId",revision`);if(!r)throw new ConflictException("Inscrição não confirmada, de outro evento ou alterada.");await this.eventLog(tx,org,String(r.eventId),actor,"attendance_marked",Number(r.revision),id,{status:v.status,confirmed:v.status==="present"&&v.confirmParticipation});if(v.status!=="present"||!v.confirmParticipation)await this.certificates.revokeForRegistration(tx,org,id,actor,"Participação oficial foi corrigida.");return r;}
  private async eventLog(tx:any,org:string,event:string,actor:string|null,action:string,revision:number,registration:string|null=null,details:Record<string,unknown>={}){await tx.execute(sql`INSERT INTO platform.school_event_registration_events(organization_id,event_id,registration_id,actor_id,action,revision,details) VALUES(${org},${event},${registration},${actor},${action},${revision},${JSON.stringify(details)}::jsonb)`);}
}
