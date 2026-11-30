declare const priceInCentsBrand: unique symbol;

export type PriceInCents = number & { readonly [priceInCentsBrand]: true };

export type VehicleStatus = "available" | "reserved" | "sold";
export type VehicleBodyType = "sedan" | "suv" | "hatchback" | "pickup";
export type VehicleFuel = "flex" | "gasoline" | "diesel" | "hybrid" | "electric";
export type VehicleTransmission = "manual" | "automatic" | "cvt";

export interface VehicleImage {
  src: string;
  alt: string;
  width: number;
  height: number;
}

export interface VehicleSocialLink {
  type: "instagram-post" | "instagram-reel";
  url: string;
  title?: string | null;
}

export interface VehicleVideo {
  id: string;
  sourceType: "upload" | "youtube" | "instagram";
  externalUrl: string | null;
  title: string;
  description: string | null;
  transcript: string | null;
  posterAlt: string | null;
  posterUrl: string | null;
  playbackUrl: string | null;
}

/** Published presentation fields. Internal inventory, account and cost data stay server-side. */
export interface PublicVehicle {
  demonstration: boolean;
  slug: string;
  brand: string;
  model: string;
  version?: string;
  manufactureYear?: number;
  modelYear?: number;
  mileage?: number;
  fuel?: VehicleFuel;
  transmission?: VehicleTransmission;
  color?: string;
  bodyType: VehicleBodyType;
  /** Integer amount in Brazilian centavos. */
  price?: PriceInCents;
  description?: string;
  images: readonly VehicleImage[];
  socialLinks?: readonly VehicleSocialLink[];
  videos?: readonly VehicleVideo[];
  status: VehicleStatus;
  featured: boolean;
}

export function priceInCents(value: number): PriceInCents {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError("Vehicle price must be a non-negative integer in centavos.");
  }

  return value as PriceInCents;
}
