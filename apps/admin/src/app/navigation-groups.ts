import { CalendarDays, CarFront, ClipboardList, Dumbbell, Globe, GraduationCap, Megaphone, Settings, ShoppingBag, Users, Wallet } from "lucide-react";

type Entry = { name: string; path: string };
const automotiveGroups = [
  ["Estoque", CarFront, ["vehicles", "catalog"]],
  ["Comercial", ClipboardList, ["leads", "visits", "radar"]],
  ["Próximas chegadas", CalendarDays, ["arrivals"]],
  ["Mídia", Globe, ["videos", "testimonials"]],
  ["Site institucional", Globe, ["cross-promotion"]],
  ["Configurações", Settings, ["settings"]],
] as const;
const schoolGroups = [
  ["Acadêmico", GraduationCap, ["students", "enrollments", "classes", "attendance", "disciplines", "instructors", "graduation", "exams", "academic-assessments", "achievements"]],
  ["Financeiro", Wallet, ["plans", "finance", "reports"]],
  ["Treinamento", Dumbbell, ["training-library", "training-routines"]],
  ["Eventos", CalendarDays, ["events", "certificates"]],
  ["Loja", ShoppingBag, ["store"]],
  ["Comunicação", Megaphone, ["inquiries", "announcements"]],
  ["Site institucional", Globe, ["gallery", "videos", "cross-promotion"]],
  ["Portal do aluno", Users, ["portal-access"]],
  ["Configurações", Settings, ["settings"]],
] as const;

export function navigationGroups(base: string, entries: Entry[]) {
  const groups = base === "/automotive" ? automotiveGroups : schoolGroups;
  return groups.map(([name, Icon, prefixes]) => ({
    name, Icon, entries: entries.filter(({ path }) => prefixes.some(prefix =>
      path === base + "/" + prefix || path.startsWith(base + "/" + prefix + "/"))),
  })).filter(group => group.entries.length > 0);
}
