import { NextResponse, type NextRequest } from "next/server";
import {
  CASH_DENOMINATIONS_CENTS,
  denominationLabel,
  fetchPosTotalsByDay,
  loadCashDay,
  prisma,
  scopeEventsForActor,
} from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { eventDays } from "@/lib/event-days";

const KIND_LABEL = { OPENING: "Wisselgeld start", SKIM: "Afgeroomd", CLOSING: "Eindtelling" } as const;
const amount = (c: number | null) => (c === null ? "" : (c / 100).toFixed(2).replace(".", ","));
const cell = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
// Geen formules in Excel uitvoeren vanuit vrije tekst (notitie/reden).
const text = (v: string | null) => cell(v && /^[=+\-@]/.test(v) ? `'${v}` : (v ?? ""));

/** Kasboek van het evenement als CSV (puntkomma's, opent in Nederlandse Excel): per dag een
 * samenvatting en alle regels, ook ongedane. */
export async function GET(request: NextRequest) {
  const actor = await requireStaffRole(["ADMIN"]);
  const eventId = request.nextUrl.searchParams.get("eventId") ?? "";
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) return new NextResponse("Niet gevonden", { status: 404 });

  const rows: string[][] = [
    [
      "Dag",
      "Tijd",
      "Soort",
      "Bedrag",
      "Door",
      "Notitie",
      "Telt mee",
      "Ongedaan door",
      "Reden",
      ...CASH_DENOMINATIONS_CENTS.map((d) => `Aantal € ${denominationLabel(d)}`),
    ],
  ];
  const summary: string[][] = [
    [
      "Dag",
      "Wisselgeld start",
      "Contant verkocht",
      "Afgeroomd",
      "Verwacht in de kas",
      "Eindtelling",
      "Verschil",
      "Pin kassa",
      "Pin Mollie",
      "Verschil pin",
    ],
  ];
  const days = eventDays(event);
  const pos = await fetchPosTotalsByDay(
    event.organizationId,
    days.map((d) => d.value),
  );
  for (const d of days) {
    const c = await loadCashDay(event.id, d.value);
    const s = c.summary;
    summary.push([
      d.value,
      amount(s.openingCents),
      amount(s.cashSalesCents),
      amount(s.skimCents),
      amount(s.expectedCents),
      amount(s.closingCents),
      amount(s.differenceCents),
      amount(c.card.cents),
      pos.ok ? amount(pos.days[d.value].paidCents) : "niet bereikbaar",
      pos.ok ? amount(pos.days[d.value].paidCents - c.card.cents) : "",
    ]);
    for (const e of [...c.entries].reverse()) {
      rows.push([
        d.value,
        e.createdAt.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" }),
        KIND_LABEL[e.kind],
        amount(e.amountCents),
        text(e.staffName),
        text(e.note),
        s.countedIds.includes(e.id) ? "ja" : "nee",
        text(e.voidedByName),
        text(e.voidReason),
        ...CASH_DENOMINATIONS_CENTS.map((d) => String(e.denominations?.[String(d)] ?? "")),
      ]);
    }
  }
  const csv = "\uFEFF" + [...summary, [], ...rows].map((r) => r.join(";")).join("\r\n") + "\r\n";
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="kasboek-${event.slug}.csv"`,
    },
  });
}
