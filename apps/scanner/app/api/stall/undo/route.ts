import { NextResponse } from "next/server";
import { prisma } from "@lions/core";
import { getScannerActor } from "@/lib/actor";

export const dynamic = "force-dynamic";

const UNDO_WINDOW_MS = 15 * 60 * 1000;

/** Laatste verkoop ongedaan maken (vergissing): alleen door dezelfde verkoper en binnen 15 minuten.
 * De verkoop blijft bewaard maar telt niet meer mee (voidedAt). */
export async function POST(request: Request) {
  const actor = await getScannerActor();
  if (!actor || actor.kind !== "staff") return NextResponse.json({ ok: false }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { clientId?: unknown } | null;
  const clientId = typeof body?.clientId === "string" ? body.clientId : "";

  const sale = await prisma.stallSale.findUnique({ where: { clientId } });
  if (!sale || sale.staffId !== actor.staff.id)
    return NextResponse.json({ ok: false, error: "Niet gevonden." }, { status: 404 });
  if (sale.voidedAt) return NextResponse.json({ ok: true });
  if (Date.now() - sale.createdAt.getTime() > UNDO_WINDOW_MS) {
    return NextResponse.json(
      { ok: false, error: "Te laat om ongedaan te maken; vraag de beheerder." },
      { status: 409 },
    );
  }
  await prisma.stallSale.update({ where: { id: sale.id }, data: { voidedAt: new Date() } });
  return NextResponse.json({ ok: true });
}
