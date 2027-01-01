import { readEventSite } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";
import { SiteForm } from "./site-form";
import { OffSeasonForm } from "./off-season-form";

/** Website-instellingen per evenement: kopbalk, voordelen op productpagina's en voettekst. */
export default async function WebsitePage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const { eventId } = await searchParams;
  const { events, selected: event } = await getSelectedEvent(actor, eventId);
  if (!event) return <p className="text-sm text-muted-foreground">Er is geen actief evenement.</p>;

  return (
    <div className="flex flex-col gap-4">
      <EventTabs events={events} selectedId={event.id} basePath="/website" />
      <p className="text-sm text-muted-foreground">Website van: {event.name}</p>
      <OffSeasonForm key={`off-${event.id}`} eventId={event.id} offSeason={readEventSite(event.site).offSeason} />
      {/* key: bij wisselen van evenement een vers formulier met diens waarden */}
      <SiteForm key={event.id} eventId={event.id} site={readEventSite(event.site)} />
    </div>
  );
}
