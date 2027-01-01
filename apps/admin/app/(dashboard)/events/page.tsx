import { prisma, toAmsterdamDatetimeLocalValue } from "@lions/core";
import { Card, CardHeader, CardTitle, CardContent } from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { EditEventForm } from "./edit-event-form";
import { CreateEventForm } from "./create-event-form";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export default async function EventsPage() {
  const actor = await requireStaffRole(["ADMIN"]);

  const events = await prisma.event.findMany({
    where: { organizationId: actor.organizationId },
    // Actieve evenementen bovenaan, inactieve onderaan; daarbinnen op datum.
    orderBy: [{ isVisible: "desc" }, { startsAt: "asc" }],
  });

  return (
    <div className="flex flex-col gap-4">
      {events.map((event) => {
        const theme = isRecord(event.theme) ? event.theme : {};
        return (
          <EditEventForm
            key={event.id}
            event={{
              id: event.id,
              name: event.name,
              slug: event.slug,
              domain: event.domain ?? "",
              senderName: event.senderName ?? "",
              senderEmail: event.senderEmail ?? "",
              replyToEmail: event.replyToEmail ?? "",
              description: event.description ?? "",
              venue: event.venue ?? "",
              startsAt: toAmsterdamDatetimeLocalValue(event.startsAt),
              endsAt: event.endsAt ? toAmsterdamDatetimeLocalValue(event.endsAt) : "",
              status: event.status,
              isVisible: event.isVisible,
              repeatsYearly: event.repeatsYearly,
              deliveryEnabled: event.deliveryEnabled,
              deliveryFee: event.deliveryFeeCents ? (event.deliveryFeeCents / 100).toFixed(2).replace(".", ",") : "",
              deliveryPostcodes: event.deliveryPostcodes ?? "",
              onlineOrdersCloseAt: event.onlineOrdersCloseAt
                ? toAmsterdamDatetimeLocalValue(event.onlineOrdersCloseAt)
                : "",
              onlineOrdersClosedMessage: event.onlineOrdersClosedMessage ?? "",
              showOrderCountdown: event.showOrderCountdown,
              orderCountdownStartsAt: event.orderCountdownStartsAt
                ? toAmsterdamDatetimeLocalValue(event.orderCountdownStartsAt)
                : "",
              minOrder: event.minOrderCents != null ? (event.minOrderCents / 100).toFixed(2).replace(".", ",") : "",
              deliveryFreeFrom:
                event.deliveryFreeFromCents != null
                  ? (event.deliveryFreeFromCents / 100).toFixed(2).replace(".", ",")
                  : "",
              primaryColor: str(theme.primaryColor),
              backgroundColor: str(theme.backgroundColor),
              accentColor: str(theme.accentColor),
              donationColor: str(theme.donationColor),
              logoUrl: str(theme.logoUrl),
              heroImageUrl: str(theme.heroImageUrl),
              dark: theme.dark === "true",
              preset: str(theme.preset),
              fontHeading: str(theme.fontHeading),
              fontBody: str(theme.fontBody),
            }}
          />
        );
      })}

      <Card>
        <CardHeader>
          <CardTitle>Nieuw event</CardTitle>
        </CardHeader>
        <CardContent>
          <CreateEventForm />
        </CardContent>
      </Card>
    </div>
  );
}
