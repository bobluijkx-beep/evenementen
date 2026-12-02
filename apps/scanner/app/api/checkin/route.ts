import { NextResponse } from "next/server";
import {
  prisma,
  verifyQrToken,
  verifyPickupToken,
  isPickupToken,
  getCurrentUser,
  requireRole,
  hasEventAccess,
  AuthError,
  type AppUser,
} from "@lions/core";
import { getSupabaseServerClient } from "@/lib/supabase-server";

interface TicketInfo {
  buyerName: string;
  ticketTypeName: string;
  extraItems: { productName: string; quantity: number }[];
}

/** Valideert + verwerkt een gescande ticket-QR. Gebruikt hier bewust getCurrentUser/
 * requireRole rechtstreeks in plaats van requireStaffRole() uit lib/require-role.ts:
 * die laatste doet een redirect() bij een auth-fout, wat voor een JSON-API-endpoint
 * (aangeroepen vanuit de scanner-client-JS, ook met een offline-wachtrij) een verwarrende
 * HTML-redirect-response zou geven in plaats van een nette foutstatus. */
export async function POST(request: Request) {
  const supabase = await getSupabaseServerClient();
  const user = await getCurrentUser(supabase);

  let actor;
  try {
    actor = requireRole(user, ["ADMIN", "DOOR_STAFF"]);
  } catch (err) {
    if (err instanceof AuthError) {
      return NextResponse.json({ status: "invalid", error: err.message }, { status: err.status });
    }
    throw err;
  }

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

  if (actor.role === "DOOR_STAFF") {
    const ticketPreview = await prisma.ticket.findUnique({
      where: { id: verified.ticketId },
      select: { order: { select: { eventId: true } } },
    });
    if (!ticketPreview) {
      return NextResponse.json({ status: "invalid" });
    }
    if (!(await hasEventAccess(actor, ticketPreview.order.eventId))) {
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
    await tx.checkIn.create({ data: { ticketId: ticket.id, scannedBy: actor.email, device } });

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

/** Scan van een afhaalbewijs (packages/core/src/orders/pickup.ts): eerste scan zet de bestelling op
 * "afgehaald" en toont wat er meegegeven moet worden; een volgende scan waarschuwt. Zelfde
 * FOR UPDATE-slot als bij tickets, zodat twee gelijktijdige scans niet allebei "eerste" zijn. */
async function handlePickup(actor: AppUser, qrToken: string) {
  const verified = verifyPickupToken(qrToken);
  if (!verified) return NextResponse.json({ status: "invalid" });

  const preview = await prisma.order.findUnique({ where: { id: verified.orderId }, select: { eventId: true } });
  if (!preview) return NextResponse.json({ status: "invalid" });
  if (actor.role === "DOOR_STAFF" && !(await hasEventAccess(actor, preview.eventId))) {
    return NextResponse.json({ status: "no_access" });
  }

  const result = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string; status: string; pickedUpAt: Date | null }[]>`
      SELECT id, status, "pickedUpAt" FROM "orders" WHERE id = ${verified.orderId} FOR UPDATE`;
    const order = locked[0];
    if (!order) return { status: "invalid" as const };
    if (order.status !== "PAID") return { status: "not_paid" as const };
    if (order.pickedUpAt) return { status: "already_picked_up" as const, pickedUpAt: order.pickedUpAt };
    await tx.order.update({ where: { id: order.id }, data: { pickedUpAt: new Date(), pickedUpBy: actor.email } });
    return { status: "picked_up" as const };
  });

  const order = await prisma.order.findUnique({
    where: { id: verified.orderId },
    include: { items: { include: { product: true } } },
  });
  const items = new Map<string, number>();
  for (const item of order?.items ?? []) {
    if (item.product.kind === "DONATION") continue;
    items.set(item.product.name, (items.get(item.product.name) ?? 0) + item.quantity);
  }
  return NextResponse.json({
    status: result.status,
    pickup: order
      ? {
          buyerName: order.buyerName,
          orderNumber: order.id.slice(-8).toUpperCase(),
          items: [...items].map(([productName, quantity]) => ({ productName, quantity })),
          pickedUpAt: "pickedUpAt" in result && result.pickedUpAt ? result.pickedUpAt.toISOString() : null,
        }
      : null,
  });
}
