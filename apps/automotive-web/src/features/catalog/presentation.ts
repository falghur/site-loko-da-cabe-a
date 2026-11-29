import type { PriceInCents, PublicVehicle, VehicleBodyType, VehicleStatus, VehicleSocialLink } from "./vehicle";
import { parseInstagramPublication } from "@platform/automotive-contracts/instagram";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const integer = new Intl.NumberFormat("pt-BR");

const fuelLabels = { flex: "Flex", gasoline: "Gasolina", diesel: "Diesel", hybrid: "Híbrido", electric: "Elétrico" };
const transmissionLabels = { manual: "Manual", automatic: "Automático", cvt: "CVT" };

export const bodyTypeLabels: Record<VehicleBodyType, string> = {
  sedan: "Sedã", suv: "SUV", hatchback: "Hatchback", pickup: "Picape",
};
export const statusLabels: Record<VehicleStatus, string> = {
  available: "Disponível", reserved: "Reservado", sold: "Vendido",
};

export function formatBrlFromCents(price: PriceInCents): string {
  return brl.format(price / 100);
}

export function vehicleSpecs(vehicle: Pick<PublicVehicle, "manufactureYear" | "modelYear" | "mileage"> & { fuel?: string; transmission?: string }) {
  const { manufactureYear, modelYear, mileage, transmission, fuel } = vehicle;
  return [
    { label: "Ano / modelo", value: manufactureYear && modelYear ? `${manufactureYear} / ${modelYear}` : undefined },
    { label: "Quilometragem", value: mileage === undefined ? undefined : `${integer.format(mileage)} km` },
    { label: "Câmbio", value: transmission && Object.entries(transmissionLabels).find(([key]) => key === transmission)?.[1] },
    { label: "Combustível", value: fuel && Object.entries(fuelLabels).find(([key]) => key === fuel)?.[1] },
  ].filter(({ value }) => value !== undefined);
}

export function vehiclePath(slug: string): string {
  return `/veiculos/${encodeURIComponent(slug)}/`;
}

export function validInstagramLinks(links: readonly VehicleSocialLink[] = []) {
  const seen = new Set<string>();
  return links.flatMap((link) => {
    const { type, url } = link;
    const parsed = parseInstagramPublication(url);
    if (!parsed || parsed.contentType !== (type === "instagram-post" ? "post" : "reel") || seen.has(parsed.url)) return [];
    seen.add(parsed.url);
    return [{ ...link, url: parsed.url }];
  });
}
