import { redirectIfOffSeason } from "@/lib/off-season";
import { notFound } from "next/navigation";
import { prisma, normalizePagePath } from "@lions/core";
import { getPublicEvent } from "@/lib/get-event";
import { eventHref, getEventBasePath } from "@/lib/event-path";
import { contactStatusFrom, renderEventPage } from "@/lib/event-page";
import { eventPageMetadata } from "@/lib/seo";

/** Eigen pagina van een evenement uit de paginabouwer (bv. /zakelijk, /over-ons). Vaste routes
 * (producten, winkelwagen, ...) gaan voor; die paden zijn bij het aanmaken ook geweigerd. */
export async function generateMetadata({ params }: { params: Promise<{ eventSlug: string; pagePath: string }> }) {
  const { eventSlug, pagePath } = await params;
  const event = await getPublicEvent(eventSlug);
  if (!event) return {};
  const page = await prisma.eventPage.findUnique({
    where: { eventId_path: { eventId: event.id, path: pagePath } },
    select: { title: true },
  });
  return page ? eventPageMetadata(event, `/${pagePath}`, page.title) : {};
}

export default async function EventCustomPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventSlug: string; pagePath: string }>;
  searchParams: Promise<{ verzonden?: string; fout?: string }>;
}) {
  const { eventSlug, pagePath } = await params;
  if (normalizePagePath(pagePath) !== pagePath) notFound();
  const event = await getPublicEvent(eventSlug);
  if (!event) notFound();
  await redirectIfOffSeason(event);
  const basePath = await getEventBasePath(event);

  const built = await renderEventPage({
    event,
    path: pagePath,
    basePath,
    currentPath: eventHref(basePath, `/${pagePath}`),
    contactStatus: contactStatusFrom(await searchParams),
  });
  if (!built) notFound();
  return <main>{built}</main>;
}
