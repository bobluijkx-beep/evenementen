import { NextResponse } from "next/server";
import { createPosPayment, prisma } from "@lions/core";
import { getPosActor, posView } from "@/lib/pos-actor";
import { priceStallSale } from "@/lib/stall-cart";

export const dynamic = "force-dynamic";

/** Pinbetaling starten: de server rekent het bedrag uit en stuurt het via Mollie naar de Tap to Pay-telefoon
 * van deze verkoper. De verkoop wordt pas vastgelegd als Mollie "betaald" meldt (status/webhook). */
export async function POST(request: Request) {
  const staff = await getPosActor();
  if (!staff) return NextResponse.json({ ok: false, error: "Pinkoppeling staat niet aan voor jou." }, { status: 403 });
  const priced = await priceStallSale(staff.eventId, await request.json().catch(() => null));
  if (!priced.ok) return NextResponse.json(priced, { status: 400 });

  const existing = await prisma.stallPosPayment.findUnique({ where: { clientId: priced.clientId } });
  if (existing) return NextResponse.json(posView(existing));
  if (await prisma.stallSale.findUnique({ where: { clientId: priced.clientId }, select: { id: true } }))
    return NextResponse.json({ ok: false, error: "Deze verkoop is al vastgelegd." }, { status: 409 });

  const pos = await prisma.stallPosPayment.create({
    data: {
      clientId: priced.clientId,
      eventId: staff.eventId,
      staffId: staff.id,
      staffName: staff.name,
      terminalId: staff.posTerminalId,
      amountCents: priced.totalCents,
      lines: priced.lines,
    },
  });
  const origin = new URL(request.url).origin;
  const webhookUrl = /localhost|127\.0\.0\.1/.test(origin) ? null : `${origin}/api/stall/pos/webhook`;
  try {
    const payment = await createPosPayment({
      organizationId: staff.event.organizationId,
      terminalId: staff.posTerminalId,
      amountCents: priced.totalCents,
      description: `Kraam ${staff.event.name}`.slice(0, 255),
      webhookUrl,
      metadata: { stallPosPaymentId: pos.id, clientId: pos.clientId, staff: staff.name },
    });
    const updated = await prisma.stallPosPayment.update({
      where: { id: pos.id },
      data: { molliePaymentId: payment.id, status: payment.status },
    });
    return NextResponse.json(posView(updated));
  } catch (e) {
    const error = e instanceof Error ? e.message.slice(0, 300) : "Onbekende fout bij Mollie.";
    const updated = await prisma.stallPosPayment.update({ where: { id: pos.id }, data: { status: "error", error } });
    return NextResponse.json({ ...posView(updated), ok: false }, { status: 502 });
  }
}
