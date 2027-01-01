import { NextResponse } from "next/server";
import {
  prisma,
  verifyQrToken,
  verifyPickupToken,
  isPickupToken,
  hasEventAccess,
  formatAddressLines,
  loadPickupSlotConfig,
  slotLabel,
  buyerKeys,
} from "@lions/core";
import { getScannerActor, type ScannerActor } from "@/lib/actor";

/** Verkoper: alleen zijn eigen evenement; DOOR_STAFF: evenementen met toegang; ADMIN: alles. */
async function canAccessEvent(actor: ScannerActor, eventId: string): Promise<boolean> {
  if (actor.kind === "staff") return actor.staff.eventId === eventId;
  if (actor.user.role === "ADMIN") return true;
  return hasEventAccess(actor.user, eventId);
}

interface TicketInfo {
  buyerName: string;
  ticketTypeName: string;
  extraItems: { productName: string; quantity: number }[];
}

/** Valideert + verwerkt een gescande ticket-QR of afhaalbewijs. Geeft bij geen toegang een nette
 * JSON-status (geen redirect), want de scanner-client (met offline-wachtrij) roept dit aan. */
export async function POST(request: Request) {
  // Ingelogde ADMIN/DOOR_STAFF of een verkoper via zijn QR-code (lib/actor.ts).
  const actor = await getScannerActor();
  if (!actor) return NextResponse.json({ status: "invalid", error: "Niet ingelogd." }, { status: 401 });

  const body = await request.json().catch(() => null);
  const qrToken = typeof body?.qrToken === "string" ? body.qrToken : null;
  const device = typeof body?.device === "string" ? body.device.slice(0, 200) : null;

  if (!qrToken) {
    return NextResponse.json({ status: "invalid" }, { status: 400 });
  }

  // Afhaalbewijs (productverkoop, bv. oliebollen): andere code, andere afhandeling.
  if (isPickupToken(qrToken)) return handlePickup(actor, qrToken);

  const verified = verifyQrToken(qrToken);
  if (!verified) {
    return NextResponse.json({ status: "invalid" });
  }

  {
    const ticketPreview = await prisma.ticket.findUnique({
      where: { id: verified.ticketId },
      select: { order: { select: { eventId: true } } },
    });
    if (!ticketPreview) {
      return NextResponse.json({ status: "invalid" });
    }
    if (!(await canAccessEvent(actor, ticketPreview.order.eventId))) {
      return NextResponse.json({ status: "no_access" });
    }
  }

  // Atomisch: SELECT ... FOR UPDATE voorkomt dat twee gelijktijdige scans van hetzelfde
  // ticket allebei als "eerste keer" worden verwerkt — zelfde lock-patroon als de
  // bestaande kassaflow (packages/core/src/checkout/create-order.ts).
  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string; status: string }[]>`
      SELECT id, status FROM "tickets" WHERE id = ${verified.ticketId} FOR UPDATE`;
    const ticket = locked[0];
    if (!ticket) return { status: "invalid" as const };
    if (ticket.status === "CANCELLED") return { status: "cancelled" as const };
    if (ticket.status === "CHECKED_IN") return { status: "already_checked_in" as const };

    await tx.ticket.update({ where: { id: ticket.id }, data: { status: "CHECKED_IN" } });
    await tx.checkIn.create({ data: { ticketId: ticket.id, scannedBy: actor.label, device } });

    return { status: "ok" as const };
  });

  let ticketInfo: TicketInfo | null = null;
  if (result.status === "ok" || result.status === "already_checked_in") {
    const ticket = await prisma.ticket.findUnique({
      where: { id: verified.ticketId },
      include: {
        order: { include: { items: { include: { product: true } } } },
        product: true,
      },
    });
    if (ticket) {
      // "Extra producten": feestartikelen in dezelfde bestelling, zodat de deurbemanning
      // meteen ziet of er bv. ook een muntje/consumptiebon is meegekocht bij dit ticket.
      const extraItems = ticket.order.items
        .filter((item) => item.product.kind === "MERCHANDISE")
        .map((item) => ({ productName: item.product.name, quantity: item.quantity }));
      ticketInfo = { buyerName: ticket.order.buyerName, ticketTypeName: ticket.product.name, extraItems };
    }
  }

  return NextResponse.json({ status: result.status, ticket: ticketInfo });
}

type OrderForItems = {
  items: { quantity: number; product: { name: string; kind: string } }[];
  powderedSugarBags: number;
};

