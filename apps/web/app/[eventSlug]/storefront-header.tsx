"use client";

import Link from "next/link";
import { Phone, ShoppingBag, Menu } from "lucide-react";
import type { SiteLink } from "@lions/core/utils/event-site";
import { CLUB_LOGO_PATH } from "@lions/core/brand/club-logo";
import { useEventHref } from "./event-path-context";
import { useCart } from "./cart-context";

const DEFAULT_MENU: SiteLink[] = [
  { label: "Producten", link: "/producten" },
  { label: "Contact", link: "/contact" },
];

/** Kopbalk van een evenement: logo, menu, telefoon, winkelwagen en een opvallende knop — in te
 * stellen per evenement in de admin (Website). Links binnen het evenement ("/producten") krijgen
 * het juiste voorvoegsel; /contact en /afmelden zijn gedeelde pagina's. */
export function StorefrontHeader({
  eventSlug,
  eventName,
  logoUrl,
  menu,
  phone,
  ctaLabel,
  ctaLink,
  offSeason = false,
}: {
  eventSlug: string;
  eventName: string;
  logoUrl?: string;
  menu?: SiteLink[];
  phone?: string;
  ctaLabel?: string;
  ctaLink?: string;
  /** Rustmodus: alleen het logo, geen menu, winkelwagen of knop. */
  offSeason?: boolean;
}) {
  const { totalCount } = useCart();
  const href = useEventHref(eventSlug);
  const items = menu && menu.length > 0 ? menu : DEFAULT_MENU;
  const resolve = (link: string) =>
    /^(https?:|mailto:|tel:|#)/i.test(link) || /^\/afmelden(\/|$|\?)/.test(link)
      ? link
      : link.startsWith("/")
        ? href(link === "/" ? "" : link)
        : link;

  return (
    <header className="sticky top-0 z-10 border-b border-border bg-background/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2">
        <Link href={href()} className="flex min-w-0 items-center gap-3 font-display text-lg">
          {/* Bewust groter dan de tekstregel eromheen — anders is het logo onleesbaar klein. */}
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="h-[64px] w-auto shrink-0 md:h-[82px]" />
          ) : (
            // Geen eigen eventlogo: het Lions-logo, zodat altijd zichtbaar is dat dit een actie van de
            // Lionsclub is. De eventnaam blijft er (ook op mobiel) naast staan.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={CLUB_LOGO_PATH} alt="Lionsclub Voorschoten" className="h-[48px] w-auto shrink-0 md:h-[60px]" />
          )}
          {/* Op mobiel is er naast het logo te weinig ruimte voor een lange eventnaam. */}
          <span className={logoUrl ? "hidden truncate sm:inline" : "truncate"}>{eventName}</span>
        </Link>

        {!offSeason && (
          <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
            {items.map((item) => (
              <Link key={`${item.label}-${item.link}`} href={resolve(item.link)} className="hover:text-primary">
                {item.label}
              </Link>
            ))}
          </nav>
        )}

        {!offSeason && (
          <div className="flex shrink-0 items-center gap-3 text-sm">
            {phone && (
              <a
                href={`tel:${phone.replace(/[^+\d]/g, "")}`}
                className="hidden items-center gap-2 font-semibold hover:text-primary lg:flex"
              >
                <Phone aria-hidden className="size-4" />
                {phone}
              </a>
            )}
            <Link
              href={href("/winkelwagen")}
              className="flex items-center gap-1.5 hover:text-primary"
              aria-label="Winkelwagen"
            >
              <ShoppingBag aria-hidden className="size-5" />
              <span className="hidden sm:inline">Winkelwagen</span>
              {totalCount > 0 && (
                <span className="rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                  {totalCount}
                </span>
              )}
            </Link>
            {ctaLabel && ctaLink && (
              <Link
                href={resolve(ctaLink)}
                className="hidden rounded-xl bg-primary px-4 py-2 font-semibold text-primary-foreground hover:bg-primary/90 sm:inline-flex"
              >
                {ctaLabel}
              </Link>
            )}
            {/* Mobiel menu zonder JavaScript: een uitklapper. */}
            <details className="relative md:hidden">
              <summary
                className="flex cursor-pointer list-none items-center rounded-md p-1 [&::-webkit-details-marker]:hidden"
                aria-label="Menu"
              >
                <Menu aria-hidden className="size-6" />
              </summary>
              <div className="absolute right-0 mt-2 flex min-w-48 flex-col gap-1 rounded-xl border border-border bg-popover p-2 text-popover-foreground shadow-xl">
                {items.map((item) => (
                  <Link
                    key={`m-${item.label}-${item.link}`}
                    href={resolve(item.link)}
                    className="rounded-md px-3 py-2 hover:bg-muted"
                  >
                    {item.label}
                  </Link>
                ))}
                {ctaLabel && ctaLink && (
                  <Link
                    href={resolve(ctaLink)}
                    className="rounded-md bg-primary px-3 py-2 font-semibold text-primary-foreground"
                  >
                    {ctaLabel}
                  </Link>
                )}
                {phone && (
                  <a href={`tel:${phone.replace(/[^+\d]/g, "")}`} className="rounded-md px-3 py-2 hover:bg-muted">
                    {phone}
                  </a>
                )}
              </div>
            </details>
          </div>
        )}
      </div>
    </header>
  );
}
