import "server-only";
import { createPosPayment, prisma } from "@lions/core";

/** Een geclaimde betaling ("creating") naar Mollie sturen, zodat het bedrag op de terminal verschijnt. */
export async function sendPosToMollie(
  posId: string,
  ctx: { organizationId: string; eventName: string; staffName: string; origin: string },
) {
  const pos = await prisma.stallPosPayment.findUniqueOrThrow({ where: { id: posId } });
  if (pos.status !== "creating" || pos.molliePaymentId) return pos;
  const webhookUrl = /localhost|127\.0\.0\.1/.test(ctx.origin) ? null : `${ctx.origin}/api/stall/pos/webhook`;
  try {
    const payment = await createPosPayment({
      organizationId: ctx.organizationId,
      terminalId: pos.terminalId,
      amountCents: pos.amountCents,
      description: `Kraam ${ctx.eventName}`.slice(0, 255),
      webhookUrl,
      metadata: { stallPosPaymentId: pos.id, clientId: pos.clientId, staff: ctx.staffName },
    });
    return prisma.stallPosPayment.update({
      where: { id: pos.id },
      data: { molliePaymentId: payment.id, status: payment.status },
    });
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 300) : "Onbekende fout bij Mollie.";
    return prisma.stallPosPayment.update({ where: { id: pos.id }, data: { status: "error", error } });
  }
}
