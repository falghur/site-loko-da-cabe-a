import { z } from "zod";
import { uuid } from "../content/contracts.js";

const datetime = z.iso.datetime({ offset: true });
export const eventInput = z.strictObject({
  revision: z.number().int().min(0), name: z.string().trim().min(1).max(160),
  description: z.string().max(5000), eventType: z.string().trim().min(1).max(80),
  startsAt: datetime, endsAt: datetime, location: z.string().max(300),
  capacity: z.number().int().min(1).max(100000).nullable(),
  registrationOpensAt: datetime, registrationClosesAt: datetime,
  paid: z.boolean(), priceCents: z.number().int().min(0).max(100000000),
  disciplineId: uuid.nullable(), graduationLevelId: uuid.nullable(),
  audience: z.enum(["all", "adult", "child"]), classId: uuid.nullable(),
  notifyChanges:z.boolean().optional(),
  websiteVisible: z.boolean().default(false),
  participationNotes: z.string().trim().max(3000).default(""),
  photoIds: z.array(uuid).max(24).default([]),
  videoIds: z.array(uuid).max(12).default([]),
  state: z.enum(["draft", "published", "canceled", "completed"]),
}).refine(v => Date.parse(v.endsAt)>Date.parse(v.startsAt), {path:["endsAt"],message:"O fim deve ocorrer depois do início."})
  .refine(v => Date.parse(v.registrationClosesAt)>=Date.parse(v.registrationOpensAt), {path:["registrationClosesAt"],message:"O encerramento das inscrições deve ocorrer após a abertura."})
  .refine(v => v.paid ? v.priceCents>0 : v.priceCents===0, {path:["priceCents"],message:"Informe preço maior que zero para evento pago; evento gratuito deve ter preço zero."})
  .refine(v => !v.graduationLevelId || !!v.disciplineId, {path:["graduationLevelId"],message:"Graduação exige modalidade."});

export const registrationInput = z.strictObject({ studentId: uuid });
export const adminRegistrationInput = z.strictObject({ studentId: uuid });
export const decisionInput = z.strictObject({ revision: z.number().int().positive(), action: z.enum(["confirm", "reject","cancel"]) });
export const attendanceInput = z.strictObject({ revision: z.number().int().positive(), status: z.enum(["present", "absent"]), confirmParticipation: z.boolean() });
export const attendanceBatchInput = z.strictObject({ items: z.array(z.strictObject({ registrationId: uuid, revision: z.number().int().positive(), status: z.enum(["present", "absent"]), confirmParticipation: z.boolean() })).min(1).max(200) });
