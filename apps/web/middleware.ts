import { NextResponse, type NextRequest } from "next/server";
import { isSameSiteHost } from "@lions/core/utils/event-domain";

/**
 * Domeinrouting per evenement (Event.domain, in te stellen in de admin bij Evenementen):
 *
 * - Op het eigen domein van een evenement (bv. www.oliebollenlions.nl) toont "/" meteen dat
 *   evenement; de paden eronder blijven /<slug>/... zoals op het hoofddomein. Paden van andere
 *   evenementen gaan naar het hoofddomein, zodat elk domein alleen "zijn" evenement laat zien.
 * - Op het hoofddomein (NEXT_PUBLIC_WEB_URL, lionsfeest.nl) gaat /<slug>/... van een evenement mét
 *   eigen domein door naar dat domein, met hetzelfde pad (oude links en Mollie-terugkeer blijven
 *   dus werken).
 * - Gedeelde pagina's (afmelden, contact, ticketlinks, songverzoeken) werken op elk domein.
 * - Lokaal en op *.vercel.app gebeurt niets, en als de domeinlijst niet op te halen is ook niet.
 */

const SHARED_PREFIXES = [
  "/afmelden",
  "/contact",
  "/tickets",
  "/verzoeken",
  "/dj",
  "/api",
  "/brand",
  "/icons",
  "/payment-badges",
];
const CACHE_MS = 60_000;

interface EventDomain {
  slug: string;
  domain: string;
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
  const ownEvent = events.find((e) => isSameSiteHost(host, e.domain));

  if (ownEvent) {
    if (pathname === "/") {
      return NextResponse.rewrite(new URL(`/${ownEvent.slug}`, request.url));
    }
    if (firstSegment(pathname) === ownEvent.slug) return NextResponse.next();
    // Pad van een ander evenement of van de clubsite: naar het domein waar het thuishoort.
    const other = events.find((e) => e.slug === firstSegment(pathname));
    const target = other ? `https://${other.domain}` : mainUrl;
    if (!target) return NextResponse.next();
    return NextResponse.redirect(new URL(`${pathname}${search}`, target), 307);
  }

  // Hoofddomein (of een ander domein dat naar deze site wijst): evenementen met een eigen domein
  // daarheen sturen.
  const moved = events.find((e) => e.slug === firstSegment(pathname));
  if (moved) {
    return NextResponse.redirect(new URL(`${pathname}${search}`, `https://${moved.domain}`), 307);
  }
  return NextResponse.next();
}

export const config = {
  // Geen statische bestanden en interne Next-paden (alles met een punt in de laatste
  // padcomponent, bv. /favicon.ico, /logo.png).
  matcher: ["/((?!_next/|api/|.*\\.[a-zA-Z0-9]+$).*)"],
};
