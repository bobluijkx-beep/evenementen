import Link from "next/link";
import type { EventSite } from "@lions/core/utils/event-site";
import { CLUB_LOGO_PATH } from "@lions/core/brand/club-logo";
import { eventHref } from "@/lib/event-path";

/** Voettekst van een evenement (admin → Website): tekst, links en telefoon. */
export function EventFooter({ site, eventName, basePath }: { site: EventSite; eventName: string; basePath: string }) {
  const resolve = (link: string) =>
    /^(https?:|mailto:|tel:|#)/i.test(link) || /^\/afmelden(\/|$|\?)/.test(link)
      ? link
      : link.startsWith("/")
        ? eventHref(basePath, link === "/" ? "" : link)
        : link;
  const paragraphs = site.footerText.split(/\n\s*\n/).filter(Boolean);

  return (
    <footer className="relative z-0 mt-16 border-t border-border bg-background/90 backdrop-blur">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 text-sm sm:grid-cols-[2fr_1fr]">
        <div className="flex flex-col gap-3">
          <p className="font-display text-lg [font-weight:var(--pb-heading-weight,400)]">{eventName}</p>
          {paragraphs.map((p, i) => (
            <p key={i} className="whitespace-pre-line text-muted-foreground">
              {p}
            </p>
          ))}
          {site.phone && (
            <a href={`tel:${site.phone.replace(/[^+\d]/g, "")}`} className="w-fit font-semibold hover:text-primary">
              {site.phone}
            </a>
          )}
        </div>
        <nav className="flex flex-col gap-2">
          {site.footerLinks.map((l) => (
            <Link
              key={`${l.label}-${l.link}`}
              href={resolve(l.link)}
              className="w-fit text-muted-foreground hover:text-primary"
            >
              {l.label}
            </Link>
          ))}
          <Link href={eventHref(basePath, "/contact")} className="w-fit text-muted-foreground hover:text-primary">
            Contact
          </Link>
        </nav>
      </div>
      {/* Op elke pagina: duidelijk dat dit een actie van de Lionsclub Voorschoten is. */}
      <div className="flex flex-col items-center gap-2 border-t border-border py-6 text-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={CLUB_LOGO_PATH} alt="" className="h-14 w-auto" />
        <p className="text-sm font-medium">Een actie van Lionsclub Voorschoten</p>
        <p className="text-xs text-muted-foreground">© {new Date().getFullYear()} Lionsclub Voorschoten</p>
      </div>
    </footer>
  );
}
