import { z } from "zod";

const phoneInput = z.string().trim().min(8).max(32).transform((value) => {
  const digits = value.replace(/\D/g, "");
  if (value.startsWith("+") && /^\+[1-9]\d{7,14}$/.test(value.replace(/[\s().-]/g, ""))) return value.replace(/[\s().-]/g, "");
  if (/^\d{10,11}$/.test(digits)) return `+55${digits}`;
  if (/^55\d{10,11}$/.test(digits)) return `+${digits}`;
  return value.replace(/[\s().-]/g, "");
}).refine((value) => /^\+[1-9]\d{7,14}$/.test(value), "Informe o DDD e o número, por exemplo (42) 99999-9999.");
const email = z.string().trim().max(254).email().transform((value) => value.toLowerCase()).nullable();
const optionalText = (max: number) => z.string().trim().max(max).transform((value) => value || null).nullable();
const instagram = z.string().trim().max(100).url().refine((value) => {
  try { const url = new URL(value); return url.protocol === "https:" && /^www\.instagram\.com$|^instagram\.com$/.test(url.hostname) && /^\/[A-Za-z0-9._]{1,30}\/?$/.test(url.pathname); }
  catch { return false; }
}).nullable();
const template = z.string().trim().max(500).transform((value) => value || null).nullable().refine((value) =>
  !value || [...value.matchAll(/\{([^}]+)\}/g)].every(([, name]) => ["vehicle", "status", "url"].includes(name)),
  "Use somente os campos {vehicle}, {status} e {url}.");

const branding = z.strictObject({
  headline: optionalText(120),
  supportingText: optionalText(500),
  institutionalDescription: optionalText(1600),
});

export const settingsInput = z.strictObject({
  commercialName: z.string().trim().min(1).max(120), whatsappNumber: phoneInput.nullable(), branding: branding.optional(),
  telephone: phoneInput.nullable(), email, address: optionalText(300), businessHours: z.string().trim().max(500),
  instagramProfile: instagram, whatsappTemplate: template, interestEnabled: z.boolean(), revision: z.number().int().nonnegative(),
});

export const publicLeadInput = z.strictObject({
  trade:z.strictObject({brand:z.string().trim().min(1).max(80),model:z.string().trim().min(1).max(100),category:z.enum(["car","motorcycle","other"]),year:z.number().int().min(1886).max(new Date().getFullYear()+2),mileage:z.number().int().min(0).max(2147483647),condition:z.string().trim().min(1).max(800),photos:z.array(z.string().max(400000).base64()).max(2)}).optional(),
  organizationId: z.string().uuid(), submissionKey: z.string().uuid(), vehicleSlug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120).nullable(),
  upcomingArrivalId: z.string().uuid().nullable().optional().default(null),
  name: z.string().trim().min(1).max(120), phone: phoneInput, email: email, message: optionalText(2000),
  privacyAccepted: z.literal(true), honeypot: z.string().max(200).optional().default(""),
}).refine((value) => !(value.vehicleSlug && value.upcomingArrivalId), { message: "Escolha um único veículo ou chegada." });

export const leadListQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(100000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
  search: z.string().trim().max(120).optional(),
  status: z.enum(["new", "in_progress", "completed", "archived"]).optional(),
  vehicleId: z.string().uuid().optional(),
  upcomingArrivalId: z.string().uuid().optional(),
});
export const leadChangeInput = z.strictObject({
  revision: z.number().int().positive(), status: z.enum(["new", "in_progress", "completed", "archived"]),
  internalObservations: z.string().trim().max(4000).nullable().transform((value) => value || null),
});
export const uuid = z.string().uuid();
