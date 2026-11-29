import { z } from "zod";

export const INSTAGRAM_URL_MAX_LENGTH = 2048;
export const INSTAGRAM_TITLE_MAX_LENGTH = 120;
export type InstagramContentType = "post" | "reel";
export type InstagramPublication = { url: string; contentType: InstagramContentType };

const hosts = new Set(["instagram.com", "www.instagram.com"]);
const pathPattern = /^\/(p|reel)\/([A-Za-z0-9_-]{1,128})\/?$/u;

export function parseInstagramPublication(value: string): InstagramPublication | null {
  if (value.length > INSTAGRAM_URL_MAX_LENGTH) return null;

  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "https:" || !hosts.has(parsed.hostname) || parsed.username || parsed.password || parsed.port) {
      return null;
    }
    const match = pathPattern.exec(parsed.pathname);
    if (!match) return null;
    const contentType = match[1] === "p" ? "post" : "reel";
    return { contentType, url: `https://www.instagram.com/${contentType === "post" ? "p" : "reel"}/${match[2]}/` };
  } catch {
    return null;
  }
}

export const instagramUrlSchema = z.string().trim().min(1).max(INSTAGRAM_URL_MAX_LENGTH).transform((value, context) => {
  const publication = parseInstagramPublication(value);
  if (!publication) {
    context.addIssue({ code: "custom", message: "Informe um link HTTPS de publicação ou Reel do Instagram." });
    return z.NEVER;
  }
  return publication;
});

export const instagramTitleSchema = z.string().trim().max(INSTAGRAM_TITLE_MAX_LENGTH)
  .transform((value) => value || null).nullable().optional();
