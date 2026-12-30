import "server-only";
import type { CashEntryKind } from "@lions/db";
import { prisma } from "../db";
import { parseAmsterdamDatetimeLocal } from "../utils/datetime";
import { summarizeCashDay, type CashSummary, type DenominationCounts } from "./cash-summary";

/* Kasboek van de kraam (CashEntry), per dag in Nederlandse tijd. Alleen verkopers met
 * StallStaff.canManageCash (en admins in de admin) mogen erbij; dat controleren de routes. */

const TZ = "Europe/Amsterdam";

export const amsterdamToday = () => new Date().toLocaleDateString("sv-SE", { timeZone: TZ });

function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Kalenderdagen van het evenement (begin t/m eind, Nederlandse tijd), maximaal 31. */
export function eventCashDays(event: { startsAt: Date; endsAt: Date | null }): string[] {
  const first = event.startsAt.toLocaleDateString("sv-SE", { timeZone: TZ });
  const end = event.endsAt && event.endsAt > event.startsAt ? event.endsAt : event.startsAt;
  const last = end.toLocaleDateString("sv-SE", { timeZone: TZ });
  const days: string[] = [];
  for (let d = first; d <= last && days.length < 31; d = addDays(d, 1)) days.push(d);
  return days;
}

export interface CashDay {
  day: string;
  summary: CashSummary;
  /** Pinverkopen in de kassa-app (alle verkopers, niet ongedaan, niet inactief). */
  card: { cents: number; count: number };
  entries: {
    id: string;
    kind: CashEntryKind;
    amountCents: number;
    denominations: DenominationCounts | null;
    note: string | null;
    staffName: string;
    createdAt: Date;
    voidedAt: Date | null;
    voidReason: string | null;
    voidedByName: string | null;
  }[];
}

/** Kas van één dag: alle regels (nieuwste eerst) en de berekening met de contante kraamverkopen. */
export async function loadCashDay(eventId: string, day: string): Promise<CashDay> {
  const from = parseAmsterdamDatetimeLocal(`${day}T00:00`);
  const to = parseAmsterdamDatetimeLocal(`${addDays(day, 1)}T00:00`);
  const [entries, cash, card] = await Promise.all([
    prisma.cashEntry.findMany({
      where: { eventId, day },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        kind: true,
        amountCents: true,
        denominations: true,
        note: true,
        staffName: true,
        createdAt: true,
        voidedAt: true,
        voidReason: true,
        voidedByName: true,
      },
    }),
    prisma.stallSale.aggregate({
      where: { eventId, isVisible: true, voidedAt: null, paymentMethod: "CASH", soldAt: { gte: from, lt: to } },
      _sum: { totalCents: true },
    }),
    prisma.stallSale.aggregate({
      where: { eventId, isVisible: true, voidedAt: null, paymentMethod: "CARD", soldAt: { gte: from, lt: to } },
      _sum: { totalCents: true },
      _count: { _all: true },
    }),
  ]);
  const rows = entries.map((e) => ({ ...e, denominations: (e.denominations as DenominationCounts | null) ?? null }));
  return {
    day,
    entries: rows,
    summary: summarizeCashDay(rows, cash._sum.totalCents ?? 0),
    card: { cents: card._sum.totalCents ?? 0, count: card._count._all },
  };
}

export async function addCashEntry(input: {
  eventId: string;
  day: string;
  kind: CashEntryKind;
  amountCents: number;
  denominations: DenominationCounts;
  note: string | null;
  staffId: string | null;
  staffName: string;
}) {
  return prisma.cashEntry.create({ data: input });
}

/** Ongedaan maken (nooit verwijderen): de regel blijft zichtbaar met reden en naam. */
export async function voidCashEntry(eventId: string, id: string, reason: string, byName: string) {
  const entry = await prisma.cashEntry.findFirst({ where: { id, eventId } });
  if (!entry) return null;
  if (entry.voidedAt) return entry;
  return prisma.cashEntry.update({
    where: { id },
    data: { voidedAt: new Date(), voidReason: reason, voidedByName: byName },
  });
}

/** Testgegevens wissen (admin): alle kasregels van een evenement, of alleen van één dag. Definitief. */
export async function clearCashEntries(eventId: string, day: string | null): Promise<number> {
  const { count } = await prisma.cashEntry.deleteMany({ where: { eventId, ...(day ? { day } : {}) } });
  return count;
}
