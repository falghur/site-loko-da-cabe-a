import { vehicles } from "../../data/vehicles";
import type { PublicVehicle } from "./vehicle";

interface PublicVehicleSource {
  list(): Promise<readonly PublicVehicle[]>;
  getBySlug(slug: string): Promise<PublicVehicle | null>;
}

// Replace this adapter explicitly when an authorized public API exists. Never fall back
// to these fixtures when an operational source fails.
export const vehicleSource: PublicVehicleSource = {
  async list() {
    return vehicles;
  },
  async getBySlug(slug) {
    return vehicles.find((vehicle) => vehicle.slug === slug) ?? null;
  },
};
