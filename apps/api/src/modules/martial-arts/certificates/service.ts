import { createHmac, createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { BadRequestException, ConflictException, ForbiddenException, GoneException, HttpException, Inject, Injectable, NotFoundException, StreamableFile } from "@nestjs/common";
import { sql } from "@platform/database";
import { PDFDocument, rgb } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import QRCode from "qrcode";
import sharp from "sharp";
import type { MartialTransaction } from "../database-types.js";
import { authSecret } from "../../../core/auth/auth.service.js";
import { DatabaseService } from "../../../core/database/database.service.js";
import { LocalStorage } from "../../../core/storage/storage.js";
import type { issuanceInput, revocationInput, templateInput } from "./contracts.js";
import type { z } from "zod";

type Template = z.infer<typeof templateInput>;
type Issuance = z.infer<typeof issuanceInput>;
const fileName = /^[a-f0-9]{32}-certificate\.pdf$/;

@Injectable()
export class SchoolCertificates {
  private readonly storage = new LocalStorage(process.env.MEDIA_STORAGE_ROOT ?? "/var/lib/platform/media");
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private get db() { return this.database.connections.martialArts.db; }
  async progression(org:string,id:string,change?:{actor:string;revision:number;progression:string|null}){
    return this.db.transaction(async tx=>{
      const {rows:[cert]}=await tx.execute(sql`SELECT cert.student_id AS student,coalesce(e.discipline_id,c.discipline_id) AS discipline
        FROM platform.school_certificates cert
        JOIN platform.school_events e ON e.organization_id=cert.organization_id AND e.id=cert.event_id
        LEFT JOIN platform.classes c ON c.organization_id=e.organization_id AND c.id=e.class_id
        WHERE cert.organization_id=${org} AND cert.id=${id} AND cert.status='active' FOR UPDATE OF cert`);
      if(!cert)throw new NotFoundException();
      const {rows:items}=await tx.execute(sql`SELECT p.id,d.name AS discipline,l.name AS level,p.promotion_date::text AS day
        FROM platform.progression_events p
        JOIN platform.disciplines d ON d.organization_id=p.organization_id AND d.id=p.discipline_id
        JOIN platform.progression_levels l ON l.organization_id=p.organization_id AND l.discipline_id=p.discipline_id AND l.id=p.new_level_id
        WHERE p.organization_id=${org} AND p.student_id=${cert.student} AND p.event_type='promotion'
        AND (${cert.discipline}::uuid IS NULL OR p.discipline_id=${cert.discipline}) ORDER BY p.promotion_date DESC LIMIT 300`);
      const {rows:[last]}=await tx.execute<{revision:number;progression:string|null}>(sql`SELECT revision,progression_id AS progression
        FROM platform.certificate_progression_links WHERE organization_id=${org} AND certificate_id=${id} ORDER BY revision DESC LIMIT 1`);
      const revision=last?.revision??0;
      if(!change)return {items,revision,progression:last?.progression??null};
      if(change.revision!==revision||change.progression&&!items.some(p=>p.id===change.progression))
        throw new ConflictException("Revise a graduação e a versão do vínculo.");
      await tx.execute(sql`INSERT INTO platform.certificate_progression_links(organization_id,certificate_id,revision,progression_id,actor_id)
        VALUES(${org},${id},${revision+1},${change.progression},${change.actor})`);
      return {items,revision:revision+1,progression:change.progression};
    });
  }
  private async requireReceiptLedger(){
    const {rows:[row]}=await this.db.execute(sql`SELECT to_regclass('platform.certificate_receipts') IS NOT NULL AS ready`);
    if(!row?.ready)throw new ConflictException('Atualize o sistema para registrar recebimentos.');
  }
  async receipts(org:string,student:string|undefined,term:string,page:number,exams:boolean,levels=false){
    await this.requireReceiptLedger();
    const {rows}=await this.db.execute(sql`WITH participants AS (
      SELECT r.student_id,r.event_id AS id,'event' AS kind,e.name AS title,e.starts_at AS date,r.attendance_status AS result,
       null::text AS belt FROM platform.school_event_registrations r
       JOIN platform.school_events e ON (e.organization_id,e.id)=(r.organization_id,r.event_id)
       WHERE r.organization_id=${org} AND r.status='confirmed' AND r.attendance_status='present' AND r.participation_confirmed_at IS NOT NULL
      UNION ALL
      SELECT x.student_id,x.exam_id,'exam','Exame · '||d.name,e.exam_date::timestamp AT TIME ZONE 'America/Sao_Paulo',x.result,CASE WHEN ${levels} THEN l.name END
       FROM platform.exam_participants x JOIN platform.graduation_exams e ON (e.organization_id,e.id)=(x.organization_id,x.exam_id)
       JOIN platform.disciplines d ON (d.organization_id,d.id)=(e.organization_id,e.discipline_id)
       LEFT JOIN platform.progression_events g ON (g.organization_id,g.exam_id,g.exam_student_id)=(x.organization_id,x.exam_id,x.student_id)
       LEFT JOIN platform.progression_levels l ON (l.organization_id,l.id)=(g.organization_id,g.new_level_id)
       WHERE x.organization_id=${org} AND ${exams}
    )
    SELECT p.id,p.kind,p.title,p.date,p.result,p.belt,s.id AS "studentId",s.full_name AS name,
      h.received,h.issuer,coalesce(h.revision,0) AS revision,h.recorded_at AS "recordedAt"
     FROM participants p JOIN platform.students s ON s.organization_id=${org} AND s.id=p.student_id
     LEFT JOIN LATERAL (SELECT * FROM platform.certificate_receipts h WHERE h.organization_id=s.organization_id AND h.student_id=s.id
      AND ((p.kind='exam' AND h.exam_id=p.id) OR (p.kind='event' AND h.event_id=p.id)) ORDER BY revision DESC LIMIT 1) h ON true
     WHERE (${student??null}::uuid IS NULL OR s.id=${student??null}) AND strpos(lower(s.full_name),lower(${term}))>0
     ORDER BY p.date DESC,p.kind,p.id,s.id LIMIT 21 OFFSET ${(page-1)*20}`);
    return {items:rows.slice(0,20),hasNext:rows.length>20};
  }
  async recordReceipt(org:string,actor:string,input:{studentId:string;id:string;kind:string;issuer:string;received:boolean;revision:number}){
    await this.requireReceiptLedger();
    return this.db.transaction(async tx=>{
      const exam=input.kind==="exam";
      const {rows:[allowed]}=await tx.execute(exam?sql`SELECT 1 FROM platform.exam_participants WHERE organization_id=${org}
        AND student_id=${input.studentId} AND exam_id=${input.id} AND result IN ('approved','not_approved') FOR SHARE`:
        sql`SELECT 1 FROM platform.school_event_registrations WHERE organization_id=${org} AND student_id=${input.studentId}
        AND event_id=${input.id} AND status='confirmed' AND attendance_status='present' AND participation_confirmed_at IS NOT NULL FOR SHARE`);
      if(!allowed)throw new ConflictException('Participação ainda não confirmada.');
      const {rows:[saved]}=await tx.execute(sql`INSERT INTO platform.certificate_receipts
       (organization_id,student_id,exam_id,event_id,actor_id,received,issuer,revision)
       SELECT ${org}::uuid,${input.studentId}::uuid,${exam?input.id:null}::uuid,${exam?null:input.id}::uuid,${actor}::uuid,
        ${input.received}::boolean,${input.issuer||null}::text,${input.revision+1}::integer
       WHERE ${input.revision}=coalesce((SELECT max(revision) FROM platform.certificate_receipts WHERE organization_id=${org}
        AND student_id=${input.studentId} AND ${exam?sql`exam_id`:sql`event_id`}=${input.id}),0)
       ON CONFLICT DO NOTHING RETURNING revision`);
      if(!saved)throw new ConflictException('O registro foi alterado. Atualize a lista.');
      return saved;
    });
  }

  private get core() { return this.database.connections.core.db; }

  async templates(org: string) {
    const { rows } = await this.db.execute(sql`SELECT id,title,certificate_type AS "certificateType",body_text AS "bodyText",workload_hours AS "workloadHours",instructor_name AS "instructorName",instructor_title AS "instructorTitle",active,revision,updated_at AS "updatedAt" FROM platform.school_certificate_templates WHERE organization_id=${org} ORDER BY active DESC,title,id`);
    return rows;
  }

  async events(org: string) {
    const { rows } = await this.db.execute(sql`SELECT e.id,e.name,e.event_type AS "eventType",e.starts_at AS "startsAt",e.ends_at AS "endsAt",e.state,
      (SELECT count(*)::int FROM platform.school_event_registrations r WHERE r.organization_id=e.organization_id AND r.event_id=e.id AND r.status='confirmed' AND r.attendance_status='present' AND r.participation_confirmed_at IS NOT NULL) AS "eligibleCount"
      FROM platform.school_events e WHERE e.organization_id=${org} AND e.state IN ('published','completed') AND e.ends_at<=now() ORDER BY e.starts_at DESC,e.id LIMIT 500`);
    return rows;
  }

  async eligibleStudents(org: string, eventId: string, type: "participation" | "completion") {
    const { rows: [event] } = await this.db.execute(sql`SELECT state,ends_at AS "endsAt" FROM platform.school_events WHERE organization_id=${org} AND id=${eventId}`);
    if (!event) throw new NotFoundException("Evento não encontrado.");
    if (new Date(String(event.endsAt)).getTime() > Date.now() || !["published", "completed"].includes(String(event.state))) throw new ConflictException("O evento ainda não terminou ou não permite emissão.");
    if (type === "completion" && event.state !== "completed") return [];
    const { rows } = await this.db.execute(sql`SELECT r.student_id AS id,s.full_name AS name,r.id AS "registrationId" FROM platform.school_event_registrations r
      JOIN platform.students s ON s.organization_id=r.organization_id AND s.id=r.student_id
      WHERE r.organization_id=${org} AND r.event_id=${eventId} AND r.status='confirmed' AND r.attendance_status='present' AND r.participation_confirmed_at IS NOT NULL ORDER BY s.full_name,r.student_id LIMIT 1000`);
    return rows;
  }

  async certificates(org: string) {
    const { rows } = await this.db.execute(sql`SELECT c.id,c.student_id AS "studentId",s.full_name AS "studentName",c.event_id AS "eventId",c.template_id AS "templateId",c.certificate_type AS "certificateType",c.status,c.revision,c.replaces_certificate_id AS "replacesCertificateId",c.issued_at AS "issuedAt",c.revoked_at AS "revokedAt",c.revocation_reason AS "revocationReason",c.snapshot->>'certificateTitle' AS "certificateTitle",c.snapshot->>'eventName' AS "eventName",c.snapshot->>'workloadHours' AS "workloadHours",c.snapshot->>'eventDate' AS "eventDate"
      FROM platform.school_certificates c JOIN platform.students s ON s.organization_id=c.organization_id AND s.id=c.student_id
      WHERE c.organization_id=${org} ORDER BY c.issued_at DESC,c.id DESC LIMIT 1000`);
    return rows;
  }

  async saveTemplate(org: string, actor: string, id: string | null, value: Template) {
    return this.db.transaction(async tx => {
      if (!id) {
        if (value.revision !== 0) throw new BadRequestException("Revisão inicial inválida.");
        const { rows: [row] } = await tx.execute(sql`INSERT INTO platform.school_certificate_templates(organization_id,title,certificate_type,body_text,workload_hours,instructor_name,instructor_title,active,created_by)
          VALUES(${org},${value.title},${value.certificateType},${value.bodyText},${value.workloadHours},${value.instructorName},${value.instructorTitle},${value.active},${actor})
          RETURNING id,revision`);
        return row;
      }
      const { rows: [row] } = await tx.execute(sql`UPDATE platform.school_certificate_templates SET title=${value.title},certificate_type=${value.certificateType},body_text=${value.bodyText},workload_hours=${value.workloadHours},instructor_name=${value.instructorName},instructor_title=${value.instructorTitle},active=${value.active},revision=revision+1,updated_at=now()
        WHERE organization_id=${org} AND id=${id} AND revision=${value.revision} RETURNING id,revision`);
      if (!row) throw new ConflictException("Modelo alterado ou indisponível.");
      return row;
    });
  }

  async issue(org: string, actor: string, value: Issuance) {
    const written: string[] = [];
    try {
      const issued = await this.db.transaction(async tx => {
        const { rows: [event] } = await tx.execute(sql`SELECT id,name,event_type AS "eventType",starts_at AS "startsAt",ends_at AS "endsAt",location,state
          FROM platform.school_events WHERE organization_id=${org} AND id=${value.eventId} FOR UPDATE`);
        if (!event) throw new NotFoundException("Evento não encontrado.");
        if (new Date(String(event.endsAt)).getTime() > Date.now() || !["published", "completed"].includes(String(event.state))) throw new ConflictException("O evento ainda não terminou ou não permite emissão.");
        const { rows: [template] } = await tx.execute(sql`SELECT id,title,certificate_type AS "certificateType",body_text AS "bodyText",workload_hours AS "workloadHours",instructor_name AS "instructorName",instructor_title AS "instructorTitle"
          FROM platform.school_certificate_templates WHERE organization_id=${org} AND id=${value.templateId} AND active FOR SHARE`);
        if (!template) throw new NotFoundException("Modelo de certificado indisponível.");
        const schoolResult = await tx.execute(sql`SELECT name FROM platform.school_settings WHERE organization_id=${org}`);
        const institutionName = String(schoolResult.rows[0]?.name ?? "").trim();
        if (!institutionName) throw new ConflictException("Configure o nome da escola antes de emitir certificados.");
        const logoBytes = await readFile(resolve(process.cwd(), "../martial-arts-web/public/images/shen-zhen-logo.webp"));
        const logoPng = await sharp(logoBytes).png().toBuffer();
        const fonts = await Promise.all([
          readFile(new URL("../../../../assets/certificate-fonts/DejaVuSans.ttf", import.meta.url)),
          readFile(new URL("../../../../assets/certificate-fonts/DejaVuSans-Bold.ttf", import.meta.url)),
        ]);
        const issuedAt = new Date();
        const verificationOrigin = this.verificationOrigin();
        const output: Array<Record<string, unknown>> = [];

        for (const item of value.items) {
          const { rows: [registration] } = await tx.execute(sql`SELECT r.id,r.student_id AS "studentId",s.full_name AS "studentName",r.status,r.attendance_status AS "attendanceStatus",r.participation_confirmed_at AS "participationConfirmedAt"
            FROM platform.school_event_registrations r JOIN platform.students s ON s.organization_id=r.organization_id AND s.id=r.student_id
            WHERE r.organization_id=${org} AND r.event_id=${value.eventId} AND r.student_id=${item.studentId} FOR UPDATE OF r`);
          if (!registration || registration.status !== "confirmed" || registration.attendanceStatus !== "present" || !registration.participationConfirmedAt) {
            throw new ForbiddenException("A emissão exige presença oficial confirmada para cada aluno.");
          }
          if (template.certificateType === "completion" && event.state !== "completed") throw new ForbiddenException("Certificado de conclusão exige que o evento esteja concluído.");

          const replacedId = item.replacesCertificateId;
          if (replacedId) {
            const { rows: [previous] } = await tx.execute(sql`SELECT id,status,revision FROM platform.school_certificates WHERE organization_id=${org} AND id=${replacedId} AND event_id=${value.eventId} AND student_id=${item.studentId} AND certificate_type=${template.certificateType} FOR UPDATE`);
            if (!previous) throw new BadRequestException("O certificado substituído deve ser do mesmo aluno, evento e tipo.");
            if (previous.status === "active") {
              const revision = Number(previous.revision) + 1;
              await tx.execute(sql`UPDATE platform.school_certificates SET status='revoked',revision=${revision},revoked_by=${actor},revoked_at=${issuedAt},revocation_reason='Substituído por nova emissão.' WHERE organization_id=${org} AND id=${replacedId}`);
              await this.audit(tx, org, String(previous.id), actor, "revoked", revision, { reason: "Substituído por nova emissão." });
            }
            const { rows: [alreadyReplaced] } = await tx.execute(sql`SELECT 1 FROM platform.school_certificates WHERE organization_id=${org} AND replaces_certificate_id=${replacedId}`);
            if (alreadyReplaced) throw new ConflictException("Este certificado já possui substituição.");
          } else {
            const { rows: [duplicate] } = await tx.execute(sql`SELECT id FROM platform.school_certificates WHERE organization_id=${org} AND event_id=${value.eventId} AND student_id=${item.studentId} AND certificate_type=${template.certificateType} AND status='active'`);
            if (duplicate) throw new ConflictException("Já existe certificado ativo para este aluno e evento.");
          }

          const token = randomBytes(32).toString("base64url");
          const verificationUrl = `${verificationOrigin}/certificados/verificar/${token}`;
          const id = randomUUID();
          const storageKey = `${id.replaceAll("-", "")}-certificate.pdf`;
          const snapshot = {
            studentName: String(registration.studentName),
            institutionName,
            institutionLogoSha256: createHash("sha256").update(logoBytes).digest("hex"),
            certificateTitle: String(template.title),
            certificateType: String(template.certificateType),
            bodyText: String(template.bodyText),
            workloadHours: String(template.workloadHours),
            instructorName: String(template.instructorName),
            instructorTitle: String(template.instructorTitle),
            eventName: String(event.name),
            eventType: String(event.eventType),
            eventDate: new Date(String(event.startsAt)).toISOString(),
            eventEndDate: new Date(String(event.endsAt)).toISOString(),
            eventLocation: String(event.location),
            issuedAt: issuedAt.toISOString(),
          };
          const pdf = await this.createPdf(snapshot, verificationUrl, logoPng, fonts);
          await this.storage.write(storageKey, pdf);
          written.push(storageKey);
          const verificationHash = createHash("sha256").update(token).digest("hex");
          const { rows: [created] } = await tx.execute(sql`INSERT INTO platform.school_certificates(organization_id,id,student_id,event_id,registration_id,template_id,certificate_type,verification_hash,storage_key,snapshot,replaces_certificate_id,issued_by,issued_at)
            VALUES(${org},${id},${item.studentId},${value.eventId},${registration.id},${template.id},${template.certificateType},${verificationHash},${storageKey},${JSON.stringify(snapshot)}::jsonb,${replacedId},${actor},${issuedAt}) RETURNING id,status,revision,issued_at AS "issuedAt"`);
          await this.audit(tx, org, id, actor, replacedId ? "replaced" : "issued", 1, replacedId ? { replacesCertificateId: replacedId } : {});
          output.push({ ...created, studentId: item.studentId, studentName: registration.studentName, certificateTitle: template.title, certificateType: template.certificateType, eventName: event.name, verificationUrl });
        }
        return output;
      });
      return issued;
    } catch (error) {
      await Promise.allSettled(written.map(key => this.storage.delete(key)));
      throw error;
    }
  }

  async revoke(org: string, id: string, actor: string, value: z.infer<typeof revocationInput>) {
    return this.db.transaction(async tx => {
      const { rows: [row] } = await tx.execute(sql`UPDATE platform.school_certificates SET status='revoked',revision=revision+1,revoked_by=${actor},revoked_at=now(),revocation_reason=${value.reason}
        WHERE organization_id=${org} AND id=${id} AND status='active' AND revision=${value.revision} RETURNING id,revision,status,revoked_at AS "revokedAt"`);
      if (!row) throw new ConflictException("Certificado alterado, revogado ou indisponível.");
      await this.audit(tx, org, id, actor, "revoked", Number(row.revision), { reason: value.reason });
      return row;
    });
  }

  async revokeForRegistration(tx: MartialTransaction, org: string, registrationId: string, actor: string, reason: string) {
    await this.revokeMatching(tx, org, actor, reason, sql`registration_id=${registrationId}`);
  }

  async revokeForEvent(tx: MartialTransaction, org: string, eventId: string, actor: string, reason: string, completionOnly = false) {
    await this.revokeMatching(tx, org, actor, reason, sql`event_id=${eventId}${completionOnly ? sql` AND certificate_type='completion'` : sql``}`);
  }

  private async revokeMatching(tx: MartialTransaction, org: string, actor: string, reason: string, predicate: ReturnType<typeof sql>) {
    const { rows } = await tx.execute(sql`UPDATE platform.school_certificates SET status='revoked',revision=revision+1,revoked_by=${actor},revoked_at=now(),revocation_reason=${reason}
      WHERE organization_id=${org} AND status='active' AND ${predicate} RETURNING id,revision`);
    for (const row of rows) await this.audit(tx, org, String(row.id), actor, "revoked", Number(row.revision), { reason, source: "eligibility_correction" });
  }

  async adminPdf(org: string, id: string) { return this.pdf(org, id, null); }
  async portalCertificates(org: string, studentId: string) {
    const { rows } = await this.db.execute(sql`SELECT c.id,c.certificate_type AS "certificateType",c.status,c.issued_at AS "issuedAt",c.revoked_at AS "revokedAt",c.snapshot->>'certificateTitle' AS "certificateTitle",c.snapshot->>'eventName' AS "eventName",c.snapshot->>'eventDate' AS "eventDate",c.snapshot->>'workloadHours' AS "workloadHours"
      FROM platform.school_certificates c WHERE c.organization_id=${org} AND c.student_id=${studentId} ORDER BY c.issued_at DESC,c.id DESC LIMIT 300`);
    return rows;
  }
  async portalPdf(org: string, studentId: string, id: string) { return this.pdf(org, id, studentId); }

  private async pdf(org: string, id: string, studentId: string | null) {
    const { rows: [row] } = await this.db.execute(sql`SELECT c.storage_key AS "storageKey",c.status,r.status AS "registrationStatus",r.attendance_status AS "attendanceStatus",r.participation_confirmed_at AS "participationConfirmedAt",e.state AS "eventState",c.certificate_type AS "certificateType"
      FROM platform.school_certificates c JOIN platform.school_event_registrations r ON r.organization_id=c.organization_id AND r.id=c.registration_id
      JOIN platform.school_events e ON e.organization_id=c.organization_id AND e.id=c.event_id
      WHERE c.organization_id=${org} AND c.id=${id} AND (${studentId}::uuid IS NULL OR c.student_id=${studentId}::uuid)`);
    if (!row) throw new NotFoundException("Certificado não encontrado.");
    if (row.status !== "active" || row.registrationStatus !== "confirmed" || row.attendanceStatus !== "present" || !row.participationConfirmedAt || !["published", "completed"].includes(String(row.eventState)) || (row.certificateType === "completion" && row.eventState !== "completed")) throw new GoneException("Certificado revogado ou sem participação oficial válida.");
    const key = String(row.storageKey);
    if (!fileName.test(key) || !await this.storage.exists(key)) throw new NotFoundException("Arquivo do certificado indisponível.");
    return new StreamableFile(await this.storage.read(key), { type: "application/pdf", disposition: `attachment; filename="certificado-${id}.pdf"` });
  }

  async verify(token: string, address: string) {
    const key = createHmac("sha256", authSecret()).update(`certificate-verify:${address || "unknown"}`).digest("hex");
    const { rows: [limit] } = await this.core.execute(sql`INSERT INTO platform.login_limits(key_hash,attempts,opened_at) VALUES(${key},1,now())
      ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN platform.login_limits.opened_at<=now()-interval '15 minutes' THEN 1 ELSE least(platform.login_limits.attempts+1,60) END,
      opened_at=CASE WHEN platform.login_limits.opened_at<=now()-interval '15 minutes' THEN now() ELSE platform.login_limits.opened_at END RETURNING attempts`);
    if (Number(limit.attempts) >= 60) throw new HttpException("Muitas consultas. Tente novamente mais tarde.", 429);
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return { status: "unknown" as const };
    const digest = createHash("sha256").update(token).digest("hex");
    const { rows: [row] } = await this.db.execute(sql`SELECT c.status,c.certificate_type AS "certificateType",c.snapshot,c.issued_at AS "issuedAt",r.status AS "registrationStatus",r.attendance_status AS "attendanceStatus",r.participation_confirmed_at AS "participationConfirmedAt",e.state AS "eventState"
      FROM platform.school_certificates c JOIN platform.school_event_registrations r ON r.organization_id=c.organization_id AND r.id=c.registration_id
      JOIN platform.school_events e ON e.organization_id=c.organization_id AND e.id=c.event_id WHERE c.verification_hash=${digest}`);
    if (!row) return { status: "unknown" as const };
    const active = row.status === "active" && row.registrationStatus === "confirmed" && row.attendanceStatus === "present" && row.participationConfirmedAt && ["published", "completed"].includes(String(row.eventState)) && (row.certificateType !== "completion" || row.eventState === "completed");
    if (!active) return { status: "revoked" as const };
    const snapshot = typeof row.snapshot === "string" ? JSON.parse(row.snapshot) as Record<string, unknown> : row.snapshot as Record<string, unknown>;
    return { status: "valid" as const, certificateTitle: snapshot.certificateTitle, certificateType: snapshot.certificateType,
      institutionName: snapshot.institutionName, eventName: snapshot.eventName, eventDate: snapshot.eventDate,
      workloadHours: snapshot.workloadHours, issuedAt: row.issuedAt };
  }

  private verificationOrigin() {
    const configured = process.env.MARTIAL_ARTS_APP_ORIGIN ?? "";
    try {
      const origin = new URL(configured);
      const local = origin.hostname === "localhost" || origin.hostname.endsWith(".localhost") || origin.hostname === "127.0.0.1";
      if (origin.origin !== configured || origin.pathname !== "/" || origin.search || origin.hash || origin.username || origin.password || !["https:", ...(local ? ["http:"] : [])].includes(origin.protocol)) throw new Error();
      return origin.origin;
    } catch { throw new ConflictException("Configure uma origem HTTPS válida para a verificação de certificados."); }
  }

  private async createPdf(snapshot: Record<string, string>, verificationUrl: string, logoPng: Buffer, [regularBytes, boldBytes]: Buffer[]) {
    const document = await PDFDocument.create();
    document.setTitle(String(snapshot.certificateTitle));
    document.setSubject("Certificado escolar com validação de autenticidade");
    document.setProducer("Martial Arts School Platform");
    const page = document.addPage([842, 595]);
    document.registerFontkit(fontkit);
    const regular = await document.embedFont(regularBytes, { subset: true });
    const bold = await document.embedFont(boldBytes, { subset: true });
    for (const [field, value, font] of [
      ["nome da instituição", snapshot.institutionName, bold],
      ["título do certificado", snapshot.certificateTitle, bold],
      ["nome do aluno", snapshot.studentName, bold],
      ["texto do certificado", snapshot.bodyText, regular],
      ["nome do evento", snapshot.eventName, bold],
      ["local do evento", snapshot.eventLocation, regular],
      ["nome do responsável", snapshot.instructorName, regular],
      ["cargo do responsável", snapshot.instructorTitle, regular],
    ] as const) {
      const supported = new Set(font.getCharacterSet());
      for (const character of value) {
        if (field === "texto do certificado" && ["\r", "\n", "\t"].includes(character)) continue;
        if (!supported.has(character.codePointAt(0)!)) {
          throw new BadRequestException(`O campo ${field} contém um caractere que a fonte do certificado não suporta.`);
        }
      }
    }
    const logo = await document.embedPng(logoPng);
    const qr = await document.embedPng(await QRCode.toBuffer(verificationUrl, { errorCorrectionLevel: "M", margin: 1, width: 256 }));
    const logoScale = Math.min(78 / logo.width, 78 / logo.height);
    const logoWidth = logo.width * logoScale;
    const logoHeight = logo.height * logoScale;
    page.drawRectangle({ x: 18, y: 18, width: 806, height: 559, borderWidth: 1, borderColor: rgb(0.55, 0.47, 0.32) });
    page.drawImage(logo, { x: 52 + (78 - logoWidth) / 2, y: 468 + (78 - logoHeight) / 2, width: logoWidth, height: logoHeight });
    page.drawText(snapshot.institutionName, { x: 146, y: 508, size: 16, font: bold, color: rgb(0.12, 0.14, 0.16), maxWidth: 625 });
    page.drawText(snapshot.certificateTitle, { x: 75, y: 423, size: 26, font: bold, color: rgb(0.17, 0.21, 0.25), maxWidth: 690 });
    page.drawText(snapshot.studentName, { x: 75, y: 366, size: 23, font: bold, color: rgb(0.12, 0.14, 0.16), maxWidth: 690 });
    let y = 328;
    for (const line of this.wrap(snapshot.bodyText, regular, 13, 660)) { page.drawText(line, { x: 75, y, size: 13, font: regular, color: rgb(0.22, 0.24, 0.26) }); y -= 19; }
    page.drawText(`Evento: ${snapshot.eventName}`, { x: 75, y: y - 13, size: 12, font: bold, maxWidth: 510 });
    page.drawText(`Data: ${this.dateText(snapshot.eventDate)}  ·  Carga horária: ${snapshot.workloadHours} horas`, { x: 75, y: y - 34, size: 11, font: regular, maxWidth: 530 });
    if (snapshot.eventLocation) page.drawText(`Local: ${snapshot.eventLocation}`, { x: 75, y: y - 54, size: 11, font: regular, maxWidth: 530 });
    page.drawText(`Responsável: ${snapshot.instructorName} · ${snapshot.instructorTitle}`, { x: 75, y: 91, size: 10, font: regular, maxWidth: 520 });
    page.drawText(`Emitido em ${this.dateText(snapshot.issuedAt)}`, { x: 75, y: 62, size: 10, font: regular });
    page.drawText("Nome impresso; não representa assinatura digital.", { x: 75, y: 43, size: 8, font: regular });
    page.drawImage(qr, { x: 650, y: 67, width: 120, height: 120 });
    page.drawText("Verifique a autenticidade", { x: 638, y: 52, size: 9, font: regular });
    page.drawText(`Código: ${new URL(verificationUrl).pathname.split("/").at(-1) ?? ""}`, { x: 610, y: 35, size: 8, font: regular, maxWidth: 205 });
    return Buffer.from(await document.save({ useObjectStreams: true }));
  }

  private wrap(value: string, font: Awaited<ReturnType<PDFDocument["embedFont"]>>, size: number, maxWidth: number) {
    const lines: string[] = [];
    for (const paragraph of value.split(/\r?\n/)) {
      let line = "";
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const next = line ? `${line} ${word}` : word;
        if (line && font.widthOfTextAtSize(next, size) > maxWidth) { lines.push(line); line = word; } else line = next;
      }
      lines.push(line);
    }
    if (lines.length > 8) throw new BadRequestException("O texto do certificado excede o espaço disponível no PDF.");
    return lines;
  }

  private dateText(value: string) { return new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(new Date(value)); }
  private async audit(tx: MartialTransaction, org: string, id: string, actor: string, action: string, revision: number, details: Record<string, unknown>) {
    await tx.execute(sql`INSERT INTO platform.school_certificate_events(organization_id,certificate_id,actor_id,action,revision,details)
      VALUES(${org},${id},${actor},${action},${revision},${JSON.stringify(details)}::jsonb)`);
  }
}
