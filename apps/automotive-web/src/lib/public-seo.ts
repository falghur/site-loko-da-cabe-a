export function configuredPublicOrigin(value = process.env.AUTOMOTIVE_PUBLIC_ORIGIN ?? import.meta.env.AUTOMOTIVE_PUBLIC_ORIGIN): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && value === url.origin && url.hostname.includes(".") &&
        !url.hostname.endsWith(".localhost") && !url.port) return url.origin;
  } catch {
    // Omit absolute metadata until the operator supplies a valid origin.
  }
  return undefined;
}

export function indexingEnabled() {
  return process.env.AUTOMOTIVE_PUBLIC_INDEXING === "true" && Boolean(configuredPublicOrigin());
}

export function isIndexablePublicPath(path: string) {
  return indexingEnabled() && (path === "/" || path === "/veiculos/" || path === "/sobre/" || /^\/veiculos\/[a-z0-9]+(?:-[a-z0-9]+)*\/$/.test(path));
}
