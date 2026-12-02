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
      items: { select: { quantity: true, product: { select: { name: true } } } },
    },
  });
  const sales = rows.slice(0, STALL_SALES_LIMIT).map((s) => ({
    id: s.id,
    soldAt: s.soldAt,
    staffName: s.staffName,
    paymentMethod: s.paymentMethod,
    totalCents: s.totalCents,
    voidedAt: s.voidedAt,
    eventName: s.event.name,
    items: s.items.map((i) => ({ quantity: i.quantity, productName: i.product.name })),
  }));
  return { sales, truncated: rows.length > STALL_SALES_LIMIT };
}
