import { NextResponse } from "next/server";
import { cancelPosPayment, prisma, syncPosPayment } from "@lions/core";
import { getScannerActor } from "@/lib/actor";
import { posView } from "@/lib/pos-actor";

export const dynamic = "force-dynamic";

/** Lopende pinbetaling afbreken (verkoper annuleert of wil toch handmatig/contant). Lukt dat niet omdat
 * de klant al betaalt of betaald heeft, dan geeft de actuele status dat aan. */
export async function POST(request: Request) {
  const actor = await getScannerActor();
  if (!actor || actor.kind !== "staff")
    return NextResponse.json({ ok: false, error: "Geen verkoper." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { clientId?: unknown } | null;
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";
  const pos = await prisma.stallPosPayment.findUnique({
    where: { clientId },
    include: { event: { select: { organizationId: true } } },
  });
  if (!pos || pos.staffId !== actor.staff.id)
    return NextResponse.json({ ok: false, error: "Niet gevonden." }, { status: 404 });
  // Nog in de wachtrij (niet bij Mollie): gewoon uit de wachtrij halen.
  if (pos.status === "queued") {
    const left = await prisma.stallPosPayment.updateMany({
      where: { id: pos.id, status: "queued" },
      data: { status: "canceled", error: null },
    });
    if (left.count === 1) return NextResponse.json(posView({ ...pos, status: "canceled", error: null }));
  }
  if (pos.molliePaymentId && !pos.saleId) await cancelPosPayment(pos.event.organizationId, pos.molliePaymentId);
  try {
    return NextResponse.json(posView((await syncPosPayment(pos.id)) ?? pos));
  } catch {
    return NextResponse.json({ ...posView(pos), stale: true });
  }
}