/** Wat er meegegeven moet worden: producten samengeteld per naam, zonder donaties, plus poedersuiker. */
function itemsToHandOver(order: OrderForItems): { productName: string; quantity: number }[] {
  const items = new Map<string, number>();
  for (const item of order.items) {
    if (item.product.kind === "DONATION") continue;
    items.set(item.product.name, (items.get(item.product.name) ?? 0) + item.quantity);
  }
  // Poedersuiker staat als gewone regel in de lijst, zodat het afhaalteam het niet vergeet.
  if (order.powderedSugarBags > 0) items.set("Zakje poedersuiker", order.powderedSugarBags);
  return [...items].map(([productName, quantity]) => ({ productName, quantity }));
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Andere betaalde bestellingen van dezelfde koper (zelfde e-mailadres of telefoonnummer, zie buyerKeys) bij
 * hetzelfde evenement: iemand die op verschillende momenten besteld heeft. Alleen bestellingen met iets om mee te
 * geven (geen losse donaties). */
async function linkedOrders(
  db: Tx | typeof prisma,
  order: { id: string; eventId: string; buyerEmail: string; buyerPhone: string | null },
) {
  const keys = new Set(buyerKeys(order));
  if (keys.size === 0) return [];
  const candidates = await db.order.findMany({
    where: {
      eventId: order.eventId,
      status: "PAID",
      isVisible: true,
      id: { not: order.id },
      OR: [
        { buyerEmail: { equals: order.buyerEmail.trim(), mode: "insensitive" } },
        ...(order.buyerPhone ? [{ buyerPhone: order.buyerPhone }] : []),
      ],
    },
    orderBy: { createdAt: "asc" },
    include: { items: { include: { product: { select: { name: true, kind: true } } } } },
  });
  return candidates.filter(
    (c) => buyerKeys(c).some((k) => keys.has(k)) && c.items.some((i) => i.product.kind !== "DONATION"),
  );
}

/** Scan van een afhaalbewijs (packages/core/src/orders/pickup.ts): eerste scan zet de bestelling op
 * "afgehaald" en toont wat er meegegeven moet worden; een volgende scan waarschuwt. Heeft dezelfde koper nog
 * andere afhaalbestellingen die nog niet zijn opgehaald, dan worden die in één keer mee opgehaald (en getoond).
 * Zelfde FOR UPDATE-slot als bij tickets, zodat twee gelijktijdige scans niet allebei "eerste" zijn. */
async function handlePickup(actor: ScannerActor, qrToken: string) {
  const verified = verifyPickupToken(qrToken);
  if (!verified) return NextResponse.json({ status: "invalid" });

  const preview = await prisma.order.findUnique({ where: { id: verified.orderId }, select: { eventId: true } });
  if (!preview) return NextResponse.json({ status: "invalid" });
  if (!(await canAccessEvent(actor, preview.eventId))) {
    return NextResponse.json({ status: "no_access" });
  }

  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      { id: string; status: string; pickedUpAt: Date | null; pickedUpBy: string | null }[]
    >`SELECT id, status, "pickedUpAt", "pickedUpBy" FROM "orders" WHERE id = ${verified.orderId} FOR UPDATE`;
    const order = locked[0];
    if (!order) return { status: "invalid" as const, markedIds: [] as string[] };
    if (order.status !== "PAID") return { status: "not_paid" as const, markedIds: [] as string[] };
    if (order.pickedUpAt)
      return {
        status: "already_picked_up" as const,
        pickedUpAt: order.pickedUpAt,
        pickedUpBy: order.pickedUpBy,
        markedIds: [] as string[],
      };
    const now = new Date();
    const full = await tx.order.update({
      where: { id: order.id },
      data: { pickedUpAt: now, pickedUpBy: actor.label },
      select: { id: true, eventId: true, buyerEmail: true, buyerPhone: true, isDelivery: true },
    });
    // Gekoppelde afhaalbestellingen die nog niet zijn opgehaald: meteen mee (alleen afhalen; een bezorging niet).
    const toMark = full.isDelivery
      ? []
      : (await linkedOrders(tx, full)).filter((c) => !c.pickedUpAt && !c.isDelivery).map((c) => c.id);
    if (toMark.length > 0) {
      await tx.order.updateMany({
        where: { id: { in: toMark }, pickedUpAt: null },
        data: { pickedUpAt: now, pickedUpBy: `${actor.label} (samen met ${order.id.slice(-8).toUpperCase()})` },
      });
    }
    return { status: "picked_up" as const, markedIds: toMark };
  });

  const order = await prisma.order.findUnique({
    where: { id: verified.orderId },
    include: { items: { include: { product: true } }, event: true },
  });
  // Tijdslot alleen tonen (niet toewijzen): het afhaalteam ziet of iemand vroeg of laat is. Alleen als
  // de tijdslots aanstaan (admin → Tijdslots).
  const slotConfig = order && !order.isDelivery ? await loadPickupSlotConfig(order.event) : null;
  const assignment = slotConfig?.enabled
    ? await prisma.pickupSlotAssignment.findUnique({ where: { orderId: order!.id }, select: { slotStart: true } })
    : null;
  const slot = assignment && slotConfig ? slotLabel(assignment.slotStart, slotConfig.minutes) : null;
  const linked =
    order && (result.status === "picked_up" || result.status === "already_picked_up")
      ? await linkedOrders(prisma, order)
      : [];
  return NextResponse.json({
    status: result.status,
    pickup: order
      ? {
          buyerName: order.buyerName,
          orderNumber: order.id.slice(-8).toUpperCase(),
          deliveryAddress: order.isDelivery
            ? formatAddressLines({
                street: order.deliveryStreet,
                houseNumber: order.deliveryHouseNumber,
                houseNumberAddition: order.deliveryHouseNumberAddition,
                postcode: order.deliveryPostcode,
                city: order.deliveryCity,
              }).join(", ")
            : null,
          items: itemsToHandOver(order),
          pickedUpAt: "pickedUpAt" in result && result.pickedUpAt ? result.pickedUpAt.toISOString() : null,
          pickedUpBy: "pickedUpBy" in result ? (result.pickedUpBy ?? null) : null,
          slot,
          linked: linked.map((l) => ({
            orderNumber: l.id.slice(-8).toUpperCase(),
            orderedAt: l.createdAt.toISOString(),
            items: itemsToHandOver(l),
            isDelivery: l.isDelivery,
            markedNow: result.markedIds.includes(l.id),
            pickedUpAt: l.pickedUpAt ? l.pickedUpAt.toISOString() : null,
            pickedUpBy: l.pickedUpBy,
          })),
        }
      : null,
  });
}
