import type { APIRoute } from "astro";
import { configuredPublicOrigin, indexingEnabled } from "../lib/public-seo";

export const prerender = false;

export const GET: APIRoute = () => {
  const sitemap = indexingEnabled() ? `Sitemap: ${configuredPublicOrigin()}/sitemap.xml\n` : "";
  return new Response(`User-agent: *\nDisallow: /admin\nDisallow: /api/\n${sitemap}`, {
    headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
  });
};
