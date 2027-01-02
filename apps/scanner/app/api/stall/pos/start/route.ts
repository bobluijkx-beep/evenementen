import { NextResponse } from "next/server";
import { claimTerminal, prisma, staffYearProblem, terminalQueueFor } from "@lions/core";
import { sendPosToMollie } from "@/lib/pos-send";
import { getPosActor, posView } from "@/lib/pos-actor";
import { priceStallSale } from "@/lib/stall-cart";

export const dynamic = "force-dynamic";

/** Pinbetaling starten: de server rekent het bedrag uit en stuurt het via Mollie naar de Tap to Pay-telefoon
 * van deze verkoper. De verkoop wordt pas vastgelegd als Mollie "betaald" meldt (status/webhook). */
export async function POST(request: Request) {
  const staff = await getPosActor();
  if (!staff) return NextResponse.json({ ok: false, error: "Pinkoppeling staat niet aan voor jou." }, { status: 403 });
  const yearProblem = staffYearProblem(staff);
  if (yearProblem) return NextResponse.json({ ok: false, error: yearProblem }, { status: 409 });
  const priced = await priceStallSale(staff.eventId, await request.json().catch(() => null));
  if (!priced.ok) return NextResponse.json(priced, { status: 400 });

  const existing = await prisma.stallPosPayment.findUnique({ where: { clientId: priced.clientId } });
  if (existing) return NextResponse.json(posView(existing));
  if (await prisma.stallSale.findUnique({ where: { clientId: priced.clientId }, select: { id: true } }))
    return NextResponse.json({ ok: false, error: "Deze verkoop is al vastgelegd." }, { status: 409 });

  // Altijd eerst in de wachtrij van de terminal; is die vrij (meestal), dan gaat hij meteen door naar Mollie.
  // Loopt er nog een betaling van een ander, dan blijft hij wachten en ziet de kassa wie er voor gaat.
  const pos = await prisma.stallPosPayment.create({
    data: {
      clientId: priced.clientId,
      eventId: staff.eventId,
      staffId: staff.id,
      staffName: staff.name,
      terminalId: staff.posTerminalId,
      amountCents: priced.totalCents,
      lines: priced.lines,
      status: "queued",
    },
  });
  if (await claimTerminal(pos.id)) {
    const sent = await sendPosToMollie(pos.id, {
      organizationId: staff.event.organizationId,
      eventName: staff.event.name,
      staffName: staff.name,
      origin: new URL(request.url).origin,
    });
    return NextResponse.json(
      sent.status === "error" ? { ...posView(sent), ok: false } : posView(sent),
      sent.status === "error" ? { status: 502 } : undefined,
    );
  }
  return NextResponse.json(posView(pos, await terminalQueueFor(pos.id)));
}
