import Link from "next/link";
import { prisma } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { EventFilter } from "../orders/event-filter";
import { StallSalesTable } from "./stall-sales-table";
import { loadStallSales, STALL_SALES_LIMIT } from "./load-sales";

/** Alle kraamverkopen (scanner-app → Kraamverkoop), zelfde opzet als /orders: selecteren en op inactief
 * zetten (bv. testverkopen); verwijderen kan daarna vanuit /kraamverkopen/inactief. */
export default async function StallSalesPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const { eventId } = await searchParams;

  const events = await prisma.event.findMany({
    where: { organizationId: actor.organizationId, isVisible: true },
    orderBy: { startsAt: "asc" },
    select: { id: true, name: true },
  });
  const selectedId = events.some((e) => e.id === eventId) ? eventId : undefined;
  const eventIds = selectedId ? [selectedId] : events.map((e) => e.id);

  const [{ sales, truncated }, inactiveCount] = await Promise.all([
    loadStallSales({ organizationId: actor.organizationId, isVisible: true, eventIds }),
    prisma.stallSale.count({ where: { isVisible: false, event: { organizationId: actor.organizationId } } }),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        {events.length > 1 ? (
          <EventFilter events={events} selectedId={selectedId} basePath="/kraamverkopen" />
        ) : (
          <div />
        )}
        <Link
          href="/kraamverkopen/inactief"
          className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          Inactieve kraamverkopen bekijken{inactiveCount > 0 ? ` (${inactiveCount})` : ""}
        </Link>
      </div>
      {truncated && (
        <p className="text-sm text-muted-foreground">De nieuwste {STALL_SALES_LIMIT} verkopen worden getoond.</p>
      )}
      <StallSalesTable sales={sales} mode="active" canDelete={false} showEvent={!selectedId && events.length > 1} />
    </div>
  );
}
