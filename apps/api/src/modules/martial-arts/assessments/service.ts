import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { sql } from '@platform/database';
import type { z } from 'zod';
import { DatabaseService } from '../../../core/database/database.service.js';
import { submissionInput, templateInput, validateAnswers } from './contracts.js';
import { assessmentToken, decryptAssessment, encryptAssessment, hashAssessmentToken, requireAssessmentKey } from './crypto.js';

type Template = z.infer<typeof templateInput>;
type Submission = z.infer<typeof submissionInput>;

@Injectable()
export class Assessments {
  constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}
  private get db() { return this.database.connections.martialArts.db; }

  async template(org: string) {
    const { rows: [template] } = await this.db.execute(sql`
      SELECT current.revision, current.public_enabled AS "publicEnabled", current.policy_approved_at IS NOT NULL AS "policyApproved", current.version,
        t.questions, t.privacy_notice AS "privacyNotice", t.retention_days AS "retentionDays"
      FROM platform.assessment_settings current
      JOIN platform.assessment_templates t ON t.organization_id=current.organization_id AND t.version=current.version
      WHERE current.organization_id=${org}
    `);
    return template ?? null;
  }

  async saveTemplate(org: string, actor: string, input: Template) {
    return this.db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${org}, 131300))`);
      const { rows: [current] } = await tx.execute<{ version: number; revision: number }>(sql`
        SELECT version,revision FROM platform.assessment_settings WHERE organization_id=${org} FOR UPDATE
      `);
      if ((current?.revision ?? 0) !== input.revision) throw new ConflictException('Questionário alterado. Recarregue a página.');
      const version = (current?.version ?? 0) + 1;
      await tx.execute(sql`
        INSERT INTO platform.assessment_templates (organization_id,version,questions,privacy_notice,retention_days,actor_id)
        VALUES (${org},${version},${JSON.stringify(input.questions)}::jsonb,${input.privacyNotice},${input.retentionDays},${actor})
      `);
      await tx.execute(sql`
        INSERT INTO platform.assessment_settings (organization_id,version) VALUES (${org},${version})
        ON CONFLICT (organization_id) DO UPDATE SET version=excluded.version,public_enabled=false,
          policy_approved_at=NULL,policy_approved_by=NULL,revision=platform.assessment_settings.revision+1
      `);
      return { version, revision: input.revision + 1 };
    });
  }

  async setPublic(org: string, actor: string, revision: number, enabled: boolean, policyApproved: boolean) {
    if (enabled || policyApproved) requireAssessmentKey();
    const { rows: [updated] } = await this.db.execute(sql`
      UPDATE platform.assessment_settings SET public_enabled=${enabled},
        policy_approved_at=CASE WHEN ${policyApproved} THEN now() ELSE policy_approved_at END,
        policy_approved_by=CASE WHEN ${policyApproved} THEN ${actor}::uuid ELSE policy_approved_by END,revision=revision+1
      WHERE organization_id=${org} AND revision=${revision}
        AND (NOT ${enabled} OR ${policyApproved} OR policy_approved_at IS NOT NULL) RETURNING revision
    `);
    if (!updated) throw new ConflictException('Confira a aprovação da política e a versão atual do questionário.');
    return updated;
  }

  async issue(org: string, inquiryId: string, actor: string) {
    requireAssessmentKey();
    return this.db.transaction(async tx => {
      const { rows: [inquiry] } = await tx.execute(sql`
        SELECT id FROM platform.experimental_inquiries WHERE organization_id=${org} AND id=${inquiryId}
          AND status IN ('scheduled','attended','converted') FOR UPDATE
      `);
      if (!inquiry) throw new ConflictException('Confirme a aula antes de solicitar a avaliação.');
      const { rows: [settings] } = await tx.execute(sql`
        SELECT version FROM platform.assessment_settings WHERE organization_id=${org} AND public_enabled FOR SHARE
      `);
      if (!settings) throw new ConflictException('Coleta pública desabilitada.');
      const { rows: revoked } = await tx.execute<{ id: string }>(sql`
        UPDATE platform.assessments SET token_hash=NULL WHERE organization_id=${org} AND inquiry_id=${inquiryId}
          AND token_hash IS NOT NULL RETURNING id
      `);
      for (const row of revoked) await tx.execute(sql`
        INSERT INTO platform.assessment_events (organization_id,assessment_id,actor_id,action)
        VALUES (${org},${row.id},${actor},'revoked')
      `);
      const token = assessmentToken();
      const { rows: [created] } = await tx.execute(sql`
        INSERT INTO platform.assessments (organization_id,inquiry_id,template_version,token_hash,expires_at)
        VALUES (${org},${inquiryId},${settings.version},${hashAssessmentToken(token)},now()+interval '7 days')
        RETURNING id,expires_at AS "expiresAt"
      `);
      await tx.execute(sql`
        INSERT INTO platform.assessment_events (organization_id,assessment_id,actor_id,action)
        VALUES (${org},${created.id},${actor},'issued')
      `);
      return { ...created, token };
    });
  }

  async recordManually(org: string, inquiryId: string, actor: string, input: Submission) {
    requireAssessmentKey();
    return this.db.transaction(async tx => {
      const { rows: [inquiry] } = await tx.execute<{ guardianRequired: boolean }>(sql`
        SELECT guardian_name IS NOT NULL AS "guardianRequired" FROM platform.experimental_inquiries
        WHERE organization_id=${org} AND id=${inquiryId} AND status IN ('scheduled','attended','converted') FOR UPDATE
      `);
      if (!inquiry) throw new ConflictException('Confirme a aula antes de registrar a avaliação.');
      if (inquiry.guardianRequired && input.respondent !== 'guardian') throw new BadRequestException('O responsável deve responder à avaliação.');
      const { rows: [template] } = await tx.execute<{ version: number; questions: Template['questions'] }>(sql`
        SELECT t.version,t.questions FROM platform.assessment_settings settings
        JOIN platform.assessment_templates t ON t.organization_id=settings.organization_id AND t.version=settings.version
        WHERE settings.organization_id=${org} AND settings.policy_approved_at IS NOT NULL FOR SHARE OF settings
      `);
      if (!template) throw new ConflictException('Política de avaliação ainda não aprovada.');
      let answers: ReturnType<typeof validateAnswers>;
      try { answers = validateAnswers(template.questions, input); }
      catch (error) { throw new BadRequestException(error instanceof Error ? error.message : 'Respostas inválidas.'); }
      const { rows: [created] } = await tx.execute<{ id: string }>(sql`
        INSERT INTO platform.assessments (organization_id,inquiry_id,template_version,expires_at)
        VALUES (${org},${inquiryId},${template.version},now()) RETURNING id
      `);
      const sealed = encryptAssessment({ answers, respondent: input.respondent, acknowledgedVersion: template.version },
        `${org}:${created.id}:answers`);
      await tx.execute(sql`
        UPDATE platform.assessments SET submitted_at=now(),answers_ciphertext=${sealed},needs_instructor_review=true
        WHERE organization_id=${org} AND id=${created.id}
      `);
      await tx.execute(sql`
        INSERT INTO platform.assessment_events (organization_id,assessment_id,actor_id,action)
        VALUES (${org},${created.id},${actor},'recorded_manually')
      `);
      return { id: created.id };
    });
  }

  async list(org: string, inquiryId: string) {
    const { rows } = await this.db.execute(sql`
      SELECT id,template_version AS "version",expires_at AS "expiresAt",submitted_at AS "submittedAt",
        reviewed_at AS "reviewedAt",erased_at AS "erasedAt",
        coalesce(token_hash IS NOT NULL AND expires_at>now(),false) AS "linkActive",
        needs_instructor_review AS "needsInstructorReview"
      FROM platform.assessments WHERE organization_id=${org} AND inquiry_id=${inquiryId}
      ORDER BY expires_at DESC,id LIMIT 50
    `);
    return rows;
  }

  async revoke(org: string, inquiryId: string, id: string, actor: string) {
    return this.db.transaction(async tx => {
      const { rows: [revoked] } = await tx.execute(sql`
        UPDATE platform.assessments SET token_hash=NULL
        WHERE organization_id=${org} AND inquiry_id=${inquiryId} AND id=${id} AND token_hash IS NOT NULL RETURNING id
      `);
      if (!revoked) throw new ConflictException('Link já encerrado ou indisponível.');
      await tx.execute(sql`
        INSERT INTO platform.assessment_events (organization_id,assessment_id,actor_id,action)
        VALUES (${org},${id},${actor},'revoked')
      `);
      return { revoked: true };
    });
  }

  async reviewDetail(org: string, inquiryId: string, id: string, actor: string) {
    return this.db.transaction(async tx => {
      const { rows: [record] } = await tx.execute<{ answers: string; precautions: string | null; questions: Template['questions'] }>(sql`
        SELECT a.answers_ciphertext AS answers,a.precautions_ciphertext AS precautions,t.questions
        FROM platform.assessments a
        JOIN platform.assessment_templates t ON t.organization_id=a.organization_id AND t.version=a.template_version
        WHERE a.organization_id=${org} AND a.inquiry_id=${inquiryId} AND a.id=${id}
          AND a.submitted_at IS NOT NULL AND a.erased_at IS NULL FOR SHARE OF a
      `);
      if (!record) throw new NotFoundException('Avaliação indisponível.');
      const answers = decryptAssessment(record.answers, `${org}:${id}:answers`);
      const precautions = record.precautions ? decryptAssessment(record.precautions, `${org}:${id}:precautions`) : null;
      await tx.execute(sql`
        INSERT INTO platform.assessment_events (organization_id,assessment_id,actor_id,action)
        VALUES (${org},${id},${actor},'read')
      `);
      return { questions: record.questions, answers, precautions };
    });
  }

  async review(org: string, inquiryId: string, id: string, actor: string, precautions: string, needsInstructorReview: boolean) {
    const sealed = precautions ? encryptAssessment(precautions, `${org}:${id}:precautions`) : null;
    return this.db.transaction(async tx => {
      const { rows: [reviewed] } = await tx.execute(sql`
        UPDATE platform.assessments SET precautions_ciphertext=${sealed}, reviewed_at=now(),
          needs_instructor_review=${needsInstructorReview}
        WHERE organization_id=${org} AND inquiry_id=${inquiryId} AND id=${id}
          AND submitted_at IS NOT NULL AND erased_at IS NULL RETURNING id
      `);
      if (!reviewed) throw new NotFoundException('Avaliação indisponível.');
      await tx.execute(sql`
        INSERT INTO platform.assessment_events (organization_id,assessment_id,actor_id,action)
        VALUES (${org},${id},${actor},'reviewed')
      `);
      return { reviewed: true };
    });
  }

  async assignedPrecautions(org: string, studentId: string, actor: string) {
    return this.db.transaction(async tx => {
      const { rows: [scope] } = await tx.execute(sql`
        SELECT 1 FROM platform.enrollments e
        JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.ended_at IS NULL
        JOIN platform.class_instructors ci ON ci.organization_id=ec.organization_id AND ci.class_id=ec.class_id
        JOIN platform.instructors i ON i.organization_id=ci.organization_id AND i.id=ci.instructor_id AND i.active
        WHERE e.organization_id=${org} AND e.student_id=${studentId} AND e.status='active' AND i.platform_user_id=${actor}
        LIMIT 1
      `);
      if (!scope) throw new ForbiddenException('Acesso não autorizado.');
      const { rows: records } = await tx.execute<{ id: string; precautions: string | null }>(sql`
        SELECT a.id,a.precautions_ciphertext AS precautions FROM platform.assessments a
        JOIN platform.experimental_inquiries i ON i.organization_id=a.organization_id AND i.id=a.inquiry_id
        WHERE a.organization_id=${org} AND i.student_id=${studentId} AND a.reviewed_at IS NOT NULL
          AND a.erased_at IS NULL
          AND EXISTS (
            SELECT 1 FROM platform.enrollments e
            JOIN platform.enrollment_classes ec ON ec.organization_id=e.organization_id AND ec.enrollment_id=e.id AND ec.ended_at IS NULL
            JOIN platform.class_instructors ci ON ci.organization_id=ec.organization_id AND ci.class_id=ec.class_id
            JOIN platform.instructors t ON t.organization_id=ci.organization_id AND t.id=ci.instructor_id AND t.active
            WHERE e.organization_id=i.organization_id AND e.student_id=i.student_id AND e.id=i.enrollment_id
              AND e.status='active' AND t.platform_user_id=${actor}
          )
        ORDER BY a.submitted_at DESC,a.id LIMIT 1 FOR SHARE OF a
      `);
      if (!records.length) return { precautions: null };
      const record = records[0];
      const precautions = record.precautions ? decryptAssessment(record.precautions, `${org}:${record.id}:precautions`) : null;
      await tx.execute(sql`
        INSERT INTO platform.assessment_events (organization_id,assessment_id,actor_id,action)
        VALUES (${org},${record.id},${actor},'assigned_read')
      `);
      return { precautions };
    });
  }

  async inquiryPrecautions(org: string, inquiryId: string, actor: string) {
    return this.db.transaction(async tx => {
      const {rows: [scope]} = await tx.execute(sql`
        SELECT 1 FROM platform.experimental_inquiries trial
        JOIN platform.class_instructors ci ON ci.organization_id=trial.organization_id AND ci.class_id=trial.class_id
        JOIN platform.instructors i ON i.organization_id=ci.organization_id AND i.id=ci.instructor_id AND i.active
        WHERE trial.organization_id=${org} AND trial.id=${inquiryId}
          AND trial.status IN ('scheduled','attended') AND i.platform_user_id=${actor}
        LIMIT 1 FOR SHARE OF trial,ci,i
      `);
      if (!scope) throw new ForbiddenException('Acesso não autorizado.');
      const {rows: [record]} = await tx.execute<{ id: string; precautions: string | null }>(sql`
        SELECT id,precautions_ciphertext AS precautions FROM platform.assessments
        WHERE organization_id=${org} AND inquiry_id=${inquiryId} AND reviewed_at IS NOT NULL
          AND erased_at IS NULL
        ORDER BY submitted_at DESC,id LIMIT 1 FOR SHARE
      `);
      if (!record) return { precautions: null };
      const precautions=record.precautions ? decryptAssessment(record.precautions, `${org}:${record.id}:precautions`) : null;
      await tx.execute(sql`
        INSERT INTO platform.assessment_events (organization_id,assessment_id,actor_id,action)
        VALUES (${org},${record.id},${actor},'assigned_trial_read')
      `);
      return { precautions };
    });
  }

  async eraseExpired(org: string, actor: string) {
    return this.db.transaction(async tx => {
      const { rows } = await tx.execute<{ id: string }>(sql`
        WITH expired AS (
          SELECT a.id FROM platform.assessments a
          JOIN platform.assessment_templates t ON t.organization_id=a.organization_id AND t.version=a.template_version
          WHERE a.organization_id=${org} AND a.erased_at IS NULL AND (
            (a.submitted_at IS NULL AND a.expires_at<=now()) OR
            a.submitted_at + t.retention_days*interval '1 day' <= now()
          )
          ORDER BY a.expires_at,a.id LIMIT 200 FOR UPDATE OF a
        )
        UPDATE platform.assessments a SET answers_ciphertext=NULL,precautions_ciphertext=NULL,token_hash=NULL,
          erased_at=now(),needs_instructor_review=false
        FROM expired WHERE a.organization_id=${org} AND a.id=expired.id RETURNING a.id
      `);
      for (const row of rows) await tx.execute(sql`
        INSERT INTO platform.assessment_events (organization_id,assessment_id,actor_id,action)
        VALUES (${org},${row.id},${actor},'erased')
      `);
      return { erased: rows.length };
    });
  }

  async publicTemplate(org: string, token: string) {
    requireAssessmentKey();
    const { rows: [form] } = await this.db.execute<{ questions: Template['questions']; privacyNotice: string }>(sql`
      SELECT t.questions,t.privacy_notice AS "privacyNotice" FROM platform.assessments a
      JOIN platform.assessment_settings settings ON settings.organization_id=a.organization_id
        AND settings.version=a.template_version AND settings.public_enabled
      JOIN platform.assessment_templates t ON t.organization_id=a.organization_id AND t.version=a.template_version
      WHERE a.organization_id=${org} AND a.token_hash=${hashAssessmentToken(token)} AND a.expires_at>now()
    `);
    if (!form) throw new NotFoundException('Link indisponível.');
    return { privacyNotice: form.privacyNotice, questions: form.questions.filter(question => question.active) };
  }

  async submit(org: string, token: string, input: Submission) {
    requireAssessmentKey();
    return this.db.transaction(async tx => {
      const { rows: [form] } = await tx.execute<{ id: string; version: number; guardianRequired: boolean; questions: Template['questions'] }>(sql`
        SELECT a.id,a.template_version AS version,i.guardian_name IS NOT NULL AS "guardianRequired",t.questions
        FROM platform.assessments a
        JOIN platform.assessment_settings settings ON settings.organization_id=a.organization_id
          AND settings.version=a.template_version AND settings.public_enabled
        JOIN platform.assessment_templates t ON t.organization_id=a.organization_id AND t.version=a.template_version
        JOIN platform.experimental_inquiries i ON i.organization_id=a.organization_id AND i.id=a.inquiry_id
        WHERE a.organization_id=${org} AND a.token_hash=${hashAssessmentToken(token)} AND a.expires_at>now()
        FOR UPDATE OF a
        FOR SHARE OF settings
      `);
      if (!form) throw new NotFoundException('Link indisponível.');
      if (form.guardianRequired && input.respondent !== 'guardian') throw new BadRequestException('O responsável deve responder à avaliação.');
      let answers: ReturnType<typeof validateAnswers>;
      try { answers = validateAnswers(form.questions, input); }
      catch (error) { throw new BadRequestException(error instanceof Error ? error.message : 'Respostas inválidas.'); }
      const sealed = encryptAssessment({ answers, respondent: input.respondent, acknowledgedVersion: form.version },
        `${org}:${form.id}:answers`);
      await tx.execute(sql`
        UPDATE platform.assessments SET token_hash=NULL,submitted_at=now(),
          answers_ciphertext=${sealed},needs_instructor_review=true
        WHERE organization_id=${org} AND id=${form.id}
      `);
      await tx.execute(sql`
        INSERT INTO platform.assessment_events (organization_id,assessment_id,action)
        VALUES (${org},${form.id},'submitted')
      `);
      return { accepted: true };
    });
  }
}
