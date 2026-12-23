import { BadRequestException } from "@nestjs/common";
import { z } from "zod";

const text = (max: number) => z.string().trim().min(1).max(max);
export const uuid = z.uuid().transform((value) => value.toLowerCase());
export const slug = z.string().max(120).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const category = z.string().regex(/^[a-z][a-z_]{1,31}$/);
export const commercialStatus = z.enum(["available", "reserved", "sold"]);
export const publicationStatus = z.enum(["draft", "published", "hidden"]);
const amount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const year = z.number().int().min(1886).refine((value) => value <= new Date().getUTCFullYear() + 2);
const stockCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{0,63}$/);

export const vehicleFields = z.strictObject({
  slug: slug.nullable(), category: category.nullable(), brandId: uuid.nullable(), modelId: uuid.nullable(),
  version: text(100).nullable(), manufactureYear: year.nullable(), modelYear: year.nullable(),
  mileage: z.number().int().min(0).max(2147483647).nullable(), price: amount.nullable(),
  color: text(70).nullable(), fuel: z.enum(["flex", "gasoline", "diesel", "hybrid", "electric", "ethanol", "other"]).nullable(),
  transmission: z.enum(["manual", "automatic", "cvt", "other"]).nullable(), engine: text(100).nullable(),
  description: text(6000).nullable(), bodyType: text(50).nullable(),
  doors: z.number().int().min(1).max(8).nullable(),
  displacementCc: z.number().int().min(1).max(100000).nullable(),
  licensePlate: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{5,12}$/).nullable(),
  featured: z.boolean(),
}).partial();

const revision = z.number().int().positive().max(2147483646);
export const draft = vehicleFields.extend({ stockCode: stockCode.optional(), featureIds: z.array(uuid).max(50).optional() });
export const patch = vehicleFields.extend({ revision, featureIds: z.array(uuid).max(50).optional() });
export const action = z.strictObject({ revision });
export const statusAction = action.extend({ status: commercialStatus });
export const correction = statusAction.extend({ reason: text(500) });
const boolQuery = z.enum(["true", "false"]).transform((value) => value === "true");
const integerQuery = z.string().regex(/^\d+$/).transform(Number).pipe(amount);
export const pagination = {
  page: integerQuery.pipe(z.number().min(1).max(10000)).optional().default(1),
  pageSize: integerQuery.pipe(z.number().min(1).max(100)).optional().default(20),
};
const filters = {
  ...pagination, search: text(100).optional(), category: category.optional(),
  status: commercialStatus.optional(), minPrice: integerQuery.optional(), maxPrice: integerQuery.optional(),
  sort: z.enum(["recent", "price-asc", "price-desc", "availability"]).optional(),
};
export const publicBodyTypes = {
  sedan: ["sedã", "seda", "sedan"], hatch: ["hatch", "hatchback"], perua: ["perua", "station wagon", "wagon"],
  suv: ["suv"], picape: ["picape", "pickup", "pick-up"], cupe: ["cupê", "cupe", "coupe"],
  conversivel: ["conversível", "conversivel", "cabriolet"], minivan: ["minivan"], van: ["van"], utilitario: ["utilitário", "utilitario"],
} as const;
const publicBodyType = z.enum(Object.keys(publicBodyTypes) as [keyof typeof publicBodyTypes, ...(keyof typeof publicBodyTypes)[]]);
export const publicList = z.strictObject({ ...filters, organization: uuid, onsite:boolQuery.optional(), reduced:boolQuery.optional(), newly:boolQuery.optional(), collection:uuid.optional(), transmission:vehicleFields.shape.transmission.unwrap().unwrap().optional(), fuel:vehicleFields.shape.fuel.unwrap().unwrap().optional(), bodyType: publicBodyType.optional(), featured: boolQuery.optional(), brand: text(100).optional(), model: text(100).optional() })
  .refine((value) => value.minPrice === undefined || value.maxPrice === undefined || value.minPrice <= value.maxPrice);
export const adminList = z.strictObject({
  ...filters, brandId: uuid.optional(), modelId: uuid.optional(),
  publication: publicationStatus.optional(), archived: boolQuery.optional(),
}).refine((value) => value.minPrice === undefined || value.maxPrice === undefined || value.minPrice <= value.maxPrice);
export const publicOrg = z.strictObject({ organization: uuid });
export const catalogList = z.strictObject({ ...pagination, search: text(100).optional(), active: boolQuery.optional(), category: category.optional(), brandId: uuid.optional() });
export const catalogKind = z.enum(["brands", "models", "features"]);
export const brandInput = z.strictObject({ name: text(100), active: z.boolean().optional() });
export const modelInput = brandInput.extend({ brandId: uuid, categories: z.array(category).min(1).max(32) });
export const featureInput = brandInput.extend({ category: category.nullable().optional() });

export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new BadRequestException({ message: "Dados inválidos.", fields: [...new Set(result.error.issues.map(({ path }) => path.join(".") || "consulta"))] });
  }
  return result.data;
}

export function normalizedName(name: string) {
  const normalized = name.normalize("NFKD").replace(/\p{M}/gu, "").trim().replace(/\s+/g, " ").toLowerCase();
  if (!normalized) throw new BadRequestException("Nome inválido.");
  return normalized;
}

export const dashboardFilters = z.strictObject({
  publication: publicationStatus.optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
}).refine(({ from, to }) => !from && !to || !!from && !!to && from >= "0001-01-01" &&
  from <= to && Date.parse(to) - Date.parse(from) <= 1096 * 86400000);
