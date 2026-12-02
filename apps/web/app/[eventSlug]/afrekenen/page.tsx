import { notFound } from "next/navigation";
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

  return (
    <>
      <CheckoutForm eventId={event.id} eventSlug={eventSlug} error={error} />
      {extra}
    </>
  );
}
