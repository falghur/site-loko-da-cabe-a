import { z } from "zod";
import { adminRequest } from "../../../lib/auth-api";

const str = z.string();
const nullable = str.nullable();
const integer = z.number().int();
const numberOrNull = integer.nullable();
export const statuses = { available: "Disponível", reserved: "Reservado", sold: "Vendido" } as const;
export const publications = { draft: "Rascunho", published: "Publicado", hidden: "Oculto" } as const;
export const fuels = { flex: "Flex", gasoline: "Gasolina", diesel: "Diesel", hybrid: "Híbrido", electric: "Elétrico", ethanol: "Etanol", other: "Outro" };
export const transmissions = { manual: "Manual", automatic: "Automático", cvt: "CVT", other: "Outro" };
const status = z.enum(["available", "reserved", "sold"]);
const publication = z.enum(["draft", "published", "hidden"]);
const vehicle = z.object({
  id: str, revision: integer, stockCode: str, slug: nullable, category: nullable,
  brand: nullable, brandId: nullable, model: nullable, modelId: nullable, version: nullable,
  manufactureYear: numberOrNull, modelYear: numberOrNull, mileage: numberOrNull, price: numberOrNull,
  color: nullable, fuel: nullable, transmission: nullable, engine: nullable, description: nullable,
  bodyType: nullable, doors: numberOrNull, displacementCc: numberOrNull, licensePlate: nullable,
  featured: z.boolean(), equipment: z.array(z.object({ id: str, name: str })), featureIds: z.array(str), status, publication, coverId: nullable,
  createdAt: str, updatedAt: str, publishedAt: nullable, soldAt: nullable, archivedAt: nullable,
});
const catalogEntry = z.object({
  id: str, name: str, active: z.boolean(), brandId: str.optional(), brand: str.optional(),
  categories: z.array(str).optional(), category: nullable.optional(),
});
const category = z.object({ key: str, label: str, requiresBody: z.boolean(), requiresDisplacement: z.boolean() });
const socialLink = z.object({ id: str, contentType: z.enum(["post", "reel"]), url: str, title: nullable, order: integer });
const socialLinks = z.object({ revision: integer.optional(), items: z.array(socialLink) });
const snapshot = z.object({ status, publication, archived: z.boolean(), revision: integer, socialLinks: z.array(socialLink).optional() });
const event = z.object({
  id: str, actorName: nullable, event: str, createdAt: str, reason: nullable, previous: snapshot.nullable(), current: snapshot,
});
const settings = z.object({
  organizationId: str.optional(), commercialName: str, whatsappNumber: nullable,
  branding: z.object({ headline: nullable.optional(), supportingText: nullable.optional(), institutionalDescription: nullable.optional() }).default({}), telephone: nullable, email: nullable, address: nullable,
  businessHours: str, instagramProfile: nullable, whatsappTemplate: nullable, interestEnabled: z.boolean(), revision: integer,
  updatedAt: str.optional(), updatedBy: str.optional(),
});
const brandingMedia = z.object({ id: str, slot: z.enum(["logo", "hero", "institutional"]), alt: str, width: integer, height: integer, revision: integer });
const leadStatus = z.enum(["new", "in_progress", "completed", "archived"]);
// Historical submissions may predate version/manufactureYear in their stored snapshot.
// Keep those values absent instead of looking up mutable current vehicle data.
const leadVehicleSnapshot = z.object({
  brand: nullable.optional().default(null), model: nullable.optional().default(null), version: nullable.optional().default(null),
  manufactureYear: numberOrNull.optional().default(null), modelYear: numberOrNull.optional().default(null), status: status.optional(),
});
const lead = z.object({
  source: z.enum(["vehicle", "upcoming_arrival", "general"]).optional(), upcomingArrivalId: nullable.optional(), arrivalTitle: nullable.optional(),
  id: str, vehicleId: nullable, vehicleSnapshot: leadVehicleSnapshot.nullable(),
  name: str, phone: str, email: nullable, message: nullable, status: leadStatus, internalObservations: nullable,
  revision: integer, createdAt: str, updatedAt: str,
});
const leadPage = z.object({ items: z.array(lead), page: integer, pageSize: integer, hasMore: z.boolean(), total: integer });
const leadEvent = z.object({ id: str, event: str, actorId: nullable, previous: z.unknown().nullable(), current: z.unknown(), createdAt: str });
const leadDetail = lead.extend({ events: z.array(leadEvent) });
const leadVehicles = z.array(z.object({ id: str, snapshot: leadVehicleSnapshot }));
function page<T>(item: z.ZodType<T>) {
  return z.object({ items: z.array(item), page: integer, pageSize: integer, hasMore: z.boolean() });
}
const gallery = z.object({
  revision: integer,
  items: z.array(z.object({ id: str, order: integer, alt: str, cover: z.boolean() })),
});
export type Gallery = z.infer<typeof gallery>;

export type Vehicle = z.infer<typeof vehicle>;
export type Entry = z.infer<typeof catalogEntry>;
export type Category = z.infer<typeof category>;
export type Catalog = "brands" | "models" | "features";
export type Status = z.infer<typeof status>;
export type VehicleAction = "publish" | "hide" | "archive" | "status" | "correct-status";
export type CommercialSettings = z.infer<typeof settings>;
export type Lead = z.infer<typeof lead>;
export type LeadStatus = z.infer<typeof leadStatus>;
type Parameters = Record<string, string | number | undefined>;

