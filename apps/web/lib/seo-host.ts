import { headers } from "next/headers";
import { getEventPublicUrl, getWebBaseUrl, prisma } from "@lions/core";
import { isSameSiteHost } from "@lions/core/utils/event-domain";
import { Prisma } from "@lions/db";

/* Voor robots.txt en sitemap.xml: welk domein wordt opgevraagd, en welke pagina's horen daarbij.
 * Op het eigen domein van een evenement (www.oliebollenlions.nl) alleen dat evenement; op het
 * hoofddomein (lionsfeest.nl) de clubpagina's en evenementen zonder eigen domein. */

export interface SiteForHost {
  /** Bv. https://www.oliebollenlions.nl (zonder slash aan het eind). */
  origin: string;
  /** Testadressen (*.vercel.app) horen niet in Google. */
  indexable: boolean;
  urls: { loc: string; lastModified?: Date }[];
}

export async function siteForRequest(): Promise<SiteForHost> {
  const h = await headers();
  const host = (h.get("x-forwarded-host") ?? h.get("host") ?? "").toLowerCase();
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const requestOrigin = `${proto}://${host}`;
  if (!host || host.endsWith(".vercel.app")) return { origin: requestOrigin, indexable: false, urls: [] };

  const events = await prisma.event.findMany({
    where: { status: "PUBLISHED" },
    select: {
      id: true,
      slug: true,
      domain: true,
      isVisible: true,
      updatedAt: true,
      pages: { where: { publishedData: { not: Prisma.DbNull } }, select: { path: true, updatedAt: true } },
    },
  });

  const own = events.find((e) => e.domain && isSameSiteHost(host, e.domain));
  const eventUrls = (e: (typeof events)[number]) => {
    const base = getEventPublicUrl(e).replace(/\/$/, "");
    const paths = new Set(["/producten", "/contact"]);
    for (const p of e.pages) if (p.path) paths.add(`/${p.path}`);
    return [
      { loc: `${base}/`, lastModified: e.updatedAt },
      ...[...paths].map((p) => ({ loc: `${base}${p}`, lastModified: e.updatedAt })),
    ];
  };

  if (own) {
    const origin = getEventPublicUrl(own).replace(/\/$/, "");
    return { origin, indexable: true, urls: own.isVisible ? eventUrls(own) : [] };
  }

  // Hoofddomein: het adres zoals het echt geserveerd wordt (lionsfeest.nl stuurt door naar www.).
  const base = getWebBaseUrl().replace(/\/$/, "");
  const origin = isSameSiteHost(host, new URL(base).host) ? requestOrigin : base;
  const urls = [{ loc: `${origin}/` }, { loc: `${origin}/contact` }];
  for (const e of events) if (!e.domain && e.isVisible) urls.push(...eventUrls(e));
  return { origin, indexable: true, urls };
}
