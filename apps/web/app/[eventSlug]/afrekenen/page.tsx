import { notFound } from "next/navigation";
import Link from "next/link";
import { buttonVariants } from "@lions/ui";
import { readEventSite } from "@lions/core/utils/event-site";
import { isOnlineOrderingClosed, onlineOrdersClosedMessage } from "@lions/core/utils/online-orders";
import { getPublicEvent } from "@/lib/get-event";
import { eventHref, getEventBasePath } from "@/lib/event-path";
import { renderEventPage } from "@/lib/event-page";
import { CheckoutForm } from "./checkout-form";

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

  // Aanvullende secties uit de paginabouwer ("Afrekenen — secties onderaan").
  const basePath = await getEventBasePath(event);
  const extra = await renderEventPage({
    event,
    path: "_afrekenen",
    basePath,
    currentPath: eventHref(basePath, "/afrekenen"),
  });

  // Online bestellen gesloten: geen formulier, alleen het bericht (createOrder weigert het hoe dan ook).
  if (isOnlineOrderingClosed(event)) {
    return (
      <>
        <main className="mx-auto max-w-2xl px-4 py-12 text-center">
          <p className="rounded-2xl bg-amber-300 px-6 py-5 text-base font-semibold whitespace-pre-line text-neutral-900 sm:text-lg">
            {onlineOrdersClosedMessage(event)}
          </p>
          <Link href={eventHref(basePath)} className={buttonVariants({ variant: "outline", className: "mt-6" })}>
            Terug naar de homepage
          </Link>
        </main>
        {extra}
      </>
    );
  }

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
      />
      {extra}
    </>
  );
}
