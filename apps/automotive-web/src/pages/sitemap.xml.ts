import type { APIRoute } from "astro";
import { configuredPublicOrigin, indexingEnabled } from "../lib/public-seo";
import { liveInventory } from "../features/catalog/live";
import { vehiclePath } from "../features/catalog/presentation";

export const prerender = false;

export const GET: APIRoute = async () => {
  const origin = configuredPublicOrigin();
  const headers = { "Cache-Control": "no-store" };
  if (!origin || !indexingEnabled()) return new Response(null, { status: 404, headers });
  const paths = new Set(["/", "/veiculos/", "/sobre/"]);
  for (let page = 1; page <= 20; page++) {
    const result = await liveInventory.list({ page: String(page), pageSize: "100", sort: "recent" });
    if (result.state !== "ready" || (page === 20 && result.data.hasMore)) {
      return new Response(null, { status: 503, headers });
    }
    for (const { slug } of result.data.items) paths.add(vehiclePath(slug));
    if (!result.data.hasMore) break;
  }
  const urls = [...paths].map((path) => new URL(path, origin).href);

  const entries = urls.map((url) => {
    const escaped = url.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    return `<url><loc>${escaped}</loc></url>`;
  });
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join("")}</urlset>`,
    { headers: { ...headers, "Content-Type": "application/xml; charset=utf-8" } },
  );
};
