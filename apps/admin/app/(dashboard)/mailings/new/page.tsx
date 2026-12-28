import { prisma, buildSegmentRecipients, isServiceSegment, serviceSegmentKind } from "@lions/core";
import { listActiveEvents } from "@/lib/admin-events";
import type { ProductKind } from "@lions/db";
import { Card, CardHeader, CardTitle, CardContent, Select, Button } from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { parseSegmentFromFormData } from "../segment-form";
import { CampaignComposeForm } from "../campaign-compose-form";

export default async function NewCampaignPage({
  searchParams,
}: {
  searchParams: Promise<{
    eventId?: string;
    segmentType?: string;
    productKinds?: string | string[];
    checkedInFilter?: string;
    cancellationFilter?: string;
    pickupSlotFilter?: string;
  }>;
}) {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const params = await searchParams;

  // Alleen actieve evenementen; is er precies één, dan staat die meteen gekozen en is de keuzelijst
  // overbodig.
  const events = await listActiveEvents(actor);
  const onlyEvent = events.length === 1 ? events[0] : undefined;

  const formData = new FormData();
  const eventIdParam = params.eventId || onlyEvent?.id;
  if (eventIdParam) formData.set("eventId", eventIdParam);
  if (params.segmentType) formData.set("segmentType", params.segmentType);
  const productKindsParam = params.productKinds
    ? Array.isArray(params.productKinds)
      ? params.productKinds
      : [params.productKinds]
    : [];
  for (const kind of productKindsParam) formData.append("productKinds", kind);
  if (params.checkedInFilter) formData.set("checkedInFilter", params.checkedInFilter);
  if (params.cancellationFilter) formData.set("cancellationFilter", params.cancellationFilter);
  if (params.pickupSlotFilter) formData.set("pickupSlotFilter", params.pickupSlotFilter);

  const segment = parseSegmentFromFormData(formData);
  const selectedEvent = events.find((e) => e.id === segment.eventId);
  const eventSelected = !!selectedEvent;

  const candidates = eventSelected ? await buildSegmentRecipients(segment) : [];

  const [layouts, templates] = await Promise.all([
    prisma.emailLayout.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, bodyHtml: true, isDefault: true },
    }),
    prisma.mailingTemplate.findMany({
      // Algemene templates plus die van het gekozen evenement (templates van andere evenementen,
      // bv. de keuzemail van het feest, horen hier niet bij).
      where: {
        organizationId: actor.organizationId,
        OR: [{ eventId: null }, { eventId: segment.eventId || "-" }],
      },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        subject: true,
        bodyHtml: true,
        layoutId: true,
      },
    }),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Doelgroep</CardTitle>
        </CardHeader>
        <CardContent>
          <form method="get" className="flex flex-wrap items-end gap-4">
            {onlyEvent ? (
              <input type="hidden" name="eventId" value={onlyEvent.id} />
            ) : (
              <div className="flex flex-col gap-1">
                <label htmlFor="eventId" className="text-sm font-medium">
                  Event
                </label>
                <Select id="eventId" name="eventId" defaultValue={segment.eventId} className="w-64">
                  <option value="">Kies een event…</option>
                  {events.map((event) => (
                    <option key={event.id} value={event.id}>
                      {event.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div className="flex flex-col gap-1">
              <label htmlFor="segmentType" className="text-sm font-medium">
                Doelgroep
              </label>
              <Select id="segmentType" name="segmentType" defaultValue={segment.type} className="w-72">
                <option value="EVENT">Kopers van {onlyEvent ? onlyEvent.name : "dit event"}</option>
                <option value="ADDRESS_BOOK">Adresboek (excl. kopers van dit event)</option>
              </Select>
            </div>
            {segment.type === "EVENT" && (
              <>
                {(selectedEvent?.hasTickets ?? true) && (
                  <fieldset className="flex flex-col gap-1">
                    <legend className="text-sm font-medium">Producttype</legend>
                    <div className="flex gap-3">
                      {(["TICKET", "MERCHANDISE"] as ProductKind[]).map((kind) => (
                        <label key={kind} className="flex items-center gap-1.5 text-sm">
                          <input
                            type="checkbox"
                            name="productKinds"
                            value={kind}
                            defaultChecked={(segment.productKinds ?? []).includes(kind)}
                            className="h-4 w-4 rounded border-input"
                          />
                          {kind === "TICKET" ? "Ticket" : "Product"}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                )}
                {(selectedEvent?.hasTickets ?? true) && (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="checkedInFilter" className="text-sm font-medium">
                      Check-in-status
                    </label>
                    <Select
                      id="checkedInFilter"
                      name="checkedInFilter"
                      defaultValue={segment.checkedInFilter}
                      className="w-48"
                    >
                      <option value="ANY">Iedereen</option>
                      <option value="NOT_CHECKED_IN">Nog niet ingecheckt</option>
                      <option value="CHECKED_IN">Al ingecheckt</option>
                    </Select>
                  </div>
                )}
                {!(selectedEvent?.hasTickets ?? true) && (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="pickupSlotFilter" className="text-sm font-medium">
                      Tijdslot afhalen
                    </label>
                    <Select
                      id="pickupSlotFilter"
                      name="pickupSlotFilter"
                      defaultValue={segment.pickupSlotFilter ?? "ANY"}
                      className="w-64"
                    >
                      <option value="ANY">Iedereen</option>
                      <option value="WITH_SLOT">Alleen afhalers met een tijdslot</option>
                    </Select>
                  </div>
                )}
                {(selectedEvent?.isCancelled ?? false) && (
                  <div className="flex flex-col gap-1">
                    <label htmlFor="cancellationFilter" className="text-sm font-medium">
                      Annulering
                    </label>
                    <Select
                      id="cancellationFilter"
                      name="cancellationFilter"
                      defaultValue={segment.cancellationFilter}
                      className="w-56"
                    >
                      <option value="ANY">Iedereen</option>
                      <option value="HAS_NOTICE">Kopers met een keuzelink (keuzemail)</option>
                      <option value="NO_CHOICE_YET">Nog niet gekozen (herinnering)</option>
                      <option value="TEST_ONLY">Alleen testkopers (testen)</option>
                    </Select>
                  </div>
                )}
              </>
            )}
            <Button type="submit" variant="outline">
              Doelgroep tonen
            </Button>
          </form>
        </CardContent>
      </Card>

      {eventSelected ? (
        <Card>
          <CardHeader>
            <CardTitle>Mailing opstellen ({candidates.length} kandidaten)</CardTitle>
          </CardHeader>
          <CardContent>
            {isServiceSegment(segment) && (
              <p className="mb-4 rounded-lg border border-border px-3 py-2 text-sm text-muted-foreground">
                <strong className="text-foreground">
                  {serviceSegmentKind(segment) === "pickup_slot"
                    ? "Servicebericht over het afhalen."
                    : "Servicebericht over de annulering."}
                </strong>{" "}
                Ook kopers die zich hebben afgemeld voor wervende mailings (
                {candidates.filter((c) => c.optedOut).length} in deze lijst, gemarkeerd) krijgen deze mail, omdat het
                over hun eigen bestelling gaat. Gebruik deze doelgroep dus niet voor wervende tekst (meer kaarten
                verkopen, volgende evenementen).
              </p>
            )}
            <CampaignComposeForm
              key={JSON.stringify(segment)}
              segment={segment}
              candidates={candidates}
              templates={templates}
              layouts={layouts}
            />
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">Kies eerst een event om de doelgroep te bepalen.</p>
      )}
    </div>
  );
}
