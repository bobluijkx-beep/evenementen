import { NextResponse } from "next/server";
import { addCashEntry, amsterdamToday, eventCashDays, loadCashDay, logAudit } from "@lions/core";
import { getCashActor } from "@/lib/cash-actor";

export const dynamic = "force-dynamic";

const KINDS = ["OPENING", "SKIM", "CLOSING"] as const;
type Kind = (typeof KINDS)[number];
const MAX_CENTS = 10_000_000;

function pickDay(days: string[], asked: string | null): string {
  const today = amsterdamToday();
  if (asked && days.includes(asked)) return asked;
  if (days.includes(today)) return today;
  return days.at(-1) ?? today;
}

/** Kas van één dag (?datum=JJJJ-MM-DD, standaard vandaag binnen het evenement). */
export async function GET(request: Request) {
  const staff = await getCashActor();
  if (!staff) return NextResponse.json({ ok: false, error: "Geen toegang tot de kas." }, { status: 403 });
  const days = eventCashDays(staff.event);
  const day = pickDay(days, new URL(request.url).searchParams.get("datum"));
  const cash = await loadCashDay(staff.eventId, day);
  return NextResponse.json({
    ok: true,
    days,
    today: amsterdamToday(),
    day,
    summary: cash.summary,
    entries: cash.entries.map((e) => ({
      ...e,
      createdAt: e.createdAt.toISOString(),
      voidedAt: e.voidedAt?.toISOString() ?? null,
    })),
  });
}

/** Nieuwe kasregel: wisselgeld, afromen of eindtelling. */
export async function POST(request: Request) {
  const staff = await getCashActor();
  if (!staff) return NextResponse.json({ ok: false, error: "Geen toegang tot de kas." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as {
    day?: unknown;
    kind?: unknown;
    amountCents?: unknown;
    note?: unknown;
  } | null;
  const days = eventCashDays(staff.event);
  const day = typeof body?.day === "string" && days.includes(body.day) ? body.day : null;
  const kind = KINDS.includes(body?.kind as Kind) ? (body!.kind as Kind) : null;
  const amountCents = typeof body?.amountCents === "number" ? body.amountCents : NaN;
  const note = typeof body?.note === "string" ? body.note.trim().slice(0, 200) || null : null;
  if (!day) return NextResponse.json({ ok: false, error: "Kies een dag van het evenement." }, { status: 400 });
  if (!kind) return NextResponse.json({ ok: false, error: "Onbekend soort regel." }, { status: 400 });
  if (
    !Number.isInteger(amountCents) ||
    amountCents < 0 ||
    amountCents > MAX_CENTS ||
    (kind === "SKIM" && amountCents === 0)
  )
    return NextResponse.json({ ok: false, error: "Vul een geldig bedrag in." }, { status: 400 });

  const entry = await addCashEntry({
    eventId: staff.eventId,
    day,
    kind,
    amountCents,
    note,
    staffId: staff.id,
    staffName: staff.name,
  });
  await logAudit({
    organizationId: staff.event.organizationId,
    actorUserId: null,
    action: "cash_entry_added",
    entityType: "cash_entry",
    entityId: entry.id,
    metadata: { day, kind, amountCents, note, staffName: staff.name },
  });
  return NextResponse.json({ ok: true, id: entry.id });
}
