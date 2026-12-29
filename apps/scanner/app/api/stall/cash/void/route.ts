import { NextResponse } from "next/server";
import { logAudit, voidCashEntry } from "@lions/core";
import { getCashActor } from "@/lib/cash-actor";

export const dynamic = "force-dynamic";

/** Kasregel ongedaan maken (met reden); de regel blijft zichtbaar. */
export async function POST(request: Request) {
  const staff = await getCashActor();
  if (!staff) return NextResponse.json({ ok: false, error: "Geen toegang tot de kas." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as { id?: unknown; reason?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  const reason = typeof body?.reason === "string" ? body.reason.trim().slice(0, 200) : "";
  if (!reason) return NextResponse.json({ ok: false, error: "Vul een reden in." }, { status: 400 });
  const entry = await voidCashEntry(staff.eventId, id, reason, staff.name);
  if (!entry) return NextResponse.json({ ok: false, error: "Niet gevonden." }, { status: 404 });
  await logAudit({
    organizationId: staff.event.organizationId,
    actorUserId: null,
    action: "cash_entry_voided",
    entityType: "cash_entry",
    entityId: entry.id,
    metadata: { reason, staffName: staff.name, kind: entry.kind, amountCents: entry.amountCents, day: entry.day },
  });
  return NextResponse.json({ ok: true });
}
