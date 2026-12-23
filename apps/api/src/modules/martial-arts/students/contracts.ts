import { schoolPhone } from "../phone.js";
import { z } from 'zod';
import { uuid } from '../content/contracts.js';
const phone = schoolPhone.nullable();
const optionalText=(max:number)=>z.string().trim().max(max).nullable();
const date=z.iso.date().refine(value=>value <= new Date().toISOString().slice(0,10));
const revision=z.number().int().min(0).max(2147483646);
export const studentInput=z.strictObject({revision,fullName:z.string().trim().min(1).max(150),preferredName:optionalText(150).default(null),dateOfBirth:date,phone,email:z.email().max(254).nullable(),address:optionalText(500).default(null),externalStudentIdentifier:optionalText(100).transform(value=>value||null).default(null),enrollmentDate:date.nullable(),status:z.enum(['active','inactive','suspended','former'])});
export const emergencyContactInput=z.strictObject({revision,value:optionalText(300)});
export const sensitiveObservationInput=z.strictObject({revision,value:optionalText(4000)});
export const guardianInput=z.strictObject({revision,name:z.string().trim().min(1).max(150),phone:phone.refine(value=>value!==null),email:z.email().max(254).nullable()});
export const guardianLink=z.strictObject({guardianId:uuid,relationship:z.string().trim().min(1).max(100),authorizedContact:z.boolean(),responsiblePayer:z.boolean().default(false)});
export const listing=z.strictObject({page:z.coerce.number().int().min(1).max(10000).default(1),search:z.string().trim().max(100).optional(),status:z.enum(['active','inactive','suspended','former']).optional()});
export const studentFilters=listing.extend({classId:uuid.optional(),disciplineId:uuid.optional()});

export const createStudentInput = studentInput.extend({
  emergencyContact: optionalText(300).optional(),
  observations: optionalText(4000).optional(),
  guardian: guardianLink.omit({ guardianId: true }).extend({
    person: z.union([
      z.strictObject({ guardianId: uuid }),
      guardianInput.omit({ revision: true }),
    ]),
  }).optional(),
});

export const portraitInput=z.discriminatedUnion("action",[
 z.strictObject({action:z.literal("authorize"),revision,consent:z.literal(true),guardianId:uuid.nullable(),image:z.string().max(700000).regex(/^[A-Za-z0-9+/]+={0,2}$/)}),
 z.strictObject({action:z.enum(["remove","revoke"]),revision})
]);
