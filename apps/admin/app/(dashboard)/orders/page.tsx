import Link from "next/link";
import { prisma } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { EventFilter } from "./event-filter";
import { OrdersTable } from "./orders-table";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string }>;
}) {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const { eventId } = await searchParams;

  // Alleen bestellingen van actieve evenementen (Event.isVisible); de keuzelijst toont ook alleen
  // die, en verdwijnt helemaal zolang er maar één actief evenement is.
  const events = await prisma.event.findMany({
    where: { organizationId: actor.organizationId, isVisible: true },
    orderBy: { startsAt: "asc" },
    select: { id: true, name: true },
  });
  const selectedId = events.some((e) => e.id === eventId) ? eventId : undefined;

  const [ordersRaw, inactiveCount, optOuts] = await Promise.all([
    prisma.order.findMany({
      where: { isVisible: true, ...(selectedId ? { eventId: selectedId } : { eventId: { in: events.map((e) => e.id) } }) },
      orderBy: { createdAt: "desc" },
      include: {
        items: { include: { product: { select: { name: true, kind: true } } } },
        tickets: { include: { checkIns: true } },
        event: true,
      },
      take: 100,
    }),
    prisma.order.count({ where: { isVisible: false } }),
    prisma.emailOptOut.findMany({ select: { email: true } }),
  ]);
  // Zelfde lowercase-Set-aanpak als buildSegmentRecipients (packages/core/src/email/
  // segment.ts), zodat een afwijkende hoofdlettering tussen EmailOptOut en Order.buyerEmail
  // (twee losse invoermomenten) de match niet mist.
  const optedOutEmails = new Set(optOuts.map((o) => o.email.toLowerCase()));
  const orders = ordersRaw.map((order) => ({ ...order, emailOptedOut: optedOutEmails.has(order.buyerEmail.toLowerCase()) }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        {events.length > 1 ? <EventFilter events={events} selectedId={selectedId} /> : <div />}
        <Link href="/orders/inactief" className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground">
          Inactieve bestellingen bekijken{inactiveCount > 0 ? ` (${inactiveCount})` : ""}
        </Link>
      </div>
      <OrdersTable orders={orders} mode="active" canDelete={false} />
    </div>
  );
}
