import { z } from 'zod';
import { uuid } from '../content/contracts.js';
export const enrollmentInput=z.strictObject({
 lifecycle:z.strictObject({reason:z.string().trim().min(1).max(300),plan:uuid.nullable(),
   decision:z.enum(["keep","suspend","manual","end"]),expectedReturn:z.iso.date().nullable()}).optional(),revision:z.number().int().min(0).max(2147483646),studentId:uuid,disciplineId:uuid,startDate:z.iso.date(),endDate:z.iso.date().nullable(),status:z.enum(['active','suspended','ended']),observations:z.string().trim().max(4000).nullable(),classIds:z.array(uuid).max(50).refine(v=>new Set(v).size===v.length)}).refine(v=>v.endDate===null||v.endDate>=v.startDate).refine(v=>v.status!=='ended'||(v.endDate!==null&&v.classIds.length===0));

const revision=z.number().int().min(1).max(2147483646);
const agreementModality=z.strictObject({
 disciplineId:uuid,
 enrollmentId:uuid.nullable(),
 enrollmentRevision:revision.nullable(),
 slots:z.array(z.strictObject({weeklySessionId:uuid,classRevision:revision})).min(1).max(20)
  .refine(v=>new Set(v.map(item=>item.weeklySessionId)).size===v.length),
});
export const agreementInput=z.strictObject({
 studentId:uuid,
 planId:uuid,
 planRevision:revision,
 agreedCents:z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
 priceOverrideReason:z.string().trim().min(1).max(500).nullable(),
 startsOn:z.iso.date(),
 dueDay:z.number().int().min(1).max(28),
 cycleChange:z.strictObject({decision:z.enum(["next","manual","no_extra","scheduled"]),reason:z.string().trim().min(3).max(500)}).optional(),
 replacesStudentPlan:z.strictObject({id:uuid,revision}).nullable(),
 modalities:z.array(agreementModality).min(1).max(20)
  .refine(v=>new Set(v.map(item=>item.disciplineId)).size===v.length),
}).refine(v=>!v.cycleChange||!!v.replacesStudentPlan).refine(v=>v.modalities.every(item=>item.enrollmentId===null?item.enrollmentRevision===null:item.enrollmentRevision!==null))
 .refine(v=>v.modalities.flatMap(item=>item.slots.map(slot=>slot.weeklySessionId)).length===new Set(v.modalities.flatMap(item=>item.slots.map(slot=>slot.weeklySessionId))).size);
