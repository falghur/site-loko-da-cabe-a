import { CarFront } from "lucide-react";
import type { AdminModule } from "../module";

export const automotive = {
  path: "/automotive",
  name: "Automotive",
  icon: CarFront,
  allows: (organization) => organization.automotiveAccess,
  availability: "O estoque e os catálogos aparecem conforme suas permissões na organização ativa.",
} satisfies AdminModule;
