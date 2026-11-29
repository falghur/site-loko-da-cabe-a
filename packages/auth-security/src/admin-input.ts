import { Buffer } from "node:buffer";

export function normalizeAdminEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidAdminEmail(value: string): boolean {
  const normalized = normalizeAdminEmail(value);
  const [localPart, domain] = normalized.split("@");
  const labels = domain?.split(".") ?? [];
  return (
    normalized.split("@").length === 2 &&
    Buffer.byteLength(normalized, "utf8") <= 254 &&
    Boolean(localPart) &&
    Boolean(domain) &&
    localPart!.length <= 64 &&
    !localPart!.startsWith(".") &&
    !localPart!.endsWith(".") &&
    !localPart!.includes("..") &&
    /^[a-z0-9.!#$%&'*+/=?^_{}|~-]+$/i.test(localPart!) &&
    labels.length >= 2 &&
    labels.at(-1)!.length >= 2 &&
    labels.every((label) => label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label))
  );
}

export function validateAdminPassword(value: string): string | undefined {
  const bytes = Buffer.byteLength(value, "utf8");
  if (bytes < 14) return "A senha deve ter pelo menos 14 bytes.";
  if (bytes > 1_024) return "A senha excede o tamanho permitido.";
  return undefined;
}
