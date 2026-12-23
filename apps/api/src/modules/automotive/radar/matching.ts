import { publicBodyTypes } from "../inventory/contracts.js";

export type RadarCriteria = {
  reducedSlug?:string;
  category: string;
  brand?: string;
  model?: string;
  version?: string;
  minYear?: number;
  maxYear?: number;
  minPrice?: number;
  maxPrice?: number;
  maxMileage?: number;
  transmission?: string;
  fuel?: string;
  bodyType?: string;
};

export type RadarVehicle = {
  slug?:string; reduced?:boolean;
  category: string | null;
  brand: string | null;
  model: string | null;
  version: string | null;
  modelYear: number | null;
  price: number | null;
  mileage: number | null;
  transmission: string | null;
  fuel: string | null;
  bodyType: string | null;
  publication: string;
  status: string;
  archivedAt: unknown;
};

const normalize = (value: string) =>
  value.normalize("NFKD").replace(/\p{M}/gu, "").trim().toLowerCase().replace(/\s+/gu, " ");

function bodyType(value: string) {
  const normalized = normalize(value);
  return Object.entries(publicBodyTypes).find(([, aliases]) =>
    aliases.some(alias => normalize(alias) === normalized))?.[0] ?? normalized;
}

export function matchVehicle(criteria: RadarCriteria, vehicle: RadarVehicle, allowSimilar: boolean) {
  if (vehicle.publication !== "published" || vehicle.status !== "available" ||
    vehicle.archivedAt !== null || vehicle.category !== criteria.category) return null;

  if(criteria.reducedSlug&&(!vehicle.reduced||vehicle.slug!==criteria.reducedSlug))return null;
  const strict = [
    ["Ano do modelo", criteria.minYear !== undefined || criteria.maxYear !== undefined,
      vehicle.modelYear !== null && vehicle.modelYear >= (criteria.minYear ?? 0) && vehicle.modelYear <= (criteria.maxYear ?? Infinity)],
    ["Preço", criteria.minPrice !== undefined || criteria.maxPrice !== undefined,
      vehicle.price !== null && vehicle.price >= (criteria.minPrice ?? 0) && vehicle.price <= (criteria.maxPrice ?? Infinity)],
    ["Quilometragem", criteria.maxMileage !== undefined, vehicle.mileage !== null && vehicle.mileage <= (criteria.maxMileage ?? Infinity)],
    ["Câmbio", criteria.transmission !== undefined, criteria.transmission === vehicle.transmission],
    ["Combustível", criteria.fuel !== undefined, criteria.fuel === vehicle.fuel],
    ["Carroceria", criteria.bodyType !== undefined,
      criteria.bodyType !== undefined && vehicle.bodyType !== null && bodyType(criteria.bodyType) === bodyType(vehicle.bodyType)],
  ] as const;
  if (strict.some(([, selected, matches]) => selected && !matches)) return null;

  const reasons = ["Tipo de veículo", ...strict.filter(([, selected]) => selected).map(([name]) => name)];
  const relaxed: string[] = [];
  for (const [label, key] of [["Marca", "brand"], ["Modelo", "model"], ["Versão", "version"]] as const) {
    const requested = criteria[key];
    if (requested === undefined) continue;
    const actual = vehicle[key];
    if (actual === null) return null;
    if (normalize(requested) === normalize(actual)) reasons.push(label);
    else relaxed.push(label);
  }

  if (!relaxed.length) return { kind: "EXACT" as const, reasons };
  // Price or mileage alone says little about whether vehicles serve the same use.
  const sharesVehicleCharacteristic = strict.some(([name, selected]) =>
    selected && ["Ano do modelo", "Câmbio", "Combustível", "Carroceria"].includes(name));
  if (!allowSimilar || reasons.length < 3 || !sharesVehicleCharacteristic) return null;
  return { kind: "SIMILAR" as const, reasons: [...reasons, ...relaxed.map(label => `${label} diferente da busca`)] };
}
