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
const vehicleVideo = z.object({ id: z.uuid(), sourceType: z.enum(["upload", "youtube", "instagram"]), externalUrl: z.url().nullable(),
  title: z.string(), description: z.string().nullable(), transcript: z.string().nullable(), posterAlt: z.string().nullable(),
  posterUrl: z.string().nullable(), playbackUrl: z.string().nullable() });
const vehicle = z.object({
  visit:z.string().optional(),reduction:z.object({previous:dimension,date:z.string()}).nullish(),
  transparency:z.object({photoGroups:z.record(z.string(),z.string()).optional()}).catchall(z.unknown()).nullish(), demonstration: z.literal(false),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  category: z.string(), brand: z.string(), model: z.string(), version: z.string().nullable(),
  manufactureYear: dimension, modelYear: dimension, mileage: z.number().int().nonnegative(),
  color: z.string(), fuel: z.string(), transmission: z.string(), engine: z.string().nullable(),
  bodyType: z.string().nullable(), doors: dimension.nullable(), displacementCc: dimension.nullable(),
  price: z.number().int().positive().max(Number.MAX_SAFE_INTEGER), description: z.string(),
  status: z.enum(["available", "reserved", "sold"]), featured: z.boolean(), features: z.array(z.string()),
  cover: image, images: z.array(image).min(1).max(20),
  socialLinks: z.array(z.object({ type: z.enum(["instagram-post", "instagram-reel"]), url: instagramUrlSchema.transform(value => value.url), title: z.string().nullable() })).max(20).optional(),
  videos: z.array(vehicleVideo).max(10).optional(),
});
const publishedVideo = z.object({
  id: z.uuid(), sourceType: z.enum(["upload", "youtube", "instagram"]),
  externalUrl: z.url().nullable(), embedUrl: z.url().nullable(), title: z.string(), description: z.string().nullable(),
  category: z.enum(["testimonials","vehicles","upcoming_arrivals","institutional"]), featured: z.boolean(), displayOrder: z.number().int(),
  width: dimension.nullable(), height: dimension.nullable(), posterAlt: z.string().nullable(),
  posterUrl: z.string().nullable(), playbackUrl: z.string().nullable(),
});
const publishedVideoPage = z.object({ items: z.array(publishedVideo).max(100) });
const page = z.object({
  items: z.array(vehicle).max(100), page: dimension, pageSize: dimension.max(100), hasMore: z.boolean(),
});
const testimonialPage = z.object({ items: z.array(z.object({ id: z.uuid(), videoId: z.uuid(), title: z.string(), displayName: z.string().nullable(), description: z.string().nullable(),
  featured: z.boolean(), sourceType: z.enum(["upload", "youtube", "instagram"]), externalUrl: z.url().nullable(), posterAlt: z.string().nullable(),
  posterUrl: z.string().nullable(), playbackUrl: z.string().nullable(), transcript: z.string().nullable() })).max(200) });
const promotion = z.object({ enabled: z.literal(true), eyebrow: z.string(), heading: z.string(), description: z.string().nullable(), destinationUrl: z.url(),
  ctaLabel: z.string(), videoId: z.uuid(), sourceType: z.enum(["upload", "youtube", "instagram"]), externalUrl: z.string().nullable(),
  videoTitle: z.string(), posterAlt: z.string().nullable(), posterUrl: z.string().nullable(), playbackUrl: z.string().nullable() });
const arrivalPage = z.object({ items: z.array(z.object({ id: z.uuid(), title: z.string(), category: z.string().nullable(), brand: z.string().nullable(), model: z.string().nullable(),
  modelYear: z.number().nullable(), mileage: z.number().nullable(), description: z.string().nullable(), expectedOn: z.iso.date().nullable(), priceCents: z.number().nullable(),
  featured: z.boolean(), photos: z.array(z.object({ id: z.uuid(),alt: z.string(),displayOrder:z.number(),width:z.number(),height:z.number(),src:z.string() })),
  videos: z.array(z.object({ id: z.uuid(), sourceType: z.enum(["upload", "youtube", "instagram"]), title: z.string(), externalUrl: z.url().nullable(), posterAlt: z.string().nullable(), posterUrl: z.string().nullable(), playbackUrl: z.string().nullable() })) })) });
