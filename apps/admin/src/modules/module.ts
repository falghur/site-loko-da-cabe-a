import type { LucideIcon } from "lucide-react";
import type { Organization } from "../lib/auth-api";

export type AdminModule = {
  path: string;
  name: string;
  icon: LucideIcon;
  allows: (organization: Organization) => boolean;
  availability: string;
};
