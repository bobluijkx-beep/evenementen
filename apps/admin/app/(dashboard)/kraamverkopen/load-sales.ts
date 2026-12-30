import "server-only";
import { prisma } from "@lions/core";
import type { StallSaleRow } from "./stall-sales-table";

export const STALL_SALES_LIMIT = 500;

/** Kraamverkopen voor de lijst (nieuwste eerst), actief of inactief, eventueel van één evenement. */
export async function loadStallSales(params: {
  organizationId: string;
  isVisible: boolean;
  eventIds: string[];
}): Promise<{ sales: StallSaleRow[]; truncated: boolean }> {
  const rows = await prisma.stallSale.findMany({
    where: {
      isVisible: params.isVisible,
      eventId: { in: params.eventIds },
      event: { organizationId: params.organizationId },
    },
    orderBy: { soldAt: "desc" },
    take: STALL_SALES_LIMIT + 1,
    include: {
      event: { select: { name: true } },
      items: { select: { quantity: true, productId: true, product: { select: { name: true } } } },
    },
  });
  // Via de pinkoppeling betaald (Mollie bevestigde de kaartbetaling): betaalmethode niet wijzigbaar.
  const posPaid = new Set(
    (
      await prisma.stallPosPayment.findMany({
        where: { clientId: { in: rows.map((r) => r.clientId) }, status: "paid" },
        select: { clientId: true },
      })
    ).map((p) => p.clientId),
  );
  // Mogelijk dubbel: zelfde verkoper, zelfde producten en bedrag, binnen 10 minuten, andere betaalmethode
  // (bv. eerst als contant en daarna nog eens als kaart doorgegeven). Twee kaartbetalingen zijn echte losse verkopen.
  const key = (r: (typeof rows)[number]) =>
    `${r.eventId}|${r.staffName}|${r.totalCents}|${r.items
      .map((i) => `${i.productId}:${i.quantity}`)
      .sort()
      .join(",")}`;
  const possibleDuplicate = new Set<string>();
  const live = rows.filter((r) => !r.voidedAt);
  for (const a of live)
    for (const b of live)
      if (
        a.id < b.id &&
        a.paymentMethod !== b.paymentMethod &&
        key(a) === key(b) &&
        Math.abs(a.soldAt.getTime() - b.soldAt.getTime()) <= 10 * 60_000
      ) {
        possibleDuplicate.add(a.id);
        possibleDuplicate.add(b.id);
      }
  const sales = rows.slice(0, STALL_SALES_LIMIT).map((s) => ({
    id: s.id,
    soldAt: s.soldAt,
    staffName: s.staffName,
    paymentMethod: s.paymentMethod,
    totalCents: s.totalCents,
    voidedAt: s.voidedAt,
    posLinked: posPaid.has(s.clientId),
    possibleDuplicate: possibleDuplicate.has(s.id),
    eventName: s.event.name,
    items: s.items.map((i) => ({ quantity: i.quantity, productName: i.product.name })),
  }));
  return { sales, truncated: rows.length > STALL_SALES_LIMIT };
}
