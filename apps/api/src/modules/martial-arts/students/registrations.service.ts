import { ConflictException, HttpException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { sql } from "@platform/database";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { authSecret } from "../../../core/auth/auth.service.js";
import { DatabaseService } from "../../../core/database/database.service.js";
import type { MartialTransaction } from "../database-types.js";
import { Students } from "./service.js";
import { StudentImports } from "./imports.service.js";
import { Enrollments } from "../enrollments/service.js";
import { agreementInput } from "../enrollments/contracts.js";
import type {
  approveRegistrationRequest,
  anonymizeRegistrationRequests,
  batchApproveRegistrationRequests,
  createRegistrationCampaign,
  publicRegistrationSubmission,
  registrationRequestList,
  updateRegistrationRequest,
} from "./registrations.contracts.js";
import type { z } from "zod";

type CreateCampaign = z.infer<typeof createRegistrationCampaign>;
type PublicSubmission = z.infer<typeof publicRegistrationSubmission>;
type RequestList = z.infer<typeof registrationRequestList>;
type RequestUpdate = z.infer<typeof updateRegistrationRequest>;
type Approval = z.infer<typeof approveRegistrationRequest>;
type BatchApproval = z.infer<typeof batchApproveRegistrationRequests>;
type Retention = z.infer<typeof anonymizeRegistrationRequests>;

const publicFailure = { accepted: true } as const;

@Injectable()
export class StudentRegistrations {
  constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(Students) private readonly students: Students,
    @Inject(StudentImports) private readonly imports: StudentImports,
    @Inject(Enrollments) private readonly enrollments: Enrollments,
  ) {}

  private get db() { return this.database.connections.martialArts.db; }

  async createCampaign(org: string, actor: string, input: CreateCampaign) {
    const token = randomBytes(32).toString("base64url");
    const digest = tokenDigest(token);
    return this.db.transaction(async (tx) => {
      if (!(await this.officialModalities(org, tx)).length) throw new ConflictException("Cadastre ou ative as modalidades oficiais antes de criar uma campanha.");
      const { rows: [dateCheck] } = await tx.execute(sql`
        SELECT ${input.expiresOn}::date >= (now() AT TIME ZONE 'America/Sao_Paulo')::date AS valid
      `);
      if (!dateCheck?.valid) throw new ConflictException("A data de encerramento precisa ser hoje ou futura.");
      const { rows: [campaign] } = await tx.execute(sql`
        INSERT INTO platform.student_registration_campaigns (organization_id,name,expires_on,maximum_submissions,token_digest,created_by)
        VALUES (${org},${input.name},${input.expiresOn},${input.maximumSubmissions},${digest},${actor})
        RETURNING id,name,expires_on AS "expiresOn",maximum_submissions AS "maximumSubmissions",submission_count AS "submissionCount",
          revision,created_at AS "createdAt",closed_at AS "closedAt",revoked_at AS "revokedAt"
      `);
      await tx.execute(sql`INSERT INTO platform.student_registration_campaign_events (organization_id,campaign_id,actor_id,event_type,revision) VALUES (${org},${campaign.id},${actor},'created',1)`);
      return { campaign: { ...campaign, state: "open" }, registrationUrl: this.registrationUrl(token) };
    });
  }

  async campaigns(org: string) {
    const { rows } = await this.db.execute(sql`
      SELECT c.id,c.name,c.expires_on AS "expiresOn",c.maximum_submissions AS "maximumSubmissions",
        c.submission_count AS "submissionCount",c.revision,c.created_at AS "createdAt",c.closed_at AS "closedAt",c.revoked_at AS "revokedAt",
        CASE WHEN c.revoked_at IS NOT NULL THEN 'revoked' WHEN c.closed_at IS NOT NULL THEN 'closed'
          WHEN (now() AT TIME ZONE 'America/Sao_Paulo')::date > c.expires_on THEN 'expired'
          WHEN c.submission_count >= c.maximum_submissions THEN 'full' ELSE 'open' END AS state
      FROM platform.student_registration_campaigns c WHERE c.organization_id=${org}
      ORDER BY c.created_at DESC,c.id DESC LIMIT 100
    `);
    return { items: rows };
  }

  async rotateLink(org: string, actor: string, campaignId: string) {
    const token = randomBytes(32).toString("base64url");
    return this.db.transaction(async (tx) => {
      const { rows: [campaign] } = await tx.execute(sql`
        SELECT revision,expires_on AS "expiresOn",maximum_submissions AS "maximumSubmissions",submission_count AS "submissionCount",
          closed_at AS "closedAt",revoked_at AS "revokedAt"
        FROM platform.student_registration_campaigns WHERE organization_id=${org} AND id=${campaignId} FOR UPDATE
      `);
      if (!campaign) throw new NotFoundException("Campanha não encontrada.");
      if (!isCampaignOpen(campaign)) throw new ConflictException("Somente campanhas abertas podem gerar um novo link.");
      const revision = Number(campaign.revision) + 1;
      await tx.execute(sql`UPDATE platform.student_registration_campaigns SET token_digest=${tokenDigest(token)},revision=${revision},updated_at=now() WHERE organization_id=${org} AND id=${campaignId}`);
      await tx.execute(sql`INSERT INTO platform.student_registration_campaign_events (organization_id,campaign_id,actor_id,event_type,revision) VALUES (${org},${campaignId},${actor},'link_rotated',${revision})`);
      return { registrationUrl: this.registrationUrl(token), revision };
    });
  }

  async changeCampaignState(org: string, actor: string, campaignId: string, action: "close" | "revoke") {
    return this.db.transaction(async (tx) => {
      const { rows: [campaign] } = await tx.execute(sql`SELECT revision,closed_at AS "closedAt",revoked_at AS "revokedAt" FROM platform.student_registration_campaigns WHERE organization_id=${org} AND id=${campaignId} FOR UPDATE`);
      if (!campaign) throw new NotFoundException("Campanha não encontrada.");
      if (campaign.closedAt || campaign.revokedAt) throw new ConflictException("A campanha já foi encerrada.");
      const revision = Number(campaign.revision) + 1;
      if (action === "close") await tx.execute(sql`UPDATE platform.student_registration_campaigns SET closed_at=now(),revision=${revision},updated_at=now() WHERE organization_id=${org} AND id=${campaignId}`);
      else await tx.execute(sql`UPDATE platform.student_registration_campaigns SET revoked_at=now(),revision=${revision},updated_at=now() WHERE organization_id=${org} AND id=${campaignId}`);
      await tx.execute(sql`INSERT INTO platform.student_registration_campaign_events (organization_id,campaign_id,actor_id,event_type,revision) VALUES (${org},${campaignId},${actor},${action === "close" ? "closed" : "revoked"},${revision})`);
      return { id: campaignId, state: action === "close" ? "closed" : "revoked", revision };
    });
  }

  async publicCampaign(token: string) {
    const digest = tokenDigest(token);
    const { rows: [campaign] } = await this.db.execute(sql`
      SELECT organization_id AS "organizationId",id,name,expires_on AS "expiresOn",maximum_submissions AS "maximumSubmissions",
        submission_count AS "submissionCount",closed_at AS "closedAt",revoked_at AS "revokedAt"
      FROM platform.student_registration_campaigns WHERE token_digest=${digest}
    `);
    if (!campaign || !isCampaignOpen(campaign)) return { available: false };
    const modalities = await this.officialModalities(String(campaign.organizationId));
    if (!modalities.length) return { available: false };
    const options = await this.enrollments.agreementOptions(String(campaign.organizationId), null);
    const allowedIds = new Set(modalities.map((item) => item.id));
    const plans = options.plans.filter((plan) => Array.isArray(plan.modalities) && plan.modalities.every((item: { disciplineId: string }) => allowedIds.has(item.disciplineId)));
    return { available: true, campaign: { name: campaign.name }, modalities: modalities.map(({ slug, name }) => ({ slug, name })), plans, slots: options.slots.filter((slot) => allowedIds.has(String(slot.disciplineId))) };
  }

  async submitPublic(input: PublicSubmission) {
    if (input.honeypot) return publicFailure;
    const digest = tokenDigest(input.token);
    return this.db.transaction(async (tx) => {
      const { rows: [campaign] } = await tx.execute(sql`
        SELECT organization_id AS "organizationId",id,name,expires_on AS "expiresOn",maximum_submissions AS "maximumSubmissions",
          submission_count AS "submissionCount",closed_at AS "closedAt",revoked_at AS "revokedAt"
        FROM platform.student_registration_campaigns WHERE token_digest=${digest} FOR UPDATE
      `);
      if (!campaign || !isCampaignOpen(campaign)) return publicFailure;
      const org = String(campaign.organizationId);
      const campaignId = String(campaign.id);
      const { rows: [existing] } = await tx.execute(sql`SELECT id FROM platform.student_registration_requests WHERE organization_id=${org} AND campaign_id=${campaignId} AND submission_key=${input.submissionKey}`);
      if (existing) return publicFailure;

      const contactHash = createHmac("sha256", authSecret()).update(`${org}:${campaignId}:${input.phone}`).digest("hex");
      await tx.execute(sql`DELETE FROM platform.student_registration_rate_limits WHERE organization_id=${org} AND campaign_id=${campaignId} AND window_started < now() - interval '1 day'`);
      const { rows: [limit] } = await tx.execute(sql`
        INSERT INTO platform.student_registration_rate_limits (organization_id,campaign_id,contact_hash,window_started,attempts)
        VALUES (${org},${campaignId},${contactHash},now(),1)
        ON CONFLICT (organization_id,campaign_id,contact_hash) DO UPDATE SET
          attempts=CASE WHEN platform.student_registration_rate_limits.window_started < now() - interval '1 hour' THEN 1 ELSE platform.student_registration_rate_limits.attempts+1 END,
          window_started=CASE WHEN platform.student_registration_rate_limits.window_started < now() - interval '1 hour' THEN now() ELSE platform.student_registration_rate_limits.window_started END
        RETURNING attempts
      `);
      if (Number(limit.attempts) > 5) return publicFailure;

      const modalities = await this.officialModalities(org, tx);
      const bySlug = new Map(modalities.map((item) => [item.slug, item]));
      const selected = input.modalities.map((item) => ({ ...item, discipline: bySlug.get(item.slug) }));
      if (!selected.length || selected.some((item) => !item.discipline)) return publicFailure;
      const { rows: [age] } = await tx.execute(sql`
        SELECT ${input.dateOfBirth}::date > ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date AS minor
      `);
      if (age.minor && (!input.guardianName || !input.guardianPhone)) return publicFailure;

      const agreement = input.requestedAgreement
        ? await this.snapshotAgreement(tx, org, input.dateOfBirth, selected.map((item) => item.discipline!.id), input.requestedAgreement)
        : null;

      const { rows: [request] } = await tx.execute(sql`
        INSERT INTO platform.student_registration_requests (
          organization_id,campaign_id,submission_key,full_name,date_of_birth,phone,email,approximate_start_date,
          guardian_name,guardian_phone,guardian_email,requested_agreement
        ) VALUES (
          ${org},${campaignId},${input.submissionKey},${input.fullName},${input.dateOfBirth},${input.phone},${input.email},${input.approximateStartDate},
          ${input.guardianName},${input.guardianPhone},${input.guardianEmail},${agreement ? JSON.stringify(agreement) : null}::jsonb
        ) RETURNING id,revision
      `);
      for (const item of selected) {
        await tx.execute(sql`INSERT INTO platform.student_registration_request_modalities (organization_id,request_id,discipline_id,declared_graduation) VALUES (${org},${request.id},${item.discipline!.id},${item.declaredGraduation})`);
      }
      await tx.execute(sql`UPDATE platform.student_registration_campaigns SET submission_count=submission_count+1,updated_at=now() WHERE organization_id=${org} AND id=${campaignId}`);
      await tx.execute(sql`INSERT INTO platform.student_registration_events (organization_id,request_id,event_type,revision) VALUES (${org},${request.id},'submitted',${request.revision})`);
      return publicFailure;
    });
  }

  async requests(org: string, query: RequestList) {
    const pattern = `%${(query.search ?? "").replace(/[\\%_]/g, "\\$&")}%`;
    const { rows } = await this.db.execute(sql`
      SELECT r.id,r.campaign_id AS "campaignId",c.name AS "campaignName",r.full_name AS "fullName",r.date_of_birth AS "dateOfBirth",
        r.phone,r.email,r.status,r.revision,r.reviewed_at AS "reviewedAt",r.identity_verified_at AS "identityVerifiedAt",
        r.student_id AS "studentId",r.created_at AS "createdAt",r.anonymized_at AS "anonymizedAt",(r.requested_agreement IS NOT NULL) AS "hasRequestedAgreement"
      FROM platform.student_registration_requests r JOIN platform.student_registration_campaigns c
        ON c.organization_id=r.organization_id AND c.id=r.campaign_id
      WHERE r.organization_id=${org} AND (${query.status ?? null}::text IS NULL OR r.status=${query.status ?? null})
        AND (${query.campaignId ?? null}::uuid IS NULL OR r.campaign_id=${query.campaignId ?? null})
        AND (${!query.search} OR COALESCE(r.full_name,'') ILIKE ${pattern} ESCAPE '\\' OR COALESCE(r.email,'') ILIKE ${pattern} ESCAPE '\\' OR COALESCE(r.phone,'') ILIKE ${pattern} ESCAPE '\\')
      ORDER BY r.created_at DESC,r.id DESC LIMIT 21 OFFSET ${(query.page - 1) * 20}
    `);
    const items = rows.slice(0, 20);
    for (const item of items) (item as Record<string, unknown>).modalities = item.anonymizedAt ? [] : await this.requestModalities(org, String(item.id));
    return { items, hasNext: rows.length > 20, page: query.page };
  }

  async requestDetail(org: string, id: string) {
    const { rows: [request] } = await this.db.execute(sql`
      SELECT r.id,r.campaign_id AS "campaignId",c.name AS "campaignName",r.full_name AS "fullName",r.date_of_birth AS "dateOfBirth",
        r.phone,r.email,r.approximate_start_date AS "approximateStartDate",r.guardian_name AS "guardianName",r.guardian_phone AS "guardianPhone",
        r.guardian_email AS "guardianEmail",r.status,r.revision,r.reviewed_at AS "reviewedAt",r.identity_verified_at AS "identityVerifiedAt",
        r.student_id AS "studentId",r.created_at AS "createdAt",r.anonymized_at AS "anonymizedAt",r.requested_agreement AS "requestedAgreement"
      FROM platform.student_registration_requests r JOIN platform.student_registration_campaigns c
        ON c.organization_id=r.organization_id AND c.id=r.campaign_id
      WHERE r.organization_id=${org} AND r.id=${id}
    `);
    if (!request) throw new NotFoundException("Solicitação não encontrada.");
    const modalities = request.anonymizedAt ? [] : await this.requestModalities(org, id);
    const duplicateInput = request.anonymizedAt ? null : await this.duplicateInput(org, request);
    const candidates = duplicateInput ? await this.imports.findRegistrationCandidates(org, duplicateInput) : [];
    return { ...request, modalities, candidates };
  }

  async updateRequest(org: string, id: string, actor: string, input: RequestUpdate) {
    return this.db.transaction(async (tx) => {
      const { rows: [current] } = await tx.execute(sql`SELECT status,revision FROM platform.student_registration_requests WHERE organization_id=${org} AND id=${id} FOR UPDATE`);
      if (!current) throw new NotFoundException("Solicitação não encontrada.");
      if (current.status !== "pending") throw new ConflictException("Somente solicitações pendentes podem ser revisadas.");
      if (Number(current.revision) !== input.revision) throw new ConflictException("Solicitação alterada. Atualize e tente novamente.");
      const modalities = await this.officialModalities(org, tx);
      const bySlug = new Map(modalities.map((item) => [item.slug, item]));
      const selected = input.modalities.map((item) => ({ ...item, discipline: bySlug.get(item.slug) }));
      if (selected.some((item) => !item.discipline)) throw new ConflictException("Selecione somente modalidades oficiais ativas.");
      const { rows: [age] } = await tx.execute(sql`SELECT ${input.dateOfBirth}::date > ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date AS minor`);
      if (age.minor && (!input.guardianName || !input.guardianPhone)) throw new ConflictException("Para menores de 18 anos, informe nome e WhatsApp do responsável.");
      const { rows: [saved] } = await tx.execute(sql`
        UPDATE platform.student_registration_requests SET full_name=${input.fullName},date_of_birth=${input.dateOfBirth},phone=${input.phone},email=${input.email},
          approximate_start_date=${input.approximateStartDate},guardian_name=${input.guardianName},guardian_phone=${input.guardianPhone},guardian_email=${input.guardianEmail},
          reviewed_at=now(),reviewed_by=${actor},identity_verified_at=${input.identityVerified ? sql`now()` : null},
          identity_verified_by=${input.identityVerified ? actor : null},revision=revision+1,updated_at=now()
        WHERE organization_id=${org} AND id=${id} AND revision=${input.revision} RETURNING revision
      `);
      if (!saved) throw new ConflictException("Solicitação alterada. Atualize e tente novamente.");
      await tx.execute(sql`DELETE FROM platform.student_registration_request_modalities WHERE organization_id=${org} AND request_id=${id}`);
      for (const item of selected) await tx.execute(sql`INSERT INTO platform.student_registration_request_modalities (organization_id,request_id,discipline_id,declared_graduation) VALUES (${org},${id},${item.discipline!.id},${item.declaredGraduation})`);
      await this.recordRequestEvent(tx, org, id, actor, "corrected", Number(saved.revision));
      await this.recordRequestEvent(tx, org, id, actor, "reviewed", Number(saved.revision));
      return { revision: saved.revision, reviewedAt: new Date().toISOString(), identityVerifiedAt: input.identityVerified ? new Date().toISOString() : null };
    });
  }

  async approve(org: string, id: string, actor: string, input: Approval) {
    return this.db.transaction(async (tx) => this.approveInTransaction(tx, org, id, actor, input));
  }

  async approveBatch(org: string, actor: string, input: BatchApproval) {
    const results = [];
    for (const item of input.requests) {
      try {
        const result = await this.approve(org, item.id, actor, { revision: item.revision, existingStudentId: null, agreement: null, confirmChangedTerms: false });
        results.push({ id: item.id, ...result, issue: null });
      } catch (error) {
        results.push({ id: item.id, studentId: null, created: false, issue: error instanceof HttpException ? safeIssue(error.message) : "Não foi possível aprovar esta solicitação." });
      }
    }
    return { results, approved: results.filter((result) => !result.issue).length };
  }

  async reject(org: string, id: string, actor: string, revision: number) {
    return this.db.transaction(async (tx) => {
      const { rows: [current] } = await tx.execute(sql`SELECT status,revision FROM platform.student_registration_requests WHERE organization_id=${org} AND id=${id} FOR UPDATE`);
      if (!current) throw new NotFoundException("Solicitação não encontrada.");
      if (current.status !== "pending" || Number(current.revision) !== revision) throw new ConflictException("Solicitação ausente, decidida ou alterada. Atualize e tente novamente.");
      const nextRevision = Number(current.revision) + 1;
      await tx.execute(sql`UPDATE platform.student_registration_requests SET status='rejected',decision_at=now(),decision_by=${actor},revision=${nextRevision},updated_at=now() WHERE organization_id=${org} AND id=${id}`);
      await this.recordRequestEvent(tx, org, id, actor, "rejected", nextRevision);
      return { id, status: "rejected", revision: nextRevision };
    });
  }

  async anonymizeExpiredAndRejected(org: string, actor: string, input: Retention) {
    return this.db.transaction(async (tx) => {
      const { rows: [cutoff] } = await tx.execute(sql`SELECT ${input.before}::date <= (now() AT TIME ZONE 'America/Sao_Paulo')::date AS valid`);
      if (!cutoff?.valid) throw new ConflictException("A data de corte não pode estar no futuro.");
      const { rows: eligible } = await tx.execute(sql`
        SELECT r.id,r.revision FROM platform.student_registration_requests r
        JOIN platform.student_registration_campaigns c ON c.organization_id=r.organization_id AND c.id=r.campaign_id
        WHERE r.organization_id=${org} AND r.anonymized_at IS NULL AND r.status <> 'approved'
          AND r.created_at < ${input.before}::date
          AND (r.status='rejected' OR ((now() AT TIME ZONE 'America/Sao_Paulo')::date > c.expires_on AND r.status='pending'))
        ORDER BY r.created_at,r.id LIMIT 5000 FOR UPDATE OF r
      `);
      for (const item of eligible) {
        const revision = Number(item.revision) + 1;
        await tx.execute(sql`DELETE FROM platform.student_registration_request_modalities WHERE organization_id=${org} AND request_id=${item.id}`);
        await tx.execute(sql`
          UPDATE platform.student_registration_requests SET full_name=NULL,date_of_birth=NULL,phone=NULL,email=NULL,approximate_start_date=NULL,
            guardian_name=NULL,guardian_phone=NULL,guardian_email=NULL,requested_agreement=NULL,status='rejected',decision_at=COALESCE(decision_at,now()),
            decision_by=COALESCE(decision_by,${actor}),anonymized_at=now(),anonymized_by=${actor},revision=${revision},updated_at=now()
          WHERE organization_id=${org} AND id=${item.id}
        `);
        await this.recordRequestEvent(tx, org, String(item.id), actor, "retention_anonymized", revision);
      }
      return { anonymized: eligible.length, cutoffDate: input.before, limit: 5000 };
    });
  }

  private async approveInTransaction(tx: MartialTransaction, org: string, id: string, actor: string, input: Approval) {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org}, 1507))`);
    const { rows: [request] } = await tx.execute(sql`
      SELECT full_name AS "fullName",date_of_birth AS "dateOfBirth",phone,email,status,revision,reviewed_at AS "reviewedAt",
        identity_verified_at AS "identityVerifiedAt",student_id AS "studentId",requested_agreement AS "requestedAgreement"
      FROM platform.student_registration_requests WHERE organization_id=${org} AND id=${id} FOR UPDATE
    `);
    if (!request) throw new NotFoundException("Solicitação não encontrada.");
    if (request.status === "approved" && request.studentId) return { studentId: request.studentId, created: false };
    if (request.status !== "pending" || Number(request.revision) !== input.revision) throw new ConflictException("Solicitação ausente, decidida ou alterada. Atualize e tente novamente.");
    if (request.requestedAgreement && !input.agreement) throw new ConflictException("A proposta de plano precisa de revisão e confirmação individual antes da aprovação.");
    if (!request.requestedAgreement && input.agreement) throw new ConflictException("Esta solicitação não contém uma proposta de plano.");
    if (input.agreement && request.requestedAgreement) {
      const original = request.requestedAgreement as { planId: string; planRevision: number; priceCents: string };
      if ((original.planId !== input.agreement.planId || original.planRevision !== input.agreement.planRevision || BigInt(original.priceCents) !== BigInt(input.agreement.agreedCents)) && !input.confirmChangedTerms) {
        throw new ConflictException("Os termos comerciais mudaram. Confirme explicitamente a alteração antes de aprovar.");
      }
    }
    if (!request.reviewedAt || !request.identityVerifiedAt) throw new ConflictException("Revise os dados e confirme a identidade antes de aprovar.");
    const identity = await this.duplicateInput(org, request, tx);
    const candidates = await this.imports.findRegistrationCandidates(org, identity, tx);
    let studentId: string;
    let linkedExisting = false;
    if (input.existingStudentId) {
      if (!candidates.some((candidate) => candidate.id === input.existingStudentId)) throw new ConflictException("O aluno selecionado não corresponde à solicitação atual.");
      studentId = input.existingStudentId;
      linkedExisting = true;
    } else {
      if (candidates.length) throw new ConflictException("Há aluno(s) possivelmente correspondente(s). Revise os dados ou vincule explicitamente um cadastro existente.");
      const { rows: [age] } = await tx.execute(sql`SELECT ${request.dateOfBirth}::date > ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date AS minor`);
      const created = await this.students.saveInTransaction(tx, org, null, actor, {
        revision: 0,
        fullName: String(request.fullName),
        preferredName: null,
        dateOfBirth: String(request.dateOfBirth).slice(0, 10),
        phone: age.minor ? null : String(request.phone),
        email: age.minor ? null : (request.email as string | null),
        address: null,
        externalStudentIdentifier: null,
        enrollmentDate: null,
        status: "active",
      });
      studentId = created.id;
    }
    if (input.agreement) {
      const agreement = agreementInput.safeParse({ ...input.agreement, studentId });
      if (!agreement.success) throw new ConflictException("Revise as matrículas e os horários escolhidos para o contrato.");
      await this.enrollments.createAgreementInTransaction(tx, org, actor, agreement.data);
    }
    const nextRevision = Number(request.revision) + 1;
    await tx.execute(sql`UPDATE platform.student_registration_requests SET status='approved',student_id=${studentId},decision_at=now(),decision_by=${actor},revision=${nextRevision},updated_at=now() WHERE organization_id=${org} AND id=${id}`);
    await this.recordRequestEvent(tx, org, id, actor, linkedExisting ? "linked_existing" : "approved", nextRevision);
    return { studentId, created: !linkedExisting };
  }

  private async officialModalities(org: string, tx: MartialTransaction | undefined = undefined) {
    const query = tx ?? this.db;
    return (await query.execute(sql`
      SELECT d.id,d.slug,d.name FROM platform.disciplines d
      WHERE d.organization_id=${org} AND d.active AND d.slug IN ('krav-maga-bukan','shen-zhen-tao')
        AND (NOT EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id)
          OR EXISTS (SELECT 1 FROM platform.fixed_modalities f WHERE f.organization_id=d.organization_id AND f.discipline_id=d.id AND f.slug=d.slug))
      ORDER BY d.display_order,d.name,d.id LIMIT 2
    `)).rows as Array<{ id: string; slug: string; name: string }>;
  }

  private async snapshotAgreement(tx: MartialTransaction, org: string, birthDate: string, interestIds: string[], input: NonNullable<PublicSubmission["requestedAgreement"]>) {
    const { rows: [plan] } = await tx.execute<{ id: string; name: string; revision: number; priceCents: string; audience: string; age: number }>(sql`
      SELECT id,name,revision,price_cents::text AS "priceCents",target_audience AS audience,
        extract(year FROM age((now() AT TIME ZONE 'America/Sao_Paulo')::date,${birthDate}::date))::int AS age
      FROM platform.financial_plans WHERE organization_id=${org} AND id=${input.planId}
        AND active AND available_for_enrollment AND archived_at IS NULL FOR SHARE
    `);
    if (!plan || Number(plan.revision) !== input.planRevision) throw new ConflictException("O plano mudou ou está indisponível. Atualize a página.");
    if ((plan.audience === "adult" && plan.age < 18) || (plan.audience === "children" && plan.age >= 18)) throw new ConflictException("O plano selecionado não é destinado à idade informada.");
    const { rows: modalities } = await tx.execute<{ disciplineId: string; name: string; weeklyLessons: number }>(sql`
      SELECT f.discipline_id AS "disciplineId",d.name,f.weekly_lessons AS "weeklyLessons"
      FROM platform.financial_plan_disciplines f JOIN platform.disciplines d ON d.organization_id=f.organization_id AND d.id=f.discipline_id
      WHERE f.organization_id=${org} AND f.plan_id=${input.planId} AND d.active ORDER BY d.name FOR SHARE OF f,d
    `);
    if (!modalities.length || modalities.length !== input.modalities.length || modalities.some((item) => !interestIds.includes(item.disciplineId) || !Number.isInteger(item.weeklyLessons) || item.weeklyLessons < 1 || !input.modalities.some((selected) => selected.disciplineId === item.disciplineId && selected.slots.length === item.weeklyLessons))) {
      throw new ConflictException("As modalidades ou quantidades de horários não correspondem ao plano selecionado.");
    }
    const ids = input.modalities.flatMap((item) => item.slots.map((slot) => slot.weeklySessionId));
    const { rows: slots } = await tx.execute<{ weeklySessionId: string; classRevision: number; disciplineId: string; className: string; weekday: number; startsAt: string; endsAt: string; minAge: number | null; maxAge: number | null }>(sql`
      SELECT w.id AS "weeklySessionId",c.revision AS "classRevision",c.discipline_id AS "disciplineId",c.name AS "className",w.weekday,
        to_char(w.starts_at,'HH24:MI') AS "startsAt",to_char(w.ends_at,'HH24:MI') AS "endsAt",c.min_age AS "minAge",c.max_age AS "maxAge"
      FROM platform.class_weekly_sessions w JOIN platform.classes c ON c.organization_id=w.organization_id AND c.id=w.class_id
      WHERE w.organization_id=${org} AND w.id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)}) AND c.active FOR SHARE OF w,c
    `);
    if (slots.length !== ids.length || slots.some((slot) => {
      const selected = input.modalities.find((item) => item.disciplineId === slot.disciplineId)?.slots.find((item) => item.weeklySessionId === slot.weeklySessionId);
      return !selected || selected.classRevision !== Number(slot.classRevision) || (slot.minAge !== null && plan.age < slot.minAge) || (slot.maxAge !== null && plan.age > slot.maxAge);
    })) throw new ConflictException("Um horário está indisponível ou não atende à idade informada. Atualize a página.");
    for (let i = 0; i < slots.length; i++) for (let j = i + 1; j < slots.length; j++) {
      if (slots[i].weekday === slots[j].weekday && slots[i].startsAt < slots[j].endsAt && slots[j].startsAt < slots[i].endsAt) throw new ConflictException("Os horários selecionados se sobrepõem.");
    }
    return { planId: plan.id, planName: plan.name, planRevision: plan.revision, priceCents: plan.priceCents, audience: plan.audience, modalities, slots };
  }

  private async requestModalities(org: string, id: string) {
    return (await this.db.execute(sql`
      SELECT d.id AS "disciplineId",d.slug,d.name,m.declared_graduation AS "declaredGraduation"
      FROM platform.student_registration_request_modalities m JOIN platform.disciplines d
        ON d.organization_id=m.organization_id AND d.id=m.discipline_id
      WHERE m.organization_id=${org} AND m.request_id=${id} ORDER BY d.display_order,d.name,d.id
    `)).rows;
  }

  private async duplicateInput(org: string, request: Record<string, unknown>, tx?: MartialTransaction) {
    const query = tx ?? this.db;
    const { rows: [age] } = await query.execute(sql`SELECT ${String(request.dateOfBirth)}::date > ((now() AT TIME ZONE 'America/Sao_Paulo')::date - interval '18 years')::date AS minor`);
    return {
      fullName: String(request.fullName),
      dateOfBirth: String(request.dateOfBirth).slice(0, 10),
      phone: age.minor ? null : request.phone as string | null,
      email: age.minor ? null : request.email as string | null,
    };
  }

  private async recordRequestEvent(tx: MartialTransaction, org: string, id: string, actor: string, event: "reviewed" | "corrected" | "approved" | "linked_existing" | "rejected" | "retention_anonymized", revision: number) {
    await tx.execute(sql`INSERT INTO platform.student_registration_events (organization_id,request_id,actor_id,event_type,revision) VALUES (${org},${id},${actor},${event},${revision})`);
  }

  private registrationUrl(token: string) {
    const configured = process.env.MARTIAL_ARTS_PUBLIC_ORIGIN || process.env.MARTIAL_ARTS_APP_ORIGIN;
    if (!configured) throw new ConflictException("Configure a origem pública de Artes Marciais para gerar links de inscrição.");
    const origin = new URL(configured);
    if (!["http:", "https:"].includes(origin.protocol) || origin.username || origin.password || origin.search || origin.hash || (origin.pathname !== "/" && origin.pathname !== "")) {
      throw new ConflictException("A origem pública de Artes Marciais está inválida.");
    }
    return new URL(`/inscricao/#${token}`, origin).toString();
  }
}

function tokenDigest(token: string) { return createHash("sha256").update(token).digest("hex"); }
function isCampaignOpen(campaign: Record<string, unknown>) {
  if (campaign.closedAt || campaign.revokedAt) return false;
  const localToday = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const expiresOn = String(campaign.expiresOn).slice(0, 10);
  return localToday <= expiresOn && Number(campaign.submissionCount) < Number(campaign.maximumSubmissions);
}
function safeIssue(message: string) {
  const allowed = new Set([
    "Solicitação ausente, decidida ou alterada. Atualize e tente novamente.",
    "Revise os dados e confirme a identidade antes de aprovar.",
    "Há aluno(s) possivelmente correspondente(s). Revise os dados ou vincule explicitamente um cadastro existente.",
    "O aluno selecionado não corresponde à solicitação atual.",
  ]);
  return allowed.has(message) ? message : "Não foi possível aprovar esta solicitação.";
}
