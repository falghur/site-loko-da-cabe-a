export const carbonRoot = "/laboratorio/carbono";
const routes = new Set(["/", "/veiculos/", "/radar/", "/o-que-vem-por-ai/", "/agendar-visita/", "/contato/", "/videos/", "/privacidade/"]);

export function isCarbonDestination(path: string): boolean {
  const normalized = path.endsWith("/") ? path : path + "/";
  return routes.has(normalized) || /^\/veiculos\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(normalized);
}
