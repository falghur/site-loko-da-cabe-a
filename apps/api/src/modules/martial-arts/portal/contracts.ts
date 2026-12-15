import { z } from "zod";
import { uuid } from "../content/contracts.js";
import { agreementInput } from "../enrollments/contracts.js";

export const cardVerification = z.strictObject({
  code: z.string().trim().toUpperCase().regex(/^(?:[A-HJ-NP-Z2-9]{8}|[A-F0-9]{24})$/),
});

const username = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,39}$/).nullable();
const email = z.string().trim().toLowerCase().pipe(z.email().max(254)).nullable();

export const portalAccessGrant = z.strictObject({
  kind: z.enum(["student", "guardian", "payer"]),
  studentId: uuid.nullable(),
  guardianId: uuid.nullable(),
  personalAccess: z.boolean(),
  academicAccess: z.boolean(),
  financialAccess: z.boolean(),
  contractAccess: z.boolean().default(false),
  childAccountAuthorized: z.boolean(),
  relationshipVerified: z.boolean(),
}).superRefine((grant, context) => {
  const issue = (field: string, message: string) => context.addIssue({ code: "custom", path: [field], message });
  if (grant.kind === "student") {
    if (!grant.studentId || grant.guardianId || !grant.personalAccess || grant.relationshipVerified) {
      issue("kind", "Acesso próprio de aluno inválido.");
    }
  } else if (grant.kind === "guardian") {
    if (grant.studentId === null) {
      if (grant.personalAccess || grant.academicAccess || grant.financialAccess || grant.contractAccess || grant.relationshipVerified || grant.childAccountAuthorized) {
        issue("studentId", "Acesso de responsável sem dependente não pode liberar dados de aluno.");
      }
    } else if (!grant.guardianId || (!grant.personalAccess && !grant.academicAccess && !grant.financialAccess && !grant.contractAccess) || !grant.relationshipVerified || grant.childAccountAuthorized) {
      issue("relationshipVerified", "Confirme o vínculo do responsável e selecione somente os acessos necessários.");
    }
  } else if (grant.studentId === null) {
    if (grant.guardianId || grant.personalAccess || grant.academicAccess || grant.financialAccess || grant.relationshipVerified || grant.childAccountAuthorized) {
      issue("studentId", "Um pagador sem aluno não recebe acesso a dados escolares.");
    }
  } else if (!grant.guardianId || grant.personalAccess || grant.academicAccess || !grant.financialAccess || !grant.relationshipVerified || grant.childAccountAuthorized) {
    issue("financialAccess", "Acesso de pagador deve se limitar ao escopo financeiro e ter vínculo confirmado.");
  }
  if (grant.childAccountAuthorized && grant.kind !== "student") issue("childAccountAuthorized", "A autorização individual se aplica somente a uma conta do aluno.");
  if (grant.childAccountAuthorized && grant.financialAccess) issue("financialAccess", "Contas individuais de menores não podem acessar dados financeiros.");
  if (grant.contractAccess && (grant.kind === "payer" || !grant.studentId || grant.childAccountAuthorized)) issue("contractAccess", "Gestão contratual exige aluno adulto ou responsável com vínculo confirmado.");
});

export const createPortalInvitation = z.strictObject({
  recipientName: z.string().trim().min(1).max(120),
  recipientEmail: email,
  recipientUsername: username,
  identityVerified: z.literal(true),
  accesses: z.array(portalAccessGrant).min(1).max(50),
}).superRefine((input, context) => {
  if (!input.recipientEmail && !input.recipientUsername) {
    context.addIssue({ code: "custom", path: ["recipientEmail"], message: "Informe um e-mail ou um usuário emitido pela escola." });
  }
  const keys = input.accesses.map((item) => `${item.kind}:${item.studentId ?? ""}:${item.guardianId ?? ""}`);
  if (new Set(keys).size !== keys.length) context.addIssue({ code: "custom", path: ["accesses"], message: "Remova acessos duplicados." });
});

export const createPortalInvitationBatch = z.strictObject({
  invitations: z.array(createPortalInvitation).min(1).max(50),
});

export const createPortalRecovery = z.strictObject({ userId: uuid, identityVerified: z.literal(true) });
export const changePortalAccountStatus = z.strictObject({ status: z.enum(["active", "suspended"]) });
export const portalLogin = z.strictObject({ identifier: z.string().trim().min(1).max(254), password: z.string().min(1).max(1024) });
export const portalInvitationToken = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });
export const portalActivation = portalInvitationToken.extend({
  password: z.string().min(1).max(1024).optional(),
  existingPassword: z.string().min(1).max(1024).optional(),
}).refine((input) => input.password || input.existingPassword, "Informe a senha da conta.");
export const portalRecovery = portalInvitationToken.extend({ password: z.string().min(1).max(1024) });
export const portalPasswordChange = z.strictObject({ currentPassword: z.string().min(1).max(1024), newPassword: z.string().min(1).max(1024) });
export const portalContractRequest = z.strictObject({
  type: z.enum(["plan", "modalities", "schedule"]),
  description: z.string().trim().min(1).max(2000),
});
export const approvePortalContractRequest = z.strictObject({
  revision: z.number().int().min(1).max(2147483646),
  agreement: agreementInput,
});
export const rejectPortalContractRequest = z.strictObject({ revision: z.number().int().min(1).max(2147483646) });


export const recoveryRequest = portalLogin.pick({ identifier: true });
