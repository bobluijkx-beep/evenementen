import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma, hasEventAccess } from "@lions/core";
import { getScannerActor } from "@/lib/actor";
import { PickedUpList, type PickedUpRow } from "./picked-up-list";

export const metadata = { title: "Opgehaald" };
export const dynamic = "force-dynamic";

/** Overzicht van de bestellingen die al zijn opgehaald (of bezorgd), nieuwste eerst, met het tijdstip van scannen
 * en wie er scande. Verkoper: zijn eigen evenement; beheerder/deurpersoneel: de actieve evenementen met toegang. */
export default async function PickedUpPage() {
  const actor = await getScannerActor();
  if (!actor) redirect("/login");

  let eventIds: string[];
  if (actor.kind === "staff") eventIds = [actor.staff.eventId];
  else {
    const events = await prisma.event.findMany({ where: { isVisible: true }, select: { id: true } });
    eventIds =
      actor.user.role === "ADMIN"
        ? events.map((e) => e.id)
        : (await Promise.all(events.map(async (e) => ((await hasEventAccess(actor.user, e.id)) ? e.id : null)))).filter(
            (id): id is string => id !== null,
          );
  }

  const [orders, openCount] = await Promise.all([
    prisma.order.findMany({
      where: { eventId: { in: eventIds }, isVisible: true, pickedUpAt: { not: null } },
      orderBy: { pickedUpAt: "desc" },
      take: 1000,
      include: { items: { include: { product: { select: { name: true, kind: true } } } } },
    }),
    prisma.order.count({
      where: {
        eventId: { in: eventIds },
        isVisible: true,
        status: "PAID",
        pickedUpAt: null,
        items: { some: { product: { kind: { not: "DONATION" } } } },
      },
    }),
  ]);

  const rows: PickedUpRow[] = orders.map((o) => {
    const items = new Map<string, number>();
    for (const i of o.items) {
      if (i.product.kind === "DONATION") continue;
      items.set(i.product.name, (items.get(i.product.name) ?? 0) + i.quantity);
    }
    if (o.powderedSugarBags > 0) items.set("Zakje poedersuiker", o.powderedSugarBags);
    return {
      id: o.id,
      orderNumber: o.id.slice(-8).toUpperCase(),
      buyerName: o.buyerName,
      pickedUpAt: o.pickedUpAt!.toISOString(),
      pickedUpBy: o.pickedUpBy,
      isDelivery: o.isDelivery,
      items: [...items].map(([productName, quantity]) => `${quantity}× ${productName}`).join(", "),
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
        <h1 className="text-lg font-bold">Opgehaald ({rows.length})</h1>
      </div>
      <p className="shrink-0 text-sm text-muted-foreground">
        Nog niet opgehaald: <strong>{openCount}</strong> betaalde bestelling{openCount === 1 ? "" : "en"}.
      </p>
      <PickedUpList rows={rows} truncated={orders.length === 1000} />
    </main>
  );
}
