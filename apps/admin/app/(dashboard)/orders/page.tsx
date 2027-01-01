import Link from "next/link";
import { ensurePickupSlots, prisma, slotLabel } from "@lions/core";
import type { Prisma } from "@lions/db";
import { buttonVariants } from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { EventFilter } from "./event-filter";
import { OrdersTable } from "./orders-table";
import { OrderSearch } from "./order-search";

// Filter op afhalen: nog niet afgehaald (betaald, met iets om op te halen/te bezorgen) of al afgehaald/bezorgd.
const PICKUP_FILTERS = {
  open: {
    label: "Nog niet afgehaald",
    where: {
      status: "PAID",
      pickedUpAt: null,
      items: { some: { product: { kind: { not: "DONATION" } } } },
    } satisfies Prisma.OrderWhereInput,
  },
  done: { label: "Afgehaald / bezorgd", where: { pickedUpAt: { not: null } } satisfies Prisma.OrderWhereInput },
} as const;
type PickupFilter = keyof typeof PICKUP_FILTERS;

/** Zoeken op koper: elk woord moet ergens voorkomen (naam, e-mail, telefoon, adres, postcode, bestelnummer of
 * Mollie-betaling), dus "jan berg" vindt ook "Jan van den Berg". */
function searchWhere(query: string): Prisma.OrderWhereInput | null {
  // Cijfergroepen eerst aan elkaar ("+31 6 1234 5678", "06-1234 5678"), zodat een telefoonnummer één zoekwoord is.
  const joined = query.trim().replace(/(?<=[\d+])[\s\-().]+(?=\d)/g, "");
  const terms = joined.split(/\s+/).filter(Boolean).slice(0, 6);
  if (terms.length === 0) return null;
  return {
    AND: terms.map((t): Prisma.OrderWhereInput => {
      const compact = t.replace(/[-.]/g, "");
      let digits = t.replace(/\D/g, "");
      if (/^(\+|00)?31\d{9}$/.test(t.replace(/[\s\-().]/g, ""))) digits = "0" + digits.slice(-9);
      const text = { contains: t, mode: "insensitive" as const };
      return {
        OR: [
          { buyerName: text },
          { buyerEmail: text },
          { deliveryStreet: text },
          { deliveryCity: text },
          { deliveryPostcode: { contains: compact.toUpperCase() } },
          { molliePaymentId: { contains: compact } },
          ...(compact.length >= 4 ? [{ id: { endsWith: compact.toLowerCase() } }] : []),
          ...(digits.length >= 3 ? [{ buyerPhone: { contains: digits } }] : []),
        ],
      };
    }),
  };
}

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string; afhalen?: string; zoek?: string }>;
}) {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const { eventId, afhalen, zoek } = await searchParams;
  const query = (zoek ?? "").slice(0, 100);
  const search = searchWhere(query);
  const pickup: PickupFilter | null = afhalen === "open" || afhalen === "done" ? afhalen : null;

  // Alleen bestellingen van actieve evenementen (Event.isVisible); de keuzelijst toont ook alleen
  // die, en verdwijnt helemaal zolang er maar één actief evenement is.
  const events = await prisma.event.findMany({
    where: { organizationId: actor.organizationId, isVisible: true },
    orderBy: { startsAt: "asc" },
    select: { id: true, name: true },
  });
  const selectedId = events.some((e) => e.id === eventId) ? eventId : undefined;

  // Afhaal-tijdslots (admin → Tijdslots): eerst ontbrekende slots toewijzen, zodat een net betaalde
  // bestelling meteen zijn slot laat zien.
  const slotStates = new Map(
    await Promise.all(
      events
        .filter((e) => !selectedId || e.id === selectedId)
        .map(async (e) => [e.id, await ensurePickupSlots({ id: e.id, organizationId: actor.organizationId })] as const),
    ),
  );
  const baseWhere: Prisma.OrderWhereInput = {
    isVisible: true,
    ...(selectedId ? { eventId: selectedId } : { eventId: { in: events.map((e) => e.id) } }),
    ...(search ?? {}),
  };
  const [ordersRaw, inactiveCount, optOuts, allCount, openCount, doneCount] = await Promise.all([
    prisma.order.findMany({
      where: pickup ? { AND: [baseWhere, PICKUP_FILTERS[pickup].where] } : baseWhere,
      orderBy: { createdAt: "desc" },
      include: {
        items: { include: { product: { select: { name: true, kind: true } } } },
        tickets: { include: { checkIns: true } },
        event: true,
      },
      // Met een filter alles tonen (de lijst wordt dan vanzelf korter); anders de laatste 100.
      take: pickup || search ? 2000 : 100,
    }),
    prisma.order.count({ where: { isVisible: false } }),
    prisma.emailOptOut.findMany({ select: { email: true } }),
    prisma.order.count({ where: baseWhere }),
    prisma.order.count({ where: { AND: [baseWhere, PICKUP_FILTERS.open.where] } }),
    prisma.order.count({ where: { AND: [baseWhere, PICKUP_FILTERS.done.where] } }),
  ]);
  const filterHref = (value: PickupFilter | null) => {
    const q = new URLSearchParams();
    if (selectedId) q.set("eventId", selectedId);
    if (value) q.set("afhalen", value);
    if (query) q.set("zoek", query);
    const qs = q.toString();
    return qs ? `/orders?${qs}` : "/orders";
  };
  const filterButtons: { value: PickupFilter | null; label: string; count: number }[] = [
    { value: null, label: "Alle", count: allCount },
    { value: "open", label: PICKUP_FILTERS.open.label, count: openCount },
    { value: "done", label: PICKUP_FILTERS.done.label, count: doneCount },
  ];
  // Zelfde lowercase-Set-aanpak als buildSegmentRecipients (packages/core/src/email/
  // segment.ts), zodat een afwijkende hoofdlettering tussen EmailOptOut en Order.buyerEmail
  // (twee losse invoermomenten) de match niet mist.
  const optedOutEmails = new Set(optOuts.map((o) => o.email.toLowerCase()));
  const orders = ordersRaw.map((order) => {
    const state = slotStates.get(order.eventId);
    const start = state?.slotOf.get(order.id);
    return {
      ...order,
      emailOptedOut: optedOutEmails.has(order.buyerEmail.toLowerCase()),
      slot: start && state ? slotLabel(start, state.config.minutes) : null,
    };
  });

  return (
    <div className="flex flex-col gap-4">
      <OrderSearch initial={query} />
      <div className="flex items-center justify-between gap-4">
        {events.length > 1 ? <EventFilter events={events} selectedId={selectedId} /> : <div />}
        <Link
          href="/orders/inactief"
          className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
        >
          Inactieve bestellingen bekijken{inactiveCount > 0 ? ` (${inactiveCount})` : ""}
        </Link>
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter op afhalen">
        {filterButtons.map((b) => (
          <Link
            key={b.label}
            href={filterHref(b.value)}
            aria-current={pickup === b.value ? "page" : undefined}
            className={buttonVariants({ size: "sm", variant: pickup === b.value ? "default" : "outline" })}
          >
            {b.label} ({b.count})
          </Link>
        ))}
        {!pickup && !search && allCount > orders.length && (
          <span className="text-xs text-muted-foreground">De laatste {orders.length} worden getoond.</span>
        )}
      </div>
      {search && orders.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          Geen bestellingen gevonden voor “{query}”.
        </p>
      ) : (
        <OrdersTable orders={orders} mode="active" canDelete={false} />
      )}
    </div>
  );
}
