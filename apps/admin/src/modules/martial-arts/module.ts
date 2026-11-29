import { BookOpen } from "lucide-react";
import type { AdminModule } from "../module";

export const martialArts = {
  path: "/martial-arts",
  name: "Martial Arts",
  icon: BookOpen,
  allows: (organization) => organization.kind === "martial_arts",
  availability: "Gestão local de conteúdo escolar, pessoas, turmas e operações.",
} satisfies AdminModule;
