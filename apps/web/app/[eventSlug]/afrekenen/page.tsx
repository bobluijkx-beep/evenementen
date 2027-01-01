import { redirectIfOffSeason } from "@/lib/off-season";
import { notFound } from "next/navigation";
import { readEventSite } from "@lions/core/utils/event-site";
import { isOnlineOrderingClosed, onlineOrdersClosedMessage } from "@lions/core/utils/online-orders";
import { getPublicEvent } from "@/lib/get-event";
import { eventHref, getEventBasePath } from "@/lib/event-path";
import { renderEventPage } from "@/lib/event-page";
import { countsForPowderedSugar, loadPickupSlotChoice, loadPowderedSugarConfig, prisma } from "@lions/core";
import { CheckoutForm } from "./checkout-form";

/* Persoonlijke stap in het bestellen: niet in Google. */
export const metadata = { title: "Afrekenen", robots: { index: false, follow: false } };

export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventSlug: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { eventSlug } = await params;
  const { error } = await searchParams;

  const event = await getPublicEvent(eventSlug);
  if (!event) notFound();
  await redirectIfOffSeason(event);

  // Poedersuiker: per winkelwagenregel (product of combi) hoeveel stuks meetellen, zodat de afrekenpagina het
  // aantal zakjes kan tonen. De server rekent het bij het bestellen opnieuw uit.
  const [sugar, slotChoice, products, bundles] = await Promise.all([
    loadPowderedSugarConfig(event),
    loadPickupSlotChoice(event),
    prisma.product.findMany({ where: { eventId: event.id }, select: { id: true, name: true, kind: true } }),
    prisma.productBundle.findMany({
      where: { eventId: event.id },
      select: { id: true, items: { select: { productId: true, quantity: true } } },
    }),
  ]);
  const sugarUnits: Record<string, number> = {};
  if (sugar.enabled) {
    const counts = new Set(products.filter((p) => countsForPowderedSugar(sugar, p)).map((p) => p.id));
    for (const id of counts) sugarUnits[id] = 1;
    for (const b of bundles) {
      const units = b.items.filter((i) => counts.has(i.productId)).reduce((sum, i) => sum + i.quantity, 0);
      if (units > 0) sugarUnits[`bundle-${b.id}`] = units;
    }
  }

  // Aanvullende secties uit de paginabouwer ("Afrekenen — secties onderaan").
  const basePath = await getEventBasePath(event);
  const extra = await renderEventPage({
    event,
    path: "_afrekenen",
    basePath,
    currentPath: eventHref(basePath, "/afrekenen"),
  });

  return (
    <>
      <CheckoutForm
        eventId={event.id}
        eventSlug={eventSlug}
        error={error}
        deliveryEnabled={event.deliveryEnabled}
        deliveryFeeCents={event.deliveryFeeCents}
        deliveryFreeFromCents={event.deliveryFreeFromCents}
        deliveryPostcodes={event.deliveryPostcodes ?? ""}
        pickupInfo={readEventSite(event.site).pickupInfo}
        minOrderCents={event.minOrderCents}
        powderedSugar={
          sugar.enabled ? { perUnits: sugar.perUnits, priceCents: sugar.priceCents, units: sugarUnits } : null
        }
        pickupSlots={slotChoice.enabled ? { dayLabel: slotChoice.dayLabel, slots: slotChoice.slots } : null}
        closedMessage={isOnlineOrderingClosed(event) ? onlineOrdersClosedMessage(event) : null}
      />
      {extra}
    </>
  );
}
