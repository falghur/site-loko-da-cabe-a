import { schoolPhone } from "../phone.js";
import { z } from 'zod';
export const uuid = z.uuid().transform(value=>value.toLowerCase());
const optionalText = (max: number) => z.string().trim().max(max);
const phone = schoolPhone.nullable();
const revision = z.number().int().min(0).max(2147483646);
export const settingsInput = z.strictObject({
  revision, name: z.string().trim().min(1).max(120), introduction: optionalText(4000), history: optionalText(8000),
  philosophy: optionalText(4000), valuesText: optionalText(4000), homepageText: optionalText(4000),
  telephone: phone, whatsapp: phone, whatsappMessage: z.string().trim().min(1).max(500).nullable().optional(), email: z.email().max(254).nullable(), address: optionalText(300).nullable(),
  socialUrl: z.url({protocol:/^https$/}).max(2048).nullable().optional(),
  socialLinks: z.array(z.strictObject({name:z.string().trim().min(1).max(80),url:z.url({protocol:/^https$/}).max(2048)})).max(12).default([]),
  businessHours: optionalText(1000),
  timezone: z.string().max(100).refine(value=>{ try { new Intl.DateTimeFormat('pt-BR',{timeZone:value}); return true; } catch { return false; } }),
  experimentalEnabled: z.boolean(), published: z.boolean(),
  homepageHeroMediaId: uuid.nullable().default(null), aboutSchoolMediaId: uuid.nullable().default(null), trialClassMediaId: uuid.nullable().default(null),
});
export const disciplineInput = z.strictObject({
  revision, slug: z.string().max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), name: z.string().trim().min(1).max(120),
  summary: optionalText(500), description: optionalText(8000), history: optionalText(8000), benefits: optionalText(4000),
  audience: optionalText(1000), displayOrder: z.number().int().min(0).max(2147483647), active: z.boolean(), published: z.boolean(), photoMediaId: uuid.nullable().optional(),
});
export const instructorInput = z.strictObject({
  revision, name: z.string().trim().min(1).max(120), biography: optionalText(8000), qualifications: optionalText(4000),
  teachingTitle: z.string().trim().max(100).optional(),
  ranks: z.record(uuid,z.string().trim().max(200)).refine(x=>Object.keys(x).length<=50).optional(),
  graduation: optionalText(1000), phone, email: z.email().max(254).nullable(), platformUserId: uuid.nullable(),
  active: z.boolean(), published: z.boolean(), disciplineIds: z.array(uuid).max(50).refine(ids=>new Set(ids).size===ids.length), photoMediaId: uuid.nullable().optional(),
});

export const editorialInput=z.strictObject({
 id:uuid,revision:z.number().int().min(0).max(2147483646),state:z.enum(["draft","published","archived"]),
 approved:z.boolean(),content:z.strictObject({
  sections:z.array(z.enum(["about","benefits","schedule","team","gallery","videos","store"])).max(7)
    .refine(values=>new Set(values).size===values.length).optional(),
  facultyId:uuid.nullable().optional(),eventId:uuid.nullable().optional(),
  kind:z.enum(["guide","timeline","article","campaign","tour","story","kids","hero","offer","method","faculty"]),
  title:z.string().trim().min(1).max(150),body:z.string().trim().min(1).max(12000),
  category:z.string().trim().max(90),audience:z.string().trim().max(90),
  discipline:uuid.nullable(),photo:uuid.nullable(),video:uuid.nullable(),plan:uuid.nullable(),planRevision:z.number().int().positive().nullable(),
  day:z.iso.date().nullable(),starts:z.iso.date().nullable(),ends:z.iso.date().nullable(),order:z.number().int().min(0).max(999)
 })
}).refine(({content:c,state,approved})=>
 (c.kind==="faculty"||(!c.facultyId&&!c.eventId))&&(!c.eventId||!!c.facultyId)&& (state!=="published"||approved)&&(!c.starts||!c.ends||c.starts<=c.ends)
 &&(c.kind!=="timeline"||!!c.day)&&(c.kind==="hero"||!c.sections)
 &&(c.kind==="offer"?!!c.plan&&!!c.planRevision:!c.plan&&!c.planRevision));
