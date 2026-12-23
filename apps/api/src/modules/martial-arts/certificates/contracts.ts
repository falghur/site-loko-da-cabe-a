import { z } from "zod";
import { uuid } from "../content/contracts.js";

export const certificateType = z.enum(["participation", "completion"]);
export const templateInput = z.strictObject({
  revision: z.number().int().min(0), title: z.string().trim().min(1).max(160),
  certificateType, bodyText: z.string().trim().min(1).max(500),
  workloadHours: z.number().positive().max(1000), instructorName: z.string().trim().min(1).max(160),
  instructorTitle: z.string().trim().min(1).max(160), active: z.boolean(),
});
export const issuanceInput = z.strictObject({
  eventId: uuid, templateId: uuid,
  items: z.array(z.strictObject({ studentId: uuid, replacesCertificateId: uuid.nullable().default(null) }))
    .min(1).max(50),
}).refine(value => new Set(value.items.map(item => item.studentId)).size === value.items.length,
  { path: ["items"], message: "Não repita alunos na emissão em lote." });
export const revocationInput = z.strictObject({ revision: z.number().int().positive(), reason: z.string().trim().min(5).max(500) });

export const receiptInput=z.strictObject({studentId:uuid,id:uuid,kind:z.enum(["event","exam"]),received:z.boolean(),
      issuer:z.string().trim().max(160),revision:z.number().int().nonnegative()});
