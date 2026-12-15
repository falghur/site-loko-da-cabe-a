import {z} from 'zod';import {uuid} from '../content/contracts.js';
const revision=z.number().int().min(0).max(2147483646);
export const levelInput=z.strictObject({revision,disciplineId:uuid,name:z.string().trim().min(1).max(120),displayOrder:z.number().int().min(0).max(2147483647),color:z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable(),minimumMonths:z.number().int().min(0).max(1200).nullable(),minimumAttendance:z.number().int().min(0).max(100000).nullable(),criteria:z.string().trim().max(4000).nullable(),active:z.boolean()});
export const promotionInput=z.strictObject({revision,studentId:uuid,disciplineId:uuid,newLevelId:uuid,promotionDate:z.iso.date(),instructorId:uuid.nullable(),examId:uuid.nullable().optional().default(null),examResult:z.string().trim().max(500).nullable(),notes:z.string().trim().max(4000).nullable(),eventType:z.enum(['initial','promotion','correction'])});
export const examInput=z.strictObject({revision,disciplineId:uuid,date:z.iso.date(),location:z.string().trim().max(300).nullable(),notes:z.string().trim().max(4000).nullable()});
export const participantInput=z.strictObject({revision,studentId:uuid,result:z.enum(['pending','approved','not_approved','absent']),observations:z.string().trim().max(4000).nullable()});

export const rosterQuery = z.strictObject({
  tenure: z.enum(['missing','review','training','ready','maximum']).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  search: z.string().trim().max(100).default(''),
  discipline: uuid.optional(),
  className: z.string().trim().max(100).optional(),
  level: uuid.optional(),
  graduation: z.enum(['registered', 'missing']).optional(),
  studentStatus: z.enum(['active', 'inactive', 'suspended', 'former']).optional(),
});

export const batchPromotionInput = z.strictObject({
  items: z.array(z.strictObject({ studentId: uuid, newLevelId: uuid, revision })).min(1).max(50),
}).refine(value => new Set(value.items.map(item => item.studentId)).size === value.items.length);
