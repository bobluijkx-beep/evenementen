"use server";

import { revalidatePath } from "next/cache";
import { prisma, logAudit } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";

export interface BulkActionResult {
  error?: string;
}

/** Alleen verkopen van evenementen van deze organisatie (id's komen van de client). */
async function ownSaleIds(organizationId: string, saleIds: string[]) {
  return prisma.stallSale.findMany({
    where: { id: { in: saleIds }, event: { organizationId } },
    select: { id: true, isVisible: true, totalCents: true, staffName: true, paymentMethod: true, soldAt: true },
  });
}

function revalidate() {
  revalidatePath("/kraamverkopen");
  revalidatePath("/kraamverkopen/inactief");
  revalidatePath("/");
}

/** Op inactief zetten of weer actief maken. Inactieve verkopen tellen niet mee in het dashboard en de
 * verkoopanalyse, maar blijven bewaard (zoals inactieve bestellingen). */
export async function bulkSetStallSalesVisible(saleIds: string[], isVisible: boolean): Promise<BulkActionResult> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  if (saleIds.length === 0) return {};

  const sales = await ownSaleIds(actor.organizationId, saleIds);
  await prisma.stallSale.updateMany({ where: { id: { in: sales.map((s) => s.id) } }, data: { isVisible } });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: isVisible ? "stall_sales_reactivated" : "stall_sales_deactivated",
    entityType: "stall_sale",
    entityId: sales.length === 1 ? sales[0]!.id : `${sales.length} verkopen`,
    metadata: { count: sales.length, ids: sales.map((s) => s.id) },
  });

  revalidate();
  return sales.length < saleIds.length ? { error: "Een deel van de verkopen is niet gevonden." } : {};
}

/** Definitief verwijderen, alleen ADMIN en alleen inactieve verkopen (serverside gecontroleerd, niet
 * alleen omdat de knop op /kraamverkopen/inactief staat). Kraamverkopen raken de voorraad niet, dus er
 * hoeft niets teruggezet te worden; de regels (StallSaleItem) gaan via onDelete: Cascade mee. */
export async function bulkDeleteStallSales(saleIds: string[]): Promise<BulkActionResult> {
  const actor = await requireStaffRole(["ADMIN"]);
  if (saleIds.length === 0) return {};

  const sales = await ownSaleIds(actor.organizationId, saleIds);
  const deletable = sales.filter((s) => !s.isVisible);
  const skipped = sales.length - deletable.length;

  if (deletable.length > 0) {
    await prisma.stallSale.deleteMany({ where: { id: { in: deletable.map((s) => s.id) }, isVisible: false } });
    await logAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: "stall_sales_deleted",
      entityType: "stall_sale",
      entityId: deletable.length === 1 ? deletable[0]!.id : `${deletable.length} verkopen`,
      metadata: {
        count: deletable.length,
        totalCents: deletable.reduce((sum, s) => sum + s.totalCents, 0),
        sales: deletable.map((s) => ({
          id: s.id,
          staffName: s.staffName,
          paymentMethod: s.paymentMethod,
          totalCents: s.totalCents,
          soldAt: s.soldAt.toISOString(),
        })),
      },
    });
  }

  revalidate();
  return skipped > 0
    ? { error: `${skipped} verkoop/verkopen overgeslagen: alleen inactieve verkopen kunnen verwijderd worden.` }
    : {};
}
