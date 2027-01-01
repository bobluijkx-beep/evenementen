import { NextResponse, type NextRequest } from "next/server";
import { isSameSiteHost } from "@lions/core/utils/event-domain";

/**
 * Domeinrouting per evenement (Event.domain, in te stellen in de admin bij Evenementen):
 *
 * - Op het eigen domein van een evenement (bv. www.oliebollenlions.nl) staat alles zonder slug:
 *   /, /producten, /winkelwagen worden intern /<slug>, /<slug>/producten, ... (rewrite). Een oud
 *   adres mét slug gaat met een redirect naar het korte adres; paden van andere evenementen gaan
 *   naar het domein waar ze thuishoren, zodat elk domein alleen "zijn" evenement laat zien.
 * - Op het hoofddomein (NEXT_PUBLIC_WEB_URL, lionsfeest.nl) gaat /<slug>/... van een evenement mét
 *   eigen domein door naar dat domein, als kort adres (oude links en Mollie-terugkeer blijven
 *   dus werken). Links in de site zelf kiezen het juiste voorvoegsel via lib/event-path.ts.
 * - Gedeelde pagina's (afmelden, ticketlinks, songverzoeken) werken op elk domein. /contact is op het
 *   eigen domein de contactpagina van het evenement (/<slug>/contact); op het hoofddomein de clubpagina.
 * - Lokaal en op *.vercel.app gebeurt niets, en als de domeinlijst niet op te halen is ook niet.
 */

const SHARED_PREFIXES = [
  "/afmelden",
  "/factuur",
  "/tickets",
  "/k",
  "/verzoeken",
  "/dj",
  "/meten",
  "/api",
  "/brand",
  "/icons",
  "/payment-badges",
];
const CACHE_MS = 60_000;

interface EventDomain {
  slug: string;
  /** Null = geen eigen domein (alleen bereikbaar als hoofddomein/<slug>). */
  domain: string | null;
}

let cache: { at: number; events: EventDomain[] } | null = null;

async function loadEventDomains(origin: string): Promise<EventDomain[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.events;
  try {
    const res = await fetch(`${origin}/api/event-domains`, { next: { revalidate: 60 } });
    if (!res.ok) return cache?.events ?? [];
    const events = (await res.json()) as EventDomain[];
    cache = { at: Date.now(), events };
    return events;
  } catch {
    return cache?.events ?? [];
  }
}

function isSharedPath(pathname: string): boolean {
  return SHARED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function firstSegment(pathname: string): string {
  return pathname.split("/")[1] ?? "";
}

/** "/oliebol/producten" -> "/producten", "/oliebol" -> "/". */
function stripFirstSegment(pathname: string): string {
  const rest = pathname.split("/").slice(2).join("/");
  return `/${rest}`;
}

export async function middleware(request: NextRequest) {
  const host = (request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "").toLowerCase();
  if (!host || host.startsWith("localhost") || host.startsWith("127.0.0.1") || host.endsWith(".vercel.app")) {
    return NextResponse.next();
  }

  const { pathname, search } = request.nextUrl;
  if (isSharedPath(pathname)) return NextResponse.next();

  const events = await loadEventDomains(request.nextUrl.origin);
  if (events.length === 0) return NextResponse.next();

  const mainUrl = process.env.NEXT_PUBLIC_WEB_URL ?? "";
  const ownEvent = events.find((e) => e.domain && isSameSiteHost(host, e.domain));
  const segment = firstSegment(pathname);

  if (ownEvent) {
    // Oude link met slug (www.oliebollenlions.nl/oliebol/producten): naar het korte adres.
    if (segment === ownEvent.slug) {
      return NextResponse.redirect(new URL(`${stripFirstSegment(pathname)}${search}`, request.url), 308);
    }
    // Pad van een ander evenement: naar het domein waar het thuishoort.
    const other = events.find((e) => e.slug === segment);
    if (other) {
      const target = other.domain
        ? new URL(`${stripFirstSegment(pathname)}${search}`, `https://${other.domain}`)
        : mainUrl
          ? new URL(`${pathname}${search}`, mainUrl)
          : null;
      return target ? NextResponse.redirect(target, 307) : NextResponse.next();
    }
    // Kort adres (/, /producten, /winkelwagen, ...): intern de pagina van dit evenement tonen; de
    // adresbalk blijft kort. Query (?bestelling=...) blijft behouden.
    const url = request.nextUrl.clone();
    url.pathname = `/${ownEvent.slug}${pathname === "/" ? "" : pathname}`;
    return NextResponse.rewrite(url);
  }

  // Hoofddomein (of een ander domein dat naar deze site wijst): evenementen met een eigen domein
  // daarheen sturen, met het korte adres.
  const moved = events.find((e) => e.domain && e.slug === segment);
  if (moved) {
    return NextResponse.redirect(new URL(`${stripFirstSegment(pathname)}${search}`, `https://${moved.domain}`), 307);
  }
  return NextResponse.next();
}

export const config = {
  // Geen statische bestanden en interne Next-paden (alles met een punt in de laatste
  // padcomponent, bv. /favicon.ico, /logo.png).
  matcher: ["/((?!_next/|api/|.*\\.[a-zA-Z0-9]+$).*)"],
};
