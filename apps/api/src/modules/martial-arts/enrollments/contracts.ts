import { z } from 'zod';
import { uuid } from '../content/contracts.js';
export const enrollmentInput=z.strictObject({revision:z.number().int().min(0).max(2147483646),studentId:uuid,disciplineId:uuid,startDate:z.iso.date(),endDate:z.iso.date().nullable(),status:z.enum(['active','suspended','ended']),observations:z.string().trim().max(4000).nullable(),classIds:z.array(uuid).max(50).refine(v=>new Set(v).size===v.length)}).refine(v=>v.endDate===null||v.endDate>=v.startDate).refine(v=>v.status!=='ended'||(v.endDate!==null&&v.classIds.length===0));
