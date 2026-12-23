import {z} from 'zod';import {uuid} from '../content/contracts.js';
const amount=z.number().int().min(0).max(1000000000);const revision=z.number().int().min(0).max(2147483646);
const planAudience=z.enum(['adult','children','both']);
const planStatus=z.enum(['draft','active']);
export const planInput=z.strictObject({
 revision,name:z.string().trim().min(1).max(120),description:z.string().trim().max(4000),priceCents:amount,
 intervalMonths:z.number().int().min(1).max(120),audience:planAudience,status:planStatus,availableForEnrollment:z.boolean(),
 modalities:z.array(z.strictObject({disciplineId:uuid,weeklyLessons:z.number().int().min(1).max(2147483647)})).min(1).max(50)
  .refine(v=>new Set(v.map(item=>item.disciplineId)).size===v.length),
}).refine(v=>v.status==='active'||!v.availableForEnrollment,{path:['availableForEnrollment'],message:'Um rascunho não pode ficar disponível para novas matrículas.'});
export const planQuery=z.strictObject({
 page:z.coerce.number().int().min(1).max(10000).default(1),
 kind:z.enum(['all','individual','combined']).default('all'),
 audience:z.enum(['all','adult','children','both']).default('all'),
 status:z.enum(['all','draft','active','archived']).default('all'),
 availability:z.enum(['all','available','unavailable']).default('all'),
});
export const assignmentInput=z.strictObject({studentId:uuid,planId:uuid,agreedCents:amount,startsOn:z.iso.date(),endsOn:z.iso.date().nullable(),dueDay:z.number().int().min(1).max(28)}).refine(v=>v.endsOn===null||v.endsOn>=v.startsOn);
export const chargeInput=z.strictObject({studentId:uuid,kind:z.enum(['enrollment','exam','other']),description:z.string().trim().min(1).max(300),originalCents:amount,discountCents:amount,discountReason:z.string().trim().min(1).max(500).nullable(),dueDate:z.iso.date()}).refine(v=>v.discountCents<=v.originalCents&&(v.discountCents===0||v.discountReason!==null));
export const generateInput=z.strictObject({studentPlanId:uuid,periodStart:z.iso.date(),discountCents:amount,discountReason:z.string().trim().min(1).max(500).nullable()}).refine(v=>v.periodStart.endsWith('-01')&&(v.discountCents===0||v.discountReason!==null));
export const paymentInput=z.strictObject({revision,amountCents:amount.min(1),date:z.iso.date(),method:z.enum(['cash','pix','debit_card','credit_card','bank_transfer','other']),reference:z.string().trim().max(300).nullable(),notes:z.string().trim().max(1000).nullable()});
export const reversalInput=z.strictObject({revision,reason:z.string().trim().min(1).max(500)});
const familyMembers=z.array(uuid).min(1).max(20).refine(v=>new Set(v).size===v.length);
export const familyGroupInput=z.strictObject({revision,name:z.string().trim().min(1).max(120),discountEnabled:z.boolean(),discountPercent:z.number().int().min(0).max(100),discountScope:z.enum(['all_members','additional_members']),primaryStudentId:uuid.nullable(),minimumEligibleStudents:z.number().int().min(1).max(20),members:familyMembers}).refine(v=>v.discountScope!=='additional_members'||(v.primaryStudentId!==null&&v.members.includes(v.primaryStudentId)));
export const familyMembersInput=z.strictObject({revision,members:familyMembers,primaryStudentId:uuid.nullable()}).refine(v=>v.primaryStudentId===null||v.members.includes(v.primaryStudentId));
export const familyPreviewInput=z.strictObject({periodStart:z.iso.date()}).refine(v=>v.periodStart.endsWith('-01'));

export const chargeCorrectionInput = z.strictObject({
  description: chargeInput.shape.description,
  originalCents: amount,
  discountCents: amount,
  discountReason: chargeInput.shape.discountReason,
  dueDate: z.iso.date(),
  periodStart: z.iso.date().refine(value => value.endsWith('-01')).optional(),
  revision: revision.min(1),
  reason: z.string().trim().min(1).max(500),
}).refine(value => value.discountCents <= value.originalCents);

export const planLifecycleInput = z.strictObject({
  revision: revision.min(1),
  action: z.enum(['activate', 'deactivate', 'archive', 'delete']),
});

export const batchInput=z.strictObject({
 id:uuid,confirmed:z.literal(true),payer:uuid.nullable(),
 entries:z.array(paymentInput.extend({charge:uuid,balance:amount.min(1)})).min(1).max(100)
}).refine(v=>new Set(v.entries.map(e=>e.charge.toLowerCase())).size===v.entries.length);
export const expenseInput=z.strictObject({
 id:uuid,revision,description:z.string().trim().min(1).max(250),category:z.string().trim().min(1).max(75),
 amountCents:amount.min(1),date:z.iso.date(),method:paymentInput.shape.method.nullable(),
 notes:z.string().trim().max(500).nullable(),reason:z.string().trim().max(500).nullable()
}).refine(v=>!v.revision||!!v.reason);
export const cashPeriod=z.strictObject({from:z.iso.date(),to:z.iso.date()}).refine(v=>v.from<=v.to);
