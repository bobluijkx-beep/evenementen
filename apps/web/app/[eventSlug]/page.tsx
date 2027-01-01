import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { prisma, getAvailableTicketCount, readEventSite } from "@lions/core";
import { PageBlocksList, HeroFrame, buttonVariants } from "@lions/ui";
import { contactStatusFrom, renderEventPage } from "@/lib/event-page";
import { getPublicEvent } from "@/lib/get-event";
import { eventJsonLd, eventPageMetadata } from "@/lib/seo";
import { eventHref, getEventBasePath } from "@/lib/event-path";
import { UnsubscribeSuccessDialog } from "./unsubscribe-success-dialog";
import { OrderConfirmationDialog } from "./order-confirmation-dialog";
import { SongRequestSuccessDialog } from "./song-request-success-dialog";
import { OffSeasonHome } from "./off-season-home";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export async function generateMetadata({ params }: { params: Promise<{ eventSlug: string }> }) {
  const event = await getPublicEvent((await params).eventSlug);
  return event ? eventPageMetadata(event, "/") : {};
}

export default async function EventPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventSlug: string }>;
  searchParams: Promise<{ error?: string; verzonden?: string; fout?: string }>;
}) {
  const { eventSlug } = await params;
  const rawSearch = await searchParams;
  const { error } = rawSearch;

  const event = await getPublicEvent(eventSlug);
  if (!event) notFound();
  const basePath = await getEventBasePath(event);
  // Rustmodus (admin → Website): alleen een mededeling, de paginabouwer-pagina blijft bewaard voor het seizoen.
  const { offSeason } = readEventSite(event.site);
  if (offSeason.enabled) return <OffSeasonHome offSeason={offSeason} />;
  // Gegevens voor Google (datum, plaats, organisator); "<" geëscaped zodat tekst de script-tag niet kan sluiten.
  const jsonLd = (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(eventJsonLd(event)).replace(/</g, "\\u003c") }}
    />
  );

  // Startpagina gebouwd met de paginabouwer (admin): die heeft voorrang op de oude blokken.
  const built = await renderEventPage({
    event,
    path: "",
    basePath,
    currentPath: eventHref(basePath),
    contactStatus: contactStatusFrom(rawSearch),
  });
  if (built) {
    return (
      <main>
        {jsonLd}
        {error === "stock" && (
          <p className="mx-auto mt-4 max-w-6xl rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            Helaas, er zijn niet meer genoeg artikelen beschikbaar. Pas jouw winkelwagen aan.
          </p>
        )}
        {built}
        <Suspense fallback={null}>
          <UnsubscribeSuccessDialog />
          <SongRequestSuccessDialog />
          <OrderConfirmationDialog />
        </Suspense>
      </main>
    );
  }

  const [pageBlocks, availableTickets, donationProduct, ticketProductCount] = await Promise.all([
    prisma.pageBlock.findMany({
      where: { eventId: event.id, isPublished: true },
      orderBy: { order: "asc" },
    }),
    getAvailableTicketCount(event.id),
    prisma.product.findFirst({ where: { eventId: event.id, kind: "DONATION", isActive: true }, select: { id: true } }),
    prisma.product.count({ where: { eventId: event.id, kind: "TICKET", isActive: true } }),
  ]);

  const dateEyebrow = event.startsAt
    .toLocaleDateString("nl-NL", { day: "numeric", month: "long", timeZone: "Europe/Amsterdam" })
    .toUpperCase();

  const themeRaw = isRecord(event.theme) ? event.theme : {};
  const heroImageUrl = typeof themeRaw.heroImageUrl === "string" ? themeRaw.heroImageUrl : undefined;
  const logoUrl = typeof themeRaw.logoUrl === "string" && themeRaw.logoUrl ? themeRaw.logoUrl : undefined;

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 md:max-w-4xl lg:max-w-6xl">
      {jsonLd}
      <HeroFrame eyebrow={dateEyebrow} backgroundImageUrl={heroImageUrl} logoUrl={logoUrl}>
        <h1 className="font-display text-4xl">{event.name}</h1>
        {event.description && (
          // Omschrijving komt uit de admin-HtmlEditor (events/event-form-fields.tsx) en mag
          // dus opmaak bevatten (vet/kop/link) — een <div> i.p.v. <p> omdat een <h2> uit de
          // "Kop"-knop anders in ongeldige HTML terecht zou komen (kop genest in een <p>).
          <div
            className="mt-3 text-base font-semibold text-foreground [&_a]:underline [&_a]:underline-offset-2 sm:text-lg"
            dangerouslySetInnerHTML={{ __html: event.description }}
          />
        )}
        <p className="mt-2 text-sm text-foreground/80">
          {event.startsAt.toLocaleDateString("nl-NL", { dateStyle: "full", timeZone: "Europe/Amsterdam" })}
          {event.venue ? ` — ${event.venue}` : ""}
        </p>
        <Link href={eventHref(basePath, "/producten")} className={buttonVariants({ size: "lg", className: "mt-6" })}>
          {/* Een productverkoop zonder tickets (bv. oliebollen) heeft het niet over tickets. */}
          {ticketProductCount > 0 ? "Bekijk tickets & producten" : "Bekijk producten"}
        </Link>
      </HeroFrame>

      {/* Los van de hero-CTA hierboven: een aparte, evenveel opvallende knop naar de
          donatiemodule op /producten (#donaties, zie producten/page.tsx) — alleen als dit
          event daadwerkelijk een actief donatieproduct heeft. */}
      {donationProduct && (
        <div className="mt-6 text-center">
          <Link href={eventHref(basePath, "/producten#donaties")} className={buttonVariants({ size: "lg" })}>
            Doe een donatie
          </Link>
        </div>
      )}

      {error === "stock" && (
        <p className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Helaas, er zijn niet meer genoeg artikelen beschikbaar. Pas jouw winkelwagen aan.
        </p>
      )}
      {error === "unknown" && (
        <p className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Er ging iets mis bij het starten van de betaling. Probeer het opnieuw.
        </p>
      )}

      <div className="mt-6">
        <PageBlocksList blocks={pageBlocks} availableTickets={availableTickets} />
      </div>

      {/* Bevestigingspop-ups na een afmelding, een muziekverzoek, resp.
          een bestelling (apps/web/app/(site)/afmelden, (site)/verzoeken,
          [eventSlug]/bedankt) — de eerste twee sturen altijd door naar HOME_EVENT_SLUG
          (lib/site-config.ts); een bestelling stuurt door naar de eigen eventpagina van die
          bestelling (elk event kan hier dus terechtkomen). useSearchParams (in de dialogen)
          heeft een Suspense-grens nodig, anders faalt het prerenderen van deze pagina. */}
      <Suspense fallback={null}>
        <UnsubscribeSuccessDialog />
        <SongRequestSuccessDialog />
        <OrderConfirmationDialog />
      </Suspense>
    </main>
  );
}