export function inventoryApi(org: string, csrf: string) {
  const root = `/admin/automotive/${encodeURIComponent(org)}`;
  async function send<T>(path: string, schema: z.ZodType<T>, init?: RequestInit) {
    return schema.parse(await (await adminRequest(root + path, init)).json());
  }
  function read<T>(path: string, schema: z.ZodType<T>, params: Parameters, signal: AbortSignal) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value !== undefined && value !== "") query.set(key, String(value));
    return send(path + (query.size ? "?" + query : ""), schema, { signal });
  }
  function write<T>(path: string, schema: z.ZodType<T>, method: string, body: object) {
    return send(path, schema, { method, headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf }, body: JSON.stringify(body) });
  }
  return {
    list: (params: Parameters, signal: AbortSignal) => read("/vehicles", page(vehicle), params, signal),
    detail: (id: string, signal: AbortSignal) => read(`/vehicles/${id}`, vehicle, {}, signal),
    gallery: (id: string, signal: AbortSignal) => read(`/vehicles/${id}/photos`, gallery, {}, signal),
    editGallery: (id: string, body: object) => write(`/vehicles/${id}/photos`, gallery, "PATCH", body),
    photoUrl: (id: string, photo: string) => root + `/vehicles/${id}/photos/${photo}/thumb`,
    uploadPhoto: (id: string, revision: number, file: File, progress: (value: number) => void) =>
      new Promise<Gallery>((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open("POST", root + `/vehicles/${id}/photos?revision=${revision}`);
        request.setRequestHeader("X-CSRF-Token", csrf);
        request.responseType = "json";
        request.timeout = 120_000;
        request.upload.onprogress = (event) => {
          if (event.lengthComputable) progress(Math.round(100 * event.loaded / event.total));
        };
        request.onerror = request.ontimeout = request.onabort = () => reject(new Error("Envio da foto interrompido."));
        request.onload = () => {
          if (request.status < 200 || request.status >= 300) {
            const failure = z.object({ erro: str }).safeParse(request.response);
            reject(new Error(failure.success ? failure.data.erro : "Não foi possível enviar a foto."));
            return;
          }
          const result = gallery.safeParse(request.response);
          if (result.success) resolve(result.data);
          else reject(new Error("Resposta de upload inválida."));
        };
        const form = new FormData();
        form.append("photo", file);
        request.send(form);
      }),
    history: (id: string, index: number, signal: AbortSignal) => read(`/vehicles/${id}/history`, page(event), { page: index }, signal),
    categories: (signal: AbortSignal) => read("/catalog/categories", z.array(category), {}, signal),
    catalog: (kind: Catalog, params: Parameters, signal: AbortSignal) => read(`/catalog/${kind}`, page(catalogEntry), params, signal),
    save: (body: object, id?: string) => write(id ? `/vehicles/${id}` : "/vehicles", vehicle, id ? "PATCH" : "POST", body),
    action: (id: string, name: VehicleAction, body: object) => write(`/vehicles/${id}/${name}`, vehicle, "POST", body),
    socialLinks: (id: string, signal: AbortSignal) => read(`/vehicles/${id}/social-links`, socialLinks, {}, signal),
    saveSocialLink: (id: string, body: object) => write(`/vehicles/${id}/social-links`, socialLinks, "POST", body),
    updateSocialLink: (id: string, link: string, body: object) => write(`/vehicles/${id}/social-links/${link}`, socialLinks, "PATCH", body),
    deleteSocialLink: (id: string, link: string, revision: number) => write(`/vehicles/${id}/social-links/${link}`, socialLinks, "DELETE", { revision }),
    reorderSocialLinks: (id: string, body: object) => write(`/vehicles/${id}/social-links/reorder`, socialLinks, "PUT", body),
    saveEntry: (kind: Catalog, body: object, id?: string) => write(`/catalog/${kind}${id ? "/" + id : ""}`, catalogEntry, id ? "PUT" : "POST", body),
    deactivate: (kind: Catalog, id: string) => write(`/catalog/${kind}/${id}/deactivate`, catalogEntry, "POST", {}),
    seed: () => write("/catalog/starter", z.object({ modelsCreated: integer }), "POST", {}),
    settings: (signal: AbortSignal) => read("/settings", settings.nullable(), {}, signal),
    saveSettings: (body: object) => write("/settings", settings, "PUT", body),
    brandingMedia: (signal: AbortSignal) => read("/settings/branding", z.array(brandingMedia), {}, signal),
    brandingMediaUrl: (slot: string, variant: string) => root + `/settings/branding/${slot}/${variant}`,
    uploadBrandingMedia: async (slot: string, revision: number, id: string | undefined, alt: string, file: File) => {
      const query = new URLSearchParams({ revision: String(revision), alt, authorized: "true" });
      if (id) query.set("id", id);
      const form = new FormData(); form.append("photo", file);
      const response = await adminRequest(`${root}/settings/branding/${slot}?${query}`, {
        method: "POST", headers: { "X-CSRF-Token": csrf }, body: form,
      });
      return z.array(brandingMedia).parse(await response.json());
    },
    removeBrandingMedia: async (slot: string, id: string, revision: number) => {
      const query = new URLSearchParams({ id, revision: String(revision) });
      const response = await adminRequest(`${root}/settings/branding/${slot}?${query}`, {
        method: "DELETE", headers: { "X-CSRF-Token": csrf },
      });
      return z.array(brandingMedia).parse(await response.json());
    },
    leads: (params: Parameters, signal: AbortSignal) => read("/leads", leadPage, params, signal),
    leadVehicles: (signal: AbortSignal) => read("/leads/vehicles", leadVehicles, {}, signal),
    lead: (id: string, signal: AbortSignal) => read(`/leads/${id}`, leadDetail, {}, signal),
    updateLead: (id: string, body: object) => write(`/leads/${id}`, lead, "PUT", body),
  };
}
