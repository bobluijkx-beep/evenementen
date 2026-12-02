import "server-only";
import { headers } from "next/headers";
import { isSameSiteHost } from "@lions/core/utils/event-domain";

/** Voorvoegsel voor links binnen een evenement: "" op het eigen domein van het evenement
 * (www.oliebollenlions.nl/producten — middleware.ts vult de slug daar zelf in), anders "/<slug>"
 * (lionsfeest.nl/oliebol/producten, lokaal en op *.vercel.app). Per verzoek bepaald aan de hand
 * van het domein waarop de bezoeker zit, zodat dezelfde pagina op beide adressen klopt. */
export async function getEventBasePath(event: { slug: string; domain: string | null }): Promise<string> {
  if (!event.domain) return `/${event.slug}`;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  return isSameSiteHost(host, event.domain) ? "" : `/${event.slug}`;
}

/** basePath + pad, met "/" als het resultaat leeg zou zijn (startpagina op het eigen domein).
 * `path` begint met "/" of is leeg; een query (bv. "?bestelling=paid") mag direct volgen. */
export function eventHref(basePath: string, path = ""): string {
  const joined = `${basePath}${path}`;
  if (!joined) return "/";
  return joined.startsWith("?") || joined.startsWith("#") ? `/${joined}` : joined;
}
