import { z } from "zod";
import { schoolPhone } from "../phone.js";
import { uuid } from "../content/contracts.js";
import { agreementInput } from "../enrollments/contracts.js";

const date = z.iso.date();
const email = z.email().max(254).nullable();
const graduation = z.string().trim().max(150).nullable();

// The server resolves prices, class details and weekly allowances from the
// current school configuration before persisting a request snapshot.
export const requestedAgreement = z.strictObject({
  planId: uuid,
  planRevision: z.number().int().min(1).max(2147483646),
  modalities: z.array(z.strictObject({
    disciplineId: uuid,
    slots: z.array(z.strictObject({
      weeklySessionId: uuid,
      classRevision: z.number().int().min(1).max(2147483646),
    })).min(1).max(20),
  })).min(1).max(20),
}).superRefine((value, context) => {
  const disciplines = value.modalities.map((item) => item.disciplineId);
  const slots = value.modalities.flatMap((item) => item.slots.map((slot) => slot.weeklySessionId));
  if (new Set(disciplines).size !== disciplines.length || new Set(slots).size !== slots.length) {
    context.addIssue({ code: "custom", message: "Modalidades e horários não podem ser repetidos." });
  }
});

export const createRegistrationCampaign = z.strictObject({
  name: z.string().trim().min(1).max(150),
  expiresOn: date,
  maximumSubmissions: z.number().int().min(1).max(10000),
});

export const registrationToken = z.strictObject({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) });

export const publicRegistrationSubmission = z.strictObject({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  submissionKey: uuid,
  fullName: z.string().trim().min(1).max(150),
  dateOfBirth: date.refine((value) => value <= new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })),
  phone: schoolPhone,
  email,
  modalities: z.array(z.strictObject({ slug: z.enum(["krav-maga-bukan", "shen-zhen-tao"]), declaredGraduation: graduation })).min(1).max(2)
    .refine((items) => new Set(items.map((item) => item.slug)).size === items.length),
  approximateStartDate: date.nullable(),
  guardianName: z.string().trim().min(1).max(150).nullable(),
  guardianPhone: schoolPhone.nullable(),
  guardianEmail: email,
  requestedAgreement: requestedAgreement.nullable().default(null),
  privacyAccepted: z.literal(true),
  honeypot: z.string().max(500),
});

export const registrationRequestList = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  status: z.enum(["pending", "approved", "rejected"]).optional(),
  campaignId: uuid.optional(),
  search: z.string().trim().max(100).optional(),
});

export const updateRegistrationRequest = z.strictObject({
  revision: z.number().int().min(1).max(2147483646),
  fullName: z.string().trim().min(1).max(150),
  dateOfBirth: date.refine((value) => value <= new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })),
  phone: schoolPhone,
  email,
  modalities: z.array(z.strictObject({ slug: z.enum(["krav-maga-bukan", "shen-zhen-tao"]), declaredGraduation: graduation })).min(1).max(2)
    .refine((items) => new Set(items.map((item) => item.slug)).size === items.length),
  approximateStartDate: date.nullable(),
  guardianName: z.string().trim().min(1).max(150).nullable(),
  guardianPhone: schoolPhone.nullable(),
  guardianEmail: email,
  identityVerified: z.boolean(),
});

export const approveRegistrationRequest = z.strictObject({
  revision: z.number().int().min(1).max(2147483646),
  existingStudentId: uuid.nullable().default(null),
  agreement: z.strictObject(agreementInput.shape).omit({ studentId: true }).nullable().default(null),
  confirmChangedTerms: z.boolean().default(false),
});

export const rejectRegistrationRequest = z.strictObject({
  revision: z.number().int().min(1).max(2147483646),
});

export const batchApproveRegistrationRequests = z.strictObject({
  requests: z.array(z.strictObject({ id: uuid, revision: z.number().int().min(1).max(2147483646) })).min(1).max(50)
    .refine((items) => new Set(items.map((item) => item.id)).size === items.length),
});

export const anonymizeRegistrationRequests = z.strictObject({ before: date });
