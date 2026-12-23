import { z } from 'zod';
import { uuid } from '../content/contracts.js';
const time=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const sessionInput=z.strictObject({classId:uuid,date:z.iso.date(),startsAt:time,endsAt:time,status:z.enum(['scheduled','cancelled','rescheduled']),substituteInstructorId:uuid.nullable(),note:z.string().trim().max(1000).nullable(),sourceWeeklySessionId:uuid.nullable().default(null),occurrenceDate:z.iso.date().nullable().default(null),revision:z.number().int().min(0).max(2147483646)}).refine(v=>v.startsAt<v.endsAt).refine(v=>(v.sourceWeeklySessionId===null)===(v.occurrenceDate===null),'Horário de origem e data de ocorrência devem ser informados juntos.');
export const markInput=z.strictObject({studentId:uuid,status:z.enum(['present','absent','excused','late']),revision:z.number().int().min(0).max(2147483646),creditKind:z.enum(['regular','extra','replacement']).default('regular'),replacesSessionId:uuid.nullable().default(null)})
 .refine(v=>(v.creditKind==='replacement')===(v.replacesSessionId!==null),'Informe a aula contratada substituída somente para uma reposição.');

export const closureInput=z.strictObject({
 classId:uuid,kind:z.enum(["Feriado","Recesso"]),confirmed:z.literal(true),
 occurrences:z.array(z.strictObject({date:z.iso.date(),source:uuid,startsAt:time,endsAt:time})).min(1).max(100)
});
