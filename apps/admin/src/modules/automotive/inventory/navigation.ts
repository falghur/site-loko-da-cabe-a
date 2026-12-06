import type { Organization } from "../../../lib/auth-api";
import type { Catalog } from "./api";

export function can(organization: Organization | null, permission: string) {
  return Boolean(organization?.automotiveAccess && organization.permissions.includes("automotive." + permission));
}

export const catalogLabels = { brands: "Marcas", models: "Modelos", features: "Equipamentos" };
export const kinds = ["brands", "models", "features"] as const satisfies readonly Catalog[];
export function inventoryLinks(org: Organization | null) {
  return [
    ...(can(org, "vehicles.read") ? [{ path: "/automotive" + "/vehicles", name: "Estoque" }]
      : can(org, "vehicles.create") ? [{ path: "/automotive" + "/vehicles/new", name: "Novo veículo" }] : []),
    ...(can(org, "settings.read") || can(org, "settings.manage") ? [{ path: "/automotive/settings", name: "Dados comerciais" }] : []),
    ...(can(org, "leads.read") ? [{ path: "/automotive/leads", name: "Interessados" }] : []),
    ...(can(org, "leads.read") ? [{ path: "/automotive/radar", name: "Radar de demanda" }] : []),
    ...(can(org, "videos.read") || can(org, "videos.manage") ? [{ path: "/automotive/videos", name: "Vídeos" }] : []),
    ...(can(org, "settings.read") || can(org, "settings.manage") ? [{ path: "/automotive/cross-promotion", name: "Divulgação da escola" }] : []),
    ...(can(org, "testimonials.read") || can(org, "testimonials.manage") ? [{ path: "/automotive/testimonials", name: "Depoimentos" }] : []),
    ...(can(org, "arrivals.read") || can(org, "arrivals.manage") ? [{ path: "/automotive/arrivals", name: "Próximas chegadas" }] : []),
    ...(can(org, "visits.read") || can(org, "visits.manage") ? [{ path: "/automotive/visits", name: "Agendamentos" }] : []),
    ...(can(org, "catalog.read") ? kinds.map((kind) => ({ path: "/automotive" + "/catalog/" + kind, name: catalogLabels[kind] })) : []),
  ];
}
