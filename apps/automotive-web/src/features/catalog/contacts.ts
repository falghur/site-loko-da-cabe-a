import { z } from "zod";
import { publicOrganization } from "./live";

export const publicCommercialSettings = z.object({
  commercialName: z.string().min(1).max(120), whatsappNumber: z.string().regex(/^\+[1-9]\d{7,14}$/),
  telephone: z.string().nullable(), email: z.string().nullable(), address: z.string().nullable(),
  businessHours: z.string(), instagramProfile: z.string().nullable(), whatsappTemplate: z.string().nullable(), interestEnabled: z.boolean(),
});
export type PublicCommercialSettings = z.infer<typeof publicCommercialSettings>;
export type ContactSettingsResult = { state: "ready"; data: PublicCommercialSettings | null } | { state: "unconfigured" | "unavailable" };

export async function liveContactSettings(): Promise<ContactSettingsResult> {
  const organization = publicOrganization();
  if (!organization) return { state: "unconfigured" };
  try {
    const origin = process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN ?? "http://api:3000";
    const response = await fetch(new URL(`/public/automotive/settings?organization=${encodeURIComponent(organization)}`, origin),
      { signal: AbortSignal.timeout(3500), redirect: "error", cache: "no-store" });
    if (!response.ok) return { state: "unavailable" };
    const result = z.object({ settings: publicCommercialSettings.nullable() }).safeParse(await response.json());
    return result.success ? { state: "ready", data: result.data.settings } : { state: "unavailable" };
  } catch { return { state: "unavailable" }; }
}

export function vehicleWhatsAppUrl(settings: PublicCommercialSettings, vehicle: {
  brand: string; model: string; version: string | null; manufactureYear: number; modelYear: number; status: "available" | "reserved" | "sold"; slug: string;
}, origin: string) {
  const name = [vehicle.brand, vehicle.model, vehicle.version].filter(Boolean).join(" ");
  const url = new URL(`/veiculos/${encodeURIComponent(vehicle.slug)}/`, origin).href;
  const status = vehicle.status === "sold" ? "vendido; quero consultar veículos semelhantes"
    : vehicle.status === "reserved" ? "reservado; gostaria de confirmar a situação atual, sem presumir disponibilidade"
      : "disponível; gostaria de receber informações";
  const defaultMessage = vehicle.status === "sold" ? `Olá! Procuro veículos semelhantes a ${name} (${vehicle.manufactureYear}/${vehicle.modelYear}).`
    : vehicle.status === "reserved" ? `Olá! Gostaria de informações sobre ${name} (${vehicle.manufactureYear}/${vehicle.modelYear}). Sei que está reservado e gostaria de confirmar a situação atual.`
      : `Olá! Gostaria de informações sobre ${name} (${vehicle.manufactureYear}/${vehicle.modelYear}).`;
  const custom = settings.whatsappTemplate?.replaceAll("{vehicle}", name).replaceAll("{status}", status).replaceAll("{url}", url);
  const message = [defaultMessage, custom, url].filter(Boolean).join("\n");
  return `https://wa.me/${settings.whatsappNumber.slice(1)}?text=${encodeURIComponent(message)}`;
}

export function genericWhatsAppUrl(settings: PublicCommercialSettings) {
  const defaultMessage = "Olá! Gostaria de falar com a equipe.";
  const custom = settings.whatsappTemplate?.replaceAll("{vehicle}", "atendimento").replaceAll("{status}", "contato geral").replaceAll("{url}", "");
  const message = [defaultMessage, custom].filter(Boolean).join("\n");
  return `https://wa.me/${settings.whatsappNumber.slice(1)}?text=${encodeURIComponent(message)}`;
}
