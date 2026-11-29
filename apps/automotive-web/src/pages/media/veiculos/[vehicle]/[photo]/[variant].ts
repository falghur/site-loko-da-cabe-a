import type { APIRoute } from "astro";
import { z } from "zod";
import { publicApiUrl } from "../../../../../features/catalog/live";

export const prerender = false;

const path = z.object({ vehicle: z.uuid(), photo: z.uuid(), variant: z.enum(["main", "medium", "thumb"]) });
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
export const GET: APIRoute = async ({ params }) => {
  const parsed = path.safeParse(params);
  if (!parsed.success) return new Response(null, { status: 404, headers });
  const { vehicle, photo, variant } = parsed.data;
  try {
    const target = publicApiUrl(`/${vehicle}/photos/${photo}/${variant}`);
    if (!target) return new Response(null, { status: 404, headers });
    const image = await fetch(target, { redirect: "error", signal: AbortSignal.timeout(5000), cache: "no-store" });
    if (image.status === 404) return new Response(null, { status: 404, headers });
    if (image.ok && image.headers.get("content-type") === "image/webp") {
      return new Response(image.body, { headers: { ...headers, "Content-Type": "image/webp" } });
    }
  } catch {
    // A network failure must not disclose the internal API address.
  }
  return new Response(null, { status: 503, headers });
};
