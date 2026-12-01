import { prisma, type AppUser } from "@lions/core";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-primary px-4 py-3.5 text-primary-foreground">
      <p className="text-xs text-primary-foreground/80">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

const euro = (cents: number) => `€${(cents / 100).toFixed(2).replace(".", ",")}`;

/** Het dashboard past zich aan het soort evenement aan: een evenement met tickets (het feest) toont
 * tickets, capaciteit, check-ins en "feestartikelen"; een productverkoop zonder tickets (de
 * oliebollen) toont bestellingen, verkochte stuks en per product wat er verkocht is en nog op
 * voorraad ligt — handig om te weten hoeveel er gebakken moet worden. */
async function SalesDashboard({ actor, eventIdParam }: { actor: AppUser; eventIdParam?: string }) {
  const { events, selected: event } = await getSelectedEvent(actor, eventIdParam);
  if (!event) {
    return <p className="text-sm text-muted-foreground">Er is geen actief evenement.</p>;
  }

  // isVisible: true op elke order-gebaseerde query: "op inactief zetten" (Order.isVisible)
  // verbergt een bestelling uit deze cijfers, ook al blijft de onderliggende voorraad
  // (Product.reservedStock/soldStock, en dus capaciteit/voorraad hieronder) bewust
  // ongemoeid — dat is een apart, expliciet besloten gedrag (zie setOrderVisibility,
  // packages/core/checkout/set-order-visibility.ts): inactief is puur zichtbaarheid, geen
  // annulering.
  const [paidAgg, failedCount, products, soldTicketCount, checkedInCount, paidItems] = await Promise.all([
    prisma.order.aggregate({
      where: { eventId: event.id, status: "PAID", isVisible: true },
      _count: true,
      _sum: { totalCents: true },
    }),
    prisma.order.count({
      where: { eventId: event.id, status: { in: ["FAILED", "CANCELLED", "EXPIRED"] }, isVisible: true },
    }),
    prisma.product.findMany({ where: { eventId: event.id }, orderBy: [{ kind: "asc" }, { name: "asc" }] }),
    prisma.ticket.count({
      where: { order: { eventId: event.id, isVisible: true }, status: { not: "CANCELLED" } },
    }),
    prisma.ticket.count({ where: { order: { eventId: event.id, isVisible: true }, status: "CHECKED_IN" } }),
    // Aantal en omzet per product: omzet per regel = quantity * unitPriceCents (staffel- en
    // combiprijzen zitten al in unitPriceCents), dat kan Prisma's aggregate() niet, dus zelf optellen.
    prisma.orderItem.findMany({
      where: { order: { eventId: event.id, status: "PAID", isVisible: true } },
      select: { productId: true, quantity: true, unitPriceCents: true },
    }),
  ]);

  const perProduct = new Map<string, { quantity: number; cents: number }>();
  for (const item of paidItems) {
    const row = perProduct.get(item.productId) ?? { quantity: 0, cents: 0 };
    row.quantity += item.quantity;
    row.cents += item.quantity * item.unitPriceCents;
    perProduct.set(item.productId, row);
  }
  const totalsFor = (kind: string) =>
    products
      .filter((p) => p.kind === kind)
      .reduce(
        (acc, p) => {
          const row = perProduct.get(p.id);
          return { quantity: acc.quantity + (row?.quantity ?? 0), cents: acc.cents + (row?.cents ?? 0) };
        },
        { quantity: 0, cents: 0 },
      );

  const ticketProducts = products.filter((p) => p.kind === "TICKET");
  const hasTickets = ticketProducts.length > 0;
  const hasMerch = products.some((p) => p.kind === "MERCHANDISE");
  const hasDonations = products.some((p) => p.kind === "DONATION");
  const merch = totalsFor("MERCHANDISE");
  const donations = totalsFor("DONATION");

  const revenueCents = paidAgg._sum.totalCents ?? 0;
  const paidOrderCount = paidAgg._count;
  const totalCapacity = ticketProducts.reduce((sum, t) => sum + t.totalStock, 0);
  const remainingCapacity = ticketProducts.reduce((sum, t) => sum + (t.totalStock - t.reservedStock - t.soldStock), 0);
  const conversionDenominator = paidOrderCount + failedCount;
  const conversionRate = conversionDenominator > 0 ? Math.round((paidOrderCount / conversionDenominator) * 100) : null;

  // Bij een feest heten de overige producten "feestartikelen"; bij een productverkoop gewoon producten.
  const merchLabel = hasTickets ? "feestartikelen" : "producten";
  // Per-product-overzicht: bij een productverkoop de kern van het dashboard; bij een feest alleen
  // als er naast tickets ook iets anders verkocht wordt.
  const tableProducts = products.filter((p) => p.kind !== "DONATION" && (p.isActive || perProduct.has(p.id)));

  // Inkoopwaarde = verkochte stuks × de (huidige) kostprijs per product; resultaat = omzet − inkoop.
  // Alleen tonen zodra er voor minstens één product een kostprijs is ingevuld. Donaties hebben geen
  // inkoop. Verkochte producten zonder kostprijs tellen niet mee en worden apart genoemd.
  const costFor = (p: (typeof products)[number]) =>
    p.costPriceCents === null ? null : (perProduct.get(p.id)?.quantity ?? 0) * p.costPriceCents;
  const showCost = products.some((p) => p.kind !== "DONATION" && p.costPriceCents !== null);
  const costCents = products.reduce((sum, p) => sum + (p.kind === "DONATION" ? 0 : (costFor(p) ?? 0)), 0);
  const resultCents = revenueCents - costCents;
  const soldWithoutCost = products.filter(
    (p) => p.kind !== "DONATION" && p.costPriceCents === null && perProduct.has(p.id),
  );

  return (
    <div className="flex flex-col gap-4">
      <EventTabs events={events} selectedId={event.id} basePath="/" />
      <p className="text-sm text-muted-foreground">Event: {event.name}</p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <StatTile label="Omzet" value={euro(revenueCents)} />
        {showCost && (
          <>
            <StatTile label="Inkoopwaarde" value={euro(costCents)} />
            <StatTile label="Resultaat" value={euro(resultCents)} />
          </>
        )}
        {hasTickets ? (
          <>
            <StatTile label="Verkochte tickets" value={String(soldTicketCount)} />
            <StatTile label="Resterende capaciteit" value={`${remainingCapacity} / ${totalCapacity}`} />
            <StatTile label="Ingecheckt" value={String(checkedInCount)} />
          </>
        ) : (
          <>
            <StatTile label="Betaalde bestellingen" value={String(paidOrderCount)} />
            <StatTile label="Verkochte producten" value={String(merch.quantity)} />
            <StatTile
              label="Gemiddeld per bestelling"
              value={paidOrderCount > 0 ? euro(Math.round(revenueCents / paidOrderCount)) : "—"}
            />
          </>
        )}
        <StatTile label="Conversie" value={conversionRate === null ? "—" : `${conversionRate}%`} />
        <StatTile label="Mislukte betalingen" value={String(failedCount)} />
        {hasTickets && hasMerch && (
          <>
            <StatTile label={`Verkochte ${merchLabel}`} value={String(merch.quantity)} />
            <StatTile label={`Omzet ${merchLabel}`} value={euro(merch.cents)} />
          </>
        )}
        {hasDonations && (
          <>
            <StatTile label="Aantal donaties" value={String(donations.quantity)} />
            <StatTile label="Omzet donaties" value={euro(donations.cents)} />
          </>
        )}
      </div>
      {showCost && soldWithoutCost.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Zonder kostprijs (telt niet mee in inkoopwaarde en resultaat): {soldWithoutCost.map((p) => p.name).join(", ")}
          . Vul de kostprijs in bij Producten.
        </p>
      )}

      {(!hasTickets || hasMerch) && tableProducts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Verkoop per product</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Verkocht</TableHead>
                  <TableHead className="text-right">Omzet</TableHead>
                  {showCost && <TableHead className="text-right">Inkoop</TableHead>}
                  {showCost && <TableHead className="text-right">Resultaat</TableHead>}
                  <TableHead className="text-right">Nog op voorraad</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tableProducts.map((p) => {
                  const row = perProduct.get(p.id);
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        {p.name}
                        {!p.isActive && <span className="ml-1 text-xs text-muted-foreground">(inactief)</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{row?.quantity ?? 0}</TableCell>
                      <TableCell className="text-right tabular-nums">{euro(row?.cents ?? 0)}</TableCell>
                      {showCost && (
                        <TableCell className="text-right tabular-nums">
                          {costFor(p) === null ? "—" : euro(costFor(p)!)}
                        </TableCell>
                      )}
                      {showCost && (
                        <TableCell className="text-right tabular-nums">
                          {costFor(p) === null ? "—" : euro((row?.cents ?? 0) - costFor(p)!)}
                        </TableCell>
                      )}
                      <TableCell className="text-right tabular-nums">
                        {p.totalStock - p.reservedStock - p.soldStock} / {p.totalStock}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const user = await requireStaffRole(["ADMIN", "FINANCE", "EDITOR"]);
  const { eventId } = await searchParams;

  if (user.role === "ADMIN" || user.role === "FINANCE") {
    return <SalesDashboard actor={user} eventIdParam={eventId} />;
  }

  return (
    <p className="text-sm text-muted-foreground">
      Ingelogd als {user.email} ({user.role}).
    </p>
  );
}
