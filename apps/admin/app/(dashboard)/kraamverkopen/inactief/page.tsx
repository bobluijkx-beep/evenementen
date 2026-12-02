import Link from "next/link";
import { prisma } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { StallSalesTable } from "../stall-sales-table";
import { loadStallSales, STALL_SALES_LIMIT } from "../load-sales";

/** Afdeling "Inactief" van de kraamverkopen: weer actief maken, of (alleen ADMIN) definitief verwijderen. */
export default async function InactiveStallSalesPage() {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);

  const events = await prisma.event.findMany({
    where: { organizationId: actor.organizationId },
    select: { id: true },
  });
  const { sales, truncated } = await loadStallSales({
    organizationId: actor.organizationId,
    isVisible: false,
    eventIds: events.map((e) => e.id),
  });
  const showEvent = new Set(sales.map((s) => s.eventName)).size > 1;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-medium">Inactieve kraamverkopen</h1>
          <p className="text-sm text-muted-foreground">
            Tellen niet mee in het dashboard en de verkoopanalyse. Definitief verwijderen kan alleen hier.
          </p>
        </div>
        <Link
          href="/kraamverkopen"
          className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          ← Terug naar actieve kraamverkopen
        </Link>
      </div>
      {truncated && (
        <p className="text-sm text-muted-foreground">De nieuwste {STALL_SALES_LIMIT} verkopen worden getoond.</p>
      )}
      <StallSalesTable sales={sales} mode="inactive" canDelete={actor.role === "ADMIN"} showEvent={showEvent} />
    </div>
  );
}
