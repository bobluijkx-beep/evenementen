import { redirectIfOffSeason } from "@/lib/off-season";
import {
  prisma,
  getCartReminderText,
  DEFAULT_CART_REMINDER_TEXT,
  isOnlineOrderingClosed,
  onlineOrdersClosedMessage,
} from "@lions/core";
import { getPublicEvent } from "@/lib/get-event";
import { eventHref, getEventBasePath } from "@/lib/event-path";
import { renderEventPage } from "@/lib/event-page";
import { CartPageClient } from "./cart-page-client";

/* Persoonlijke stap in het bestellen: niet in Google. */
export const metadata = { title: "Winkelwagen", robots: { index: false, follow: false } };

export default async function CartPage({ params }: { params: Promise<{ eventSlug: string }> }) {
  const { eventSlug } = await params;

  // Voor de cross-sell-melding (alleen tickets in de winkelwagen → attenderen op
  // feestartikelen): heeft dit event überhaupt actieve feestartikelen om te tonen?
  // Geen notFound() hier — layout.tsx doet die check al voor de hele [eventSlug]-tak.
  const event = await getPublicEvent(eventSlug);
  if (event) await redirectIfOffSeason(event);
  const [hasMerchandise, reminderText, donationProduct] = await Promise.all([
    event
      ? prisma.product.count({ where: { eventId: event.id, kind: "MERCHANDISE", isActive: true } }).then((n) => n > 0)
      : Promise.resolve(false),
    event ? getCartReminderText(event.organizationId) : Promise.resolve(DEFAULT_CART_REMINDER_TEXT),
    // Donatieblok "Wil je het goede doel extra steunen?" (ook na sluiting van online bestellen).
    event
      ? prisma.product.findFirst({
          where: { eventId: event.id, kind: "DONATION", isActive: true, availableOnline: true },
          orderBy: { createdAt: "asc" },
          select: { id: true, name: true, imageUrl: true, donationPresetsCents: true },
        })
      : Promise.resolve(null),
  ]);

  // Aanvullende secties uit de paginabouwer ("Winkelwagen — secties onderaan").
  const basePath = event ? await getEventBasePath(event) : `/${eventSlug}`;
  const extra = event
    ? await renderEventPage({ event, path: "_winkelwagen", basePath, currentPath: eventHref(basePath, "/winkelwagen") })
    : null;

  return (
    <>
      <CartPageClient
        eventSlug={eventSlug}
        hasMerchandise={hasMerchandise}
        reminderText={reminderText}
        closedMessage={event && isOnlineOrderingClosed(event) ? onlineOrdersClosedMessage(event) : null}
        donation={donationProduct}
        minOrderCents={event?.minOrderCents ?? null}
      />
      {extra}
    </>
  );
}
