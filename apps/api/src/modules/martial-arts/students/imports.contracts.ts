import { z } from "zod";
import { uuid } from "../content/contracts.js";
import { schoolPhone } from "../phone.js";

const optionalText = (max: number) => z.string().trim().max(max).nullable().default(null);
const cents = z.string().regex(/^(0|[1-9][0-9]{0,15})$/).nullable().default(null);
const updateField = z.enum([
  "fullName",
  "preferredName",
  "dateOfBirth",
  "phone",
  "email",
  "address",
  "externalStudentIdentifier",
  "enrollmentDate",
  "status",
]);

export const importAssociation = z.strictObject({
  disciplineId: uuid,
  enrollmentDate: z.iso.date(),
  classId: uuid.nullable().default(null),
  levelId: uuid.nullable().default(null),
  graduationDate: z.iso.date().nullable().default(null),
  planId: uuid.nullable().default(null),
  agreedCents: cents,
  planStartsOn: z.iso.date().nullable().default(null),
  dueDay: z.number().int().min(1).max(28).nullable().default(null),
});

export const importGuardian = z.strictObject({
  name: z.string().trim().min(1).max(150),
  phone: schoolPhone,
  email: z.email().max(254).nullable().default(null),
  relationship: z.string().trim().min(1).max(100),
  responsiblePayer: z.boolean().default(false),
});

export const importMembershipAgreement = z.strictObject({
  planId: uuid,
  planRevision: z.number().int().min(1).max(2147483646),
  agreedCents: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  priceOverrideReason: z.string().trim().min(1).max(500).nullable(),
  startsOn: z.iso.date(),
  dueDay: z.number().int().min(1).max(28),
  modalities: z.array(z.strictObject({
    disciplineId: uuid,
    weeklyLessons: z.number().int().min(1).max(20),
    slots: z.array(z.strictObject({ weeklySessionId: uuid, classRevision: z.number().int().min(1).max(2147483646) })).min(1).max(20),
  })).min(1).max(10),
});

export const importStudent = z.strictObject({
  fullName: z.string().trim().min(1).max(150),
  preferredName: optionalText(150),
  dateOfBirth: z.iso.date().refine((value) => value <= new Date().toISOString().slice(0, 10), "Data inválida."),
  phone: schoolPhone.nullable().default(null),
  email: z.email().max(254).nullable().default(null),
  address: optionalText(500),
  externalStudentIdentifier: optionalText(100).transform((value) => value || null),
  enrollmentDate: z.iso.date().nullable().default(null),
  status: z.enum(["active", "inactive", "suspended", "former"]).default("active"),
  modalities: z.array(importAssociation).max(10),
  guardian: importGuardian.nullable().default(null),
  membershipAgreement: importMembershipAgreement.nullable().default(null),
});

export const importPreviewRequest = z.strictObject({
  rows: z.array(z.strictObject({ rowKey: z.string().min(1).max(80), rowNumber: z.number().int().min(1).max(1_000_000), record: z.unknown() })).max(50),
});

export const importConfirmRequest = z.strictObject({
  batchId: uuid,
  sourceFormat: z.enum(["xlsx", "csv"]),
  finalize: z.boolean(),
  rows: z.array(z.strictObject({
    rowKey: z.string().min(1).max(80),
    rowNumber: z.number().int().min(1).max(1_000_000),
    action: z.enum(["create", "update", "skip"]),
    record: importStudent.nullable(),
    existingStudentId: uuid.nullable().default(null),
    expectedRevision: z.number().int().min(1).max(2_147_483_646).nullable().default(null),
    updateFields: z.array(updateField).max(9).default([]),
    allowPotentialDuplicate: z.boolean().default(false),
    reviewedCandidateIds: z.array(uuid).max(6).default([]),
  })).max(50),
});

export const bulkOperation = z.discriminatedUnion("operation", [
  z.strictObject({ operation: z.literal("modality"), studentIds: z.array(uuid).min(1).max(50), disciplineId: uuid, startDate: z.iso.date(), classId: uuid.nullable().default(null) }),
  z.strictObject({ operation: z.literal("class"), studentIds: z.array(uuid).min(1).max(50), classId: uuid }),
  z.strictObject({ operation: z.literal("plan"), studentIds: z.array(uuid).min(1).max(50), planId: uuid, agreedCents: cents, startsOn: z.iso.date(), endsOn: z.iso.date().nullable().default(null), dueDay: z.number().int().min(1).max(28) }),
]).refine((value) => new Set(value.studentIds).size === value.studentIds.length, "Não repita alunos na seleção.");

export const bulkExecuteRequest = z.discriminatedUnion("operation", [
  z.strictObject({ batchId: uuid, operation: z.literal("modality"), studentIds: z.array(uuid).min(1).max(50), disciplineId: uuid, startDate: z.iso.date(), classId: uuid.nullable().default(null) }),
  z.strictObject({ batchId: uuid, operation: z.literal("class"), studentIds: z.array(uuid).min(1).max(50), classId: uuid }),
  z.strictObject({ batchId: uuid, operation: z.literal("plan"), studentIds: z.array(uuid).min(1).max(50), planId: uuid, agreedCents: cents, startsOn: z.iso.date(), endsOn: z.iso.date().nullable().default(null), dueDay: z.number().int().min(1).max(28) }),
]).refine((value) => new Set(value.studentIds).size === value.studentIds.length, "Não repita alunos na seleção.");

export const exportRequest = z.strictObject({
  batchId: uuid,
  studentIds: z.array(uuid).min(1).max(100).refine((value) => new Set(value).size === value.length),
  fields: z.array(z.enum(["fullName", "preferredName", "dateOfBirth", "phone", "email", "address", "externalStudentIdentifier", "enrollmentDate", "status", "modalities", "classes", "graduations"])).min(1).max(12).refine((value) => new Set(value).size === value.length),
});

export const exportPreviewRequest = exportRequest.omit({ batchId: true });
