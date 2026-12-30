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
    select: {
      id: true,
      clientId: true,
      isVisible: true,
      totalCents: true,
      staffName: true,
      paymentMethod: true,
      soldAt: true,
    },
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

/** Betaalmethode corrigeren (bv. als contant doorgegeven maar met de kaart betaald). Verkopen die via de
 * pinkoppeling zijn betaald blijven "kaart": Mollie heeft die betaling bevestigd. */
export async function setStallSalesPaymentMethod(
  saleIds: string[],
  paymentMethod: "CASH" | "CARD",
): Promise<BulkActionResult & { changed?: number }> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  if (paymentMethod !== "CASH" && paymentMethod !== "CARD") return { error: "Onbekende betaalmethode." };
  if (saleIds.length === 0) return {};

  const sales = await ownSaleIds(actor.organizationId, saleIds);
  const posPaid = new Set(
    (
      await prisma.stallPosPayment.findMany({
        where: { clientId: { in: sales.map((s) => s.clientId) }, status: "paid" },
        select: { clientId: true },
      })
    ).map((p) => p.clientId),
  );
  const locked = sales.filter((s) => posPaid.has(s.clientId) && paymentMethod === "CASH");
  const change = sales.filter((s) => s.paymentMethod !== paymentMethod && !locked.includes(s));
  if (change.length > 0) {
    await prisma.stallSale.updateMany({ where: { id: { in: change.map((s) => s.id) } }, data: { paymentMethod } });
    await logAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: "stall_sales_payment_method_changed",
      entityType: "stall_sale",
      entityId: change.length === 1 ? change[0]!.id : `${change.length} verkopen`,
      metadata: {
        to: paymentMethod,
        sales: change.map((s) => ({
          id: s.id,
          from: s.paymentMethod,
          staffName: s.staffName,
          totalCents: s.totalCents,
          soldAt: s.soldAt.toISOString(),
        })),
      },
    });
  }
  revalidate();
  revalidatePath("/kasbeheer");
  if (locked.length > 0)
    return {
      changed: change.length,
      error: `${locked.length} verkoop/verkopen overgeslagen: betaald via de pinkoppeling, dus kaart volgens Mollie.`,
    };
  return { changed: change.length };
}

/** Dubbele registratie: de verkoop telt niet meer mee (inactief, met reden in de audit-log). Definitief
 * verwijderen kan daarna bij Inactieve kraamverkopen. */
export async function markStallSaleDuplicate(saleId: string): Promise<BulkActionResult> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const [sale] = await ownSaleIds(actor.organizationId, [saleId]);
  if (!sale) return { error: "Verkoop niet gevonden." };
  await prisma.stallSale.update({ where: { id: sale.id }, data: { isVisible: false } });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "stall_sale_marked_duplicate",
    entityType: "stall_sale",
    entityId: sale.id,
    metadata: {
      reason: "Dubbele registratie",
      staffName: sale.staffName,
      paymentMethod: sale.paymentMethod,
      totalCents: sale.totalCents,
      soldAt: sale.soldAt.toISOString(),
    },
  });
  revalidate();
  revalidatePath("/kasbeheer");
  return {};
}
