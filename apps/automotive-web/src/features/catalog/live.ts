import { z } from "zod";
import { instagramUrlSchema } from "@platform/automotive-contracts/instagram";

const dimension = z.number().int().positive();
const variant = z.object({ src: z.string(), width: dimension, height: dimension });
const image = variant.extend({
  id: z.uuid().optional(),
  alt: z.string().min(1),
  cover: z.boolean().optional(),
  variants: z.object({ main: variant, medium: variant, thumb: variant }).optional(),
});
const vehicle = z.object({
  demonstration: z.literal(false),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  category: z.string(), brand: z.string(), model: z.string(), version: z.string().nullable(),
  manufactureYear: dimension, modelYear: dimension, mileage: z.number().int().nonnegative(),
  color: z.string(), fuel: z.string(), transmission: z.string(), engine: z.string().nullable(),
  bodyType: z.string().nullable(), doors: dimension.nullable(), displacementCc: dimension.nullable(),
  price: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), description: z.string(),
  status: z.enum(["available", "reserved", "sold"]), featured: z.boolean(), features: z.array(z.string()),
  cover: image, images: z.array(image).min(1).max(20),
  socialLinks: z.array(z.object({ type: z.enum(["instagram-post", "instagram-reel"]), url: instagramUrlSchema.transform(value => value.url), title: z.string().nullable() })).max(20).optional(),
});
const page = z.object({
  items: z.array(vehicle).max(100), page: dimension, pageSize: dimension.max(100), hasMore: z.boolean(),
});

export type LiveVehicle = z.infer<typeof vehicle>;
export type InventoryResult<T> =
  | { state: "ready"; data: T }
  | { state: "missing" | "unconfigured" | "unavailable" };

type Filters = Partial<Record<"search" | "category" | "bodyType" | "brand" | "model" | "status" | "minPrice" |
  "maxPrice" | "sort" | "page" | "pageSize" | "featured", string>>;

export function publicOrganization() {
  const value = process.env.AUTOMOTIVE_PUBLIC_ORGANIZATION_ID?.trim();
  const parsed = z.uuid().safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function publicApiUrl(path: string, parameters: Record<string, string> = {}) {
  const organization = publicOrganization();
  if (!organization) return null;
  const query = new URLSearchParams({ ...parameters, organization });
  return new URL(`/public/automotive/vehicles${path}?${query}`, process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN ?? "http://api:3000");
}

async function read<T>(path: string, schema: z.ZodType<T>, filters: Filters, detail = false): Promise<InventoryResult<T>> {
  try {
    const url = publicApiUrl(path, filters);
    if (!url) return { state: "unconfigured" };
    const response = await fetch(url, { signal: AbortSignal.timeout(3500), redirect: "error", cache: "no-store" });
    if (detail && response.status === 404) return { state: "missing" };
    if (!response.ok) return { state: "unavailable" };
    const parsed = schema.safeParse(await response.json());
    return parsed.success ? { state: "ready", data: parsed.data } : { state: "unavailable" };
  } catch {
    return { state: "unavailable" };
  }
}

export const liveInventory = {
  brands: () => read("/options/brands", z.array(z.string()), {}),
  list: (filters: Filters = {}) => read("", page, filters),
  detail: (slug: string) => read("/" + encodeURIComponent(slug), vehicle, {}, true),
};