const visitSchedule = z.object({ enabled: z.boolean(), weekdays: z.array(z.number()), openingTime: z.string(), closingTime: z.string(), durationMinutes: z.number(),
  noticeHours: z.number(), advanceDays: z.number(), blockedDates: z.array(z.string()), timezone: z.literal("America/Sao_Paulo") });

export type LiveVehicle = z.infer<typeof vehicle>;
export type InventoryResult<T> =
  | { state: "ready"; data: T }
  | { state: "missing" | "unconfigured" | "unavailable" };

type Filters = Partial<Record<"search" | "category" | "bodyType" | "brand" | "model" | "status" | "minPrice" |
  "maxPrice" | "sort" | "page" | "pageSize" | "featured" | "onsite" | "newly" | "reduced" | "collection" | "transmission" | "fuel", string>>;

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

export async function liveTestimonials() {
  try {
    const org = publicOrganization();
    if (!org) return [];
    const url = new URL(`/public/automotive/${org}/testimonials`, process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN ?? "http://api:3000");
    const response = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: "error", cache: "no-store" });
    if (!response.ok) return [];
    const parsed = testimonialPage.safeParse(await response.json());
    return parsed.success ? parsed.data.items : [];
  } catch { return []; }
}

export async function liveVideos(filters: { placement?: "gallery" | "homepage"; category?: string } = {}) {
  try {
    const org = publicOrganization();
    if (!org) return [];
    const url = new URL(`/public/automotive/${org}/videos`, process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN ?? "http://api:3000");
    if (filters.placement) url.searchParams.set("placement", filters.placement);
    if (filters.category) url.searchParams.set("category", filters.category);
    const response = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: "error", cache: "no-store" });
    if (!response.ok) return [];
    const parsed = publishedVideoPage.safeParse(await response.json());
    return parsed.success ? parsed.data.items : [];
  } catch { return []; }
}

export async function livePromotion() {
  try {
    const org = publicOrganization(); if (!org) return null;
    const url = new URL(`/public/automotive/${org}/cross-promotion`, process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN ?? "http://api:3000");
    const response = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: "error", cache: "no-store" });
    if (!response.ok) return null;
    const parsed = promotion.safeParse(await response.json()); return parsed.success ? parsed.data : null;
  } catch { return null; }
}

export async function liveArrivals() {
  try { const org = publicOrganization(); if (!org) return [];
    const url = new URL(`/public/automotive/${org}/arrivals`, process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN ?? "http://api:3000");
    const response = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: "error", cache: "no-store" }); if (!response.ok) return [];
    const parsed = arrivalPage.safeParse(await response.json()); return parsed.success ? parsed.data.items : [];
  } catch { return []; }
}

export async function liveVisitSchedule() {
  try { const org = publicOrganization(); if (!org) return null;
    const url = new URL(`/public/automotive/${org}/visits/settings`, process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN ?? "http://api:3000");
    const response = await fetch(url, { signal: AbortSignal.timeout(2500), redirect: "error", cache: "no-store" }); if (!response.ok) return null;
    const parsed = visitSchedule.safeParse(await response.json()); return parsed.success && parsed.data.enabled ? parsed.data : null;
  } catch { return null; }
}

export async function discovery(){
 const org=publicOrganization();
 if(org)try{
 const res=await fetch(new URL("/public/automotive/"+org+"/discovery",process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN??"http://api:3000"),{cache:"no-store",signal:AbortSignal.timeout(2500),redirect:"error"});
 if(res.ok)return z.object({trade:z.boolean(),collections:z.array(z.object({id:z.uuid(),title:z.string(),description:z.string(),cover:z.string()}))}).parse(await res.json());
 }catch{/* Keep the existing catalog available during outages. */}
 return {trade:false,collections:[]};
}
