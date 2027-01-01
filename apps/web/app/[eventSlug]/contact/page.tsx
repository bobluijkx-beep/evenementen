import { redirectIfOffSeason } from "@/lib/off-season";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContactFormSection, TextBlockSection } from "@lions/ui/page-builder";
import { getPublicEvent } from "@/lib/get-event";
import { eventHref, getEventBasePath } from "@/lib/event-path";
import { contactStatusFrom, renderEventPage } from "@/lib/event-page";
import { eventPageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ eventSlug: string }> }): Promise<Metadata> {
  const event = await getPublicEvent((await params).eventSlug);
  return event ? eventPageMetadata(event, "/contact", "Contact") : { title: "Contact" };
}

/** Contactpagina van een evenement, in de stijl van het evenement: het eigen ontwerp uit de
 * paginabouwer (pagina "contact"), of anders een standaardpagina met formulier. Op het eigen domein
 * is dit /contact (middleware); op het hoofddomein blijft /contact de algemene clubpagina. */
export default async function EventContactPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventSlug: string }>;
  searchParams: Promise<{ verzonden?: string; fout?: string }>;
}) {
  const { eventSlug } = await params;
  const event = await getPublicEvent(eventSlug);
  if (!event) notFound();
  await redirectIfOffSeason(event);
  const basePath = await getEventBasePath(event);
  const currentPath = eventHref(basePath, "/contact");
  const contactStatus = contactStatusFrom(await searchParams);

  const built = await renderEventPage({ event, path: "contact", basePath, currentPath, contactStatus });
  if (built) return <main>{built}</main>;

  return (
    <main>
      <TextBlockSection
        eyebrow="Contact"
        title={`Contact — ${event.name}`}
        text="Vraag, opmerking of idee? Stuur ons een bericht, we reageren zo snel mogelijk."
        align="center"
        background="default"
      />
      <ContactFormSection title="" background="default" metadata={{ eventId: event.id, currentPath, contactStatus }} />
    </main>
  );
}
