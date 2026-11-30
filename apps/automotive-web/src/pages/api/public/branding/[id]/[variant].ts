import type { APIRoute } from "astro";
import { z } from "zod";
import { publicOrganization } from "../../../../../features/catalog/live";

export const prerender = false;

const idSchema = z.uuid();
const variantSchema = z.enum(["main", "medium", "thumb"]);

export const GET: APIRoute = async ({ params }) => {
  const id = idSchema.safeParse(params.id);
  const variant = variantSchema.safeParse(params.variant);
  const organization = publicOrganization();
  if (!id.success || !variant.success || !organization) return new Response("Imagem não encontrada.", { status: 404 });

  try {
    const origin = process.env.AUTOMOTIVE_PUBLIC_API_ORIGIN ?? "http://api:3000";
    const url = new URL(`/public/automotive/branding/${id.data}/${variant.data}`, origin);
    url.searchParams.set("organization", organization);
    const upstream = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: "error", cache: "no-store" });
    if (!upstream.ok || upstream.headers.get("content-type") !== "image/webp") {
      return new Response("Imagem não encontrada.", { status: 404 });
    }
    return new Response(await upstream.arrayBuffer(), {
      headers: {
        "Content-Type": "image/webp",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
      },
    });
  } catch {
    return new Response("Imagem indisponível.", { status: 503, headers: { "Cache-Control": "no-store" } });
  }
};
