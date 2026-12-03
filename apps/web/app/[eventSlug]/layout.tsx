import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { cn, Fireworks, Starfield } from "@lions/ui";
import {
  getTierGroupConfigs,
  readEventSite,
  readEventThemeAssets,
  isOnlineOrderingClosed,
  onlineOrdersClosedMessage,
} from "@lions/core";
import { getPublicEvent } from "@/lib/get-event";
import { getEventThemeStyle } from "@/lib/event-theme-style";
import { stripHtml } from "@/lib/strip-html";
import { CartProvider } from "./cart-context";
import { StorefrontHeader } from "./storefront-header";
import { EventFooter } from "./event-footer";
import { OnlineOrdersNotice } from "./online-orders-notice";
import { ReferrerCapture } from "./referrer-capture";
import { EventPathProvider } from "./event-path-context";
import { getEventBasePath } from "@/lib/event-path";

/** Open Graph-tags voor deze event-tak — zonder deze had elke gedeelde link (WhatsApp/
 * Facebook-deellinks, share-links.ts) een lege/generieke voorbeeldkaart in plaats van de
 * eventnaam + sfeerfoto, wat een "deel dit met vrienden"-link in een mailing nogal
 * onaantrekkelijk zou maken. */
export async function generateMetadata({ params }: { params: Promise<{ eventSlug: string }> }): Promise<Metadata> {
  const { eventSlug } = await params;
  const event = await getPublicEvent(eventSlug);
  if (!event) return {};

  const { heroImageUrl } = readEventThemeAssets(event.theme);
  const description = event.description ? stripHtml(event.description).slice(0, 160) : `Doe mee met ${event.name}!`;

  return {
    title: event.name,
    description,
    openGraph: {
      title: event.name,
      description,
      images: heroImageUrl ? [heroImageUrl] : undefined,
    },
  };
}

export default async function EventLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ eventSlug: string }>;
}) {
  const { eventSlug } = await params;
  const event = await getPublicEvent(eventSlug);
  if (!event) notFound();

  // Per-event huisstijl (ingesteld via /events) overschrijft de gedeelde design-tokens
  // (zelfde variabelen als packages/ui/src/theme.css) — geldt nu op alle pagina's van het
  // event (producten/winkelwagen/afrekenen/bedankt), niet meer alleen de landingspagina.
  const { style, isDark, logoUrl, decoration } = getEventThemeStyle(event.theme);
  const tierGroups = await getTierGroupConfigs(event.id);
  const basePath = await getEventBasePath(event);
  const site = readEventSite(event.site);

  // Bij "donker thema" hergebruiken we bewust de bestaande .dark-klasse uit
  // packages/ui/src/theme.css i.p.v. losse tokens te overschrijven — die klasse geeft al
  // een correct op elkaar afgestemde set (foreground/card/muted-foreground/border/input
  // etc.), inclusief een primary-foreground die al bedoeld is om op een lichte primary op
  // een donkere pagina te staan. primary/accent hierboven overschrijven daarna alsnog de
  // tint (bv. richting zilver) zonder de rest van de balans te breken.
  return (
    <div className={cn("min-h-screen bg-background font-sans text-foreground", isDark && "dark")} style={style}>
      {/* Alleen bij donker thema — een sterrenhemel past niet bij een lichte huisstijl
          (bv. de oliebollenverkoop). position: fixed, z-0: blijft op zijn plek terwijl de
          pagina scrolt, "achter" de content. */}
      {isDark && <Starfield />}
      {decoration === "fireworks" && <Fireworks />}
      {/* relative z-0: zonder positionering valt dit in-flow blok in een eerdere
          CSS-schilderfase dan de hierboven positioneerde (z-0) sterrenhemel, en zou het er
          dus ONDER komen te liggen i.p.v. erboven — zelfde eigenaardigheid als eerder al
          uitgezocht bij HeroFrame (packages/ui/src/components/hero-frame.tsx). Expliciet
          op hetzelfde stackniveau zetten lost het op (DOM-volgorde bepaalt dan, en dit
          staat na de sterrenhemel). */}
      <div className="relative z-0">
        <EventPathProvider basePath={basePath}>
          <CartProvider eventSlug={eventSlug} tierGroups={tierGroups}>
            <StorefrontHeader
              eventSlug={eventSlug}
              eventName={event.name}
              logoUrl={logoUrl}
              menu={site.menu}
              phone={site.phone}
              ctaLabel={site.ctaLabel}
              ctaLink={site.ctaLink}
            />
            {/* Vaste destructive-rood (net als de badge-blok, page-block-view.tsx) i.p.v. de
              per event overschrijfbare primary/accent: moet op elk thema opvallen. */}
            {event.isCancelled && (
              <div className="bg-destructive px-4 py-3 text-center text-sm font-semibold text-white">
                {event.name} gaat helaas niet door. Heb je al een ticket? Kijk in jouw e-mail voor jouw mogelijkheden.
              </div>
            )}
            {/* Online bestellen gesloten (bericht) of nog open met aftelklok — admin → Evenementen. */}
            {!event.isCancelled && (
              <OnlineOrdersNotice
                closeAt={event.onlineOrdersCloseAt?.toISOString() ?? null}
                closed={isOnlineOrderingClosed(event)}
                closedMessage={onlineOrdersClosedMessage(event)}
                showCountdown={event.showOrderCountdown}
                countdownStartsAt={event.orderCountdownStartsAt?.toISOString() ?? null}
              />
            )}
            {children}
            <EventFooter site={site} eventName={event.name} basePath={basePath} />
            <ReferrerCapture />
          </CartProvider>
        </EventPathProvider>
      </div>
    </div>
  );
}
