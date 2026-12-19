import type { Metadata } from "next";
import { getEventBaseUrl, getEventPublicUrl, readEventSite, readEventThemeAssets } from "@lions/core";
import { getImageDimensions } from "@lions/core/utils/image-dimensions";
import { CLUB_LOGO_SRC } from "./site-config";
import { stripHtml } from "./strip-html";

/* Vindbaarheid: titel/omschrijving (admin → Website → "Vindbaarheid in Google"), het vaste adres van
 * elke pagina (canonical: een evenement is ook bereikbaar via het hoofddomein/<slug>, dat telt zo
 * niet als dubbele inhoud) en gegevens voor Google over het evenement (JSON-LD). */

export const ORGANIZATION_NAME = "Lionsclub Voorschoten";

interface SeoEvent {
  slug: string;
  domain: string | null;
  name: string;
  description: string | null;
  site: unknown;
  theme: unknown;
  isVisible: boolean;
}

export function eventSeo(event: SeoEvent) {
  const site = readEventSite(event.site);
  const { heroImageUrl, logoUrl } = readEventThemeAssets(event.theme);
  const description =
    site.seoDescription ||
    (event.description ? stripHtml(event.description).slice(0, 160) : `${event.name} van ${ORGANIZATION_NAME}.`);
  return {
    title: site.seoTitle || `${event.name} | ${ORGANIZATION_NAME}`,
    description,
    /** Tekst onder de foto bij een gedeelde link (Open Graph); leeg = de omschrijving voor Google. */
    shareDescription: site.shareDescription || description,
    /** Zonder slash aan het eind, bv. https://www.oliebollenlions.nl */
    url: getEventPublicUrl(event).replace(/\/$/, ""),
    /** Deelafbeelding (admin → Website), anders de sfeerfoto, het logo of het clublogo (voorbeeldkaart bij delen via WhatsApp/Facebook). */
    image:
      site.seoImageUrl || heroImageUrl || logoUrl || `${getEventBaseUrl(event).replace(/\/$/, "")}${CLUB_LOGO_SRC}`,
  };
}

/** Minimale pagina voor linkvoorvertoningen (WhatsApp, Facebook, ...) van een meetlink (/k/..., /tickets/...):
 * dezelfde titel, omschrijving en deelafbeelding als de website zelf, en daarna door naar de bestemming. */
export async function linkPreviewHtml(event: SeoEvent, destination: string, linkPath: string): Promise<string> {
  const seo = eventSeo(event);
  // Afmetingen en type van de deelafbeelding erbij, zodat WhatsApp/Facebook de foto niet eerst zelf hoeven op te
  // meten (zonder die gegevens laat WhatsApp de foto soms weg). Hooguit 3 seconden wachten.
  const dims = await Promise.race([
    getImageDimensions(seo.image),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000)),
  ]);
  const imageType = /\.png(\?|$)/i.test(seo.image)
    ? "image/png"
    : /\.webp(\?|$)/i.test(seo.image)
      ? "image/webp"
      : "image/jpeg";
  // og:url = de meetlink zelf, niet de bestemming: WhatsApp/Facebook onthouden de voorvertoning per og:url. Met de
  // bestemming (bv. de startpagina) kreeg elke nieuwe link de oude, onthouden kaart van die pagina.
  const shareUrl = `${seo.url}${linkPath}`;
  const escape = (v: string) =>
    v.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<!doctype html>
<html lang="nl">
  <head>
    <meta charset="utf-8" />
    <title>${escape(seo.title)}</title>
    <meta name="description" content="${escape(seo.description)}" />
    <meta property="og:type" content="website" />
    <meta property="og:locale" content="nl_NL" />
    <meta property="og:site_name" content="${escape(ORGANIZATION_NAME)}" />
    <meta property="og:title" content="${escape(seo.title)}" />
    <meta property="og:description" content="${escape(seo.shareDescription)}" />
    <meta property="og:image" content="${escape(seo.image)}" />
    <meta property="og:image:secure_url" content="${escape(seo.image)}" />
    <meta property="og:image:type" content="${imageType}" />
    ${dims ? `<meta property="og:image:width" content="${dims.width}" />\n    <meta property="og:image:height" content="${dims.height}" />` : ""}
    <meta property="og:url" content="${escape(shareUrl)}" />
    <meta name="twitter:card" content="summary_large_image" />
  </head>
  <body>
    <a href="${escape(destination)}">${escape(event.name)}</a>
    <script>location.replace(${JSON.stringify(destination).replace(/</g, "\\u003c")});</script>
  </body>
</html>`;
}

/** Volledig adres van een pagina van het evenement ("/" = startpagina). */
export function eventPageUrl(event: SeoEvent, path: string): string {
  const base = eventSeo(event).url;
  return path === "/" ? `${base}/` : `${base}${path}`;
}

/** Metadata voor de hele evenement-tak (layout). Pagina's vullen zelf titel en canonical aan. */
export function eventLayoutMetadata(event: SeoEvent): Metadata {
  const seo = eventSeo(event);
  return {
    title: { default: seo.title, template: `%s | ${event.name}` },
    description: seo.description,
    // Inactief evenement (nog in voorbereiding of afgelopen): niet in Google.
    robots: event.isVisible ? undefined : { index: false, follow: true },
    openGraph: {
      type: "website",
      locale: "nl_NL",
      siteName: ORGANIZATION_NAME,
      title: seo.title,
      description: seo.shareDescription,
      url: `${seo.url}/`,
      images: seo.image ? [seo.image] : undefined,
    },
    twitter: {
      card: seo.image ? "summary_large_image" : "summary",
      title: seo.title,
      description: seo.shareDescription,
    },
  };
}

/** Pagina-metadata: titel (met de evenementnaam erachter via de template) en het vaste adres. */
export function eventPageMetadata(event: SeoEvent, path: string, title?: string): Metadata {
  const url = eventPageUrl(event, path);
  return {
    ...(title ? { title } : {}),
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      locale: "nl_NL",
      siteName: ORGANIZATION_NAME,
      url,
      ...(title ? { title: `${title} | ${event.name}` } : { title: eventSeo(event).title }),
      description: eventSeo(event).shareDescription,
      images: eventSeo(event).image ? [eventSeo(event).image as string] : undefined,
    },
  };
}

/** Gegevens over het evenement voor Google (schema.org Event + organisator). */
export function eventJsonLd(event: SeoEvent & { startsAt: Date; endsAt: Date | null; venue: string | null }) {
  const seo = eventSeo(event);
  return {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.name,
    description: seo.description,
    url: `${seo.url}/`,
    ...(seo.image ? { image: [seo.image] } : {}),
    startDate: event.startsAt.toISOString(),
    ...(event.endsAt ? { endDate: event.endsAt.toISOString() } : {}),
    eventStatus: "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: {
      "@type": "Place",
      name: event.venue ? `${event.venue}, Voorschoten` : "Voorschoten",
      address: { "@type": "PostalAddress", addressLocality: "Voorschoten", addressCountry: "NL" },
    },
    organizer: { "@type": "Organization", name: ORGANIZATION_NAME, url: "https://lionsfeest.nl" },
    offers: {
      "@type": "Offer",
      url: `${seo.url}/producten`,
      availability: "https://schema.org/InStock",
      priceCurrency: "EUR",
    },
  };
}
