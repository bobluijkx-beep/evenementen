import "server-only";
import { prisma } from "../db";
import { cancelPosPayment, getPosPayment } from "../mollie/pos";
import { posShouldAutoCancel } from "./pos-flow";

export const POS_FINAL_STATUSES = ["paid", "mismatch", "failed", "canceled", "expired", "error"] as const;

/** Status van een kraampinbetaling bij Mollie ophalen (nooit de webhook-inhoud vertrouwen) en bij "paid"
 * de kraamverkoop vastleggen. Veilig om vaak aan te roepen (webhook én kassa): de verkoop ontstaat één keer
 * dankzij de unieke clientId. */
export async function syncPosPayment(posId: string) {
  const pos = await prisma.stallPosPayment.findUnique({
    where: { id: posId },
    include: { event: { select: { organizationId: true } } },
  });
  if (!pos) return null;
  if (!pos.molliePaymentId || pos.saleId || pos.status === "error" || pos.status === "mismatch") return pos;

  let state = await getPosPayment(pos.event.organizationId, pos.molliePaymentId);
  // Staat het bedrag al 90 s klaar zonder dat de klant begonnen is, dan zelf afbreken: anders houdt Mollie hem 2 tot
  // 15 minuten open en blijft de terminal bezet. Afbreken kan alleen zolang de klant niet betaalt (Mollie weigert
  // het anders); daarna opnieuw de echte stand ophalen.
  // updatedAt = het moment van versturen naar Mollie (bij "open" verandert de rij daarna niet meer); createdAt kan
  // eerder liggen als de betaling in de wachtrij van een gedeelde terminal stond.
  if (posShouldAutoCancel(state.status, pos.updatedAt)) {
    await cancelPosPayment(pos.event.organizationId, pos.molliePaymentId);
    state = await getPosPayment(pos.event.organizationId, pos.molliePaymentId);
  }
  let saleId: string | null = pos.saleId;
  if (state.status === "paid" && !saleId) {
    if (state.amountCents !== pos.amountCents) {
      return prisma.stallPosPayment.update({
        where: { id: pos.id },
        data: { status: "mismatch", error: `Bedrag bij Mollie (${state.amountCents} cent) wijkt af van de kassa.` },
      });
    }
    const lines = pos.lines as { productId: string; quantity: number; lineCents: number }[];
    try {
      const sale = await prisma.stallSale.create({
        data: {
          eventId: pos.eventId,
          staffId: pos.staffId,
          staffName: pos.staffName,
          clientId: pos.clientId,
          paymentMethod: "CARD",
          totalCents: pos.amountCents,
          soldAt: pos.createdAt,
          items: { create: lines },
        },
        select: { id: true },
      });
      saleId = sale.id;
    } catch (err) {
      if ((err as { code?: string }).code !== "P2002") throw err;
      saleId =
        (await prisma.stallSale.findUnique({ where: { clientId: pos.clientId }, select: { id: true } }))?.id ?? null;
    }
  }
  if (state.status === pos.status && saleId === pos.saleId) return pos;
  return prisma.stallPosPayment.update({ where: { id: pos.id }, data: { status: state.status, saleId } });
}
