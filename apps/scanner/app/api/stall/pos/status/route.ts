import { NextResponse } from "next/server";
import { claimTerminal, prisma, syncPosPayment, terminalQueueFor } from "@lions/core";
import { sendPosToMollie } from "@/lib/pos-send";
import { getScannerActor } from "@/lib/actor";
import { posView } from "@/lib/pos-actor";

export const dynamic = "force-dynamic";

/** Status van een eigen pinbetaling (?clientId=…); haalt die vers op bij Mollie en legt bij "betaald" de
 * verkoop vast. */
export async function GET(request: Request) {
  const actor = await getScannerActor();
  if (!actor || actor.kind !== "staff")
    return NextResponse.json({ ok: false, error: "Geen verkoper." }, { status: 401 });
  const clientId = new URL(request.url).searchParams.get("clientId") ?? "";
  const pos = await prisma.stallPosPayment.findUnique({ where: { clientId } });
  if (!pos || pos.staffId !== actor.staff.id)
    return NextResponse.json({ ok: false, error: "Niet gevonden." }, { status: 404 });
  // In de wachtrij: is de terminal nu vrij en zijn wij aan de beurt, dan alsnog naar Mollie sturen.
  if (pos.status === "queued") {
    if (await claimTerminal(pos.id)) {
      const sent = await sendPosToMollie(pos.id, {
        organizationId: actor.staff.event.organizationId,
        eventName: actor.staff.event.name,
        staffName: actor.staff.name,
        origin: new URL(request.url).origin,
      });
      return NextResponse.json(posView(sent));
    }
    const queue = await terminalQueueFor(pos.id);
    const now = queue ? pos : ((await prisma.stallPosPayment.findUnique({ where: { id: pos.id } })) ?? pos);
    return NextResponse.json(posView(now, queue));
  }
  try {
    const synced = (await syncPosPayment(pos.id)) ?? pos;
    return NextResponse.json(posView(synced));
  } catch {
    // Mollie even niet bereikbaar: laatst bekende stand teruggeven, de kassa vraagt het zo opnieuw.
    return NextResponse.json({ ...posView(pos), stale: true });
  }
}
