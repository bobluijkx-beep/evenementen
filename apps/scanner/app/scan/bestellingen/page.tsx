import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma, hasEventAccess, loadPickupSlotConfig, slotLabel } from "@lions/core";
import { getScannerActor } from "@/lib/actor";
import { OrderList, type OrderListFilter, type OrderRow } from "./order-list";

export const metadata = { title: "Bestellingen" };
export const dynamic = "force-dynamic";

const FILTERS: OrderListFilter[] = ["open", "opgehaald", "alle"];

/** Alle betaalde webshopbestellingen (met iets om mee te geven) om op te zoeken, met of ze al zijn opgehaald: wanneer
 * en door wie. Verkoper: zijn eigen evenement; beheerder/deurpersoneel: de actieve evenementen met toegang. */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ filter?: string }> }) {
  const actor = await getScannerActor();
  if (!actor) redirect("/login");
  const { filter } = await searchParams;
  const initialFilter = FILTERS.includes(filter as OrderListFilter) ? (filter as OrderListFilter) : "open";

  let events: { id: string; organizationId: string }[];
  if (actor.kind === "staff") events = [{ id: actor.staff.eventId, organizationId: actor.staff.event.organizationId }];
  else {
    const visible = await prisma.event.findMany({
      where: { isVisible: true },
      select: { id: true, organizationId: true },
    });
    events =
      actor.user.role === "ADMIN"
        ? visible
        : (await Promise.all(visible.map(async (e) => ((await hasEventAccess(actor.user, e.id)) ? e : null)))).filter(
            (e): e is { id: string; organizationId: string } => e !== null,
          );
  }

  const [orders, slotMinutes] = await Promise.all([
    prisma.order.findMany({
      where: {
        eventId: { in: events.map((e) => e.id) },
        isVisible: true,
        status: "PAID",
        items: { some: { product: { kind: { not: "DONATION" } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 3000,
      include: {
        items: { include: { product: { select: { name: true, kind: true } } } },
        pickupSlot: { select: { slotStart: true } },
      },
    }),
    Promise.all(events.map(async (e) => [e.id, (await loadPickupSlotConfig(e)).minutes] as const)).then(
      (list) => new Map(list),
    ),
  ]);

  const rows: OrderRow[] = orders.map((o) => {
    const items = new Map<string, number>();
    for (const i of o.items) {
      if (i.product.kind === "DONATION") continue;
      items.set(i.product.name, (items.get(i.product.name) ?? 0) + i.quantity);
    }
    if (o.powderedSugarBags > 0) items.set("Zakje poedersuiker", o.powderedSugarBags);
    const slot = !o.isDelivery && o.pickupSlot ? o.pickupSlot.slotStart : null;
    const phoneDigits = (o.buyerPhone ?? "").replace(/\D/g, "").replace(/^31/, "0");
    return {
      id: o.id,
      orderNumber: o.id.slice(-8).toUpperCase(),
      buyerName: o.buyerName,
      orderedAt: o.createdAt.toISOString(),
      pickedUpAt: o.pickedUpAt?.toISOString() ?? null,
      pickedUpBy: o.pickedUpBy,
      isDelivery: o.isDelivery,
      slotStart: slot?.toISOString() ?? null,
      slotText: slot ? slotLabel(slot, slotMinutes.get(o.eventId) ?? 30) : null,
      items: [...items].map(([productName, quantity]) => `${quantity}× ${productName}`).join(", "),
      // Alleen om op te zoeken (niet getoond): e-mail, telefoon en bezorgadres.
      searchText: [o.buyerEmail, phoneDigits, o.deliveryStreet, o.deliveryPostcode?.replace(/\s/g, ""), o.deliveryCity]
        .filter(Boolean)
        .join(" ")
        .toLowerCase(),
    };
  });

  return (
    <main className="mx-auto flex h-dvh max-w-md flex-col gap-3 p-3">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <Link
          href="/scan"
          className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground shadow-sm"
        >
          ← Scanner
        </Link>
        <h1 className="text-lg font-bold">Bestellingen</h1>
      </div>
      <OrderList rows={rows} initialFilter={initialFilter} truncated={orders.length === 3000} />
    </main>
  );
}
