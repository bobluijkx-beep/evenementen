// Bewust zonder "server-only" en zonder imports: pure rekenregels van het kasboek (ook in de browser).

export type CashKind = "OPENING" | "SKIM" | "CLOSING";

export interface CashEntryLike {
  id: string;
  kind: CashKind;
  amountCents: number;
  createdAt: Date | string;
  voidedAt: Date | string | null;
}

export interface CashSummary {
  /** Wisselgeld bij de start (laatste geldige regel), null = nog niet ingevuld. */
  openingCents: number | null;
  skimCents: number;
  skimCount: number;
  cashSalesCents: number;
  /** Wisselgeld + contante verkopen − afgeroomd. */
  expectedCents: number;
  /** Eindtelling (laatste geldige regel), null = nog niet geteld. */
  closingCents: number | null;
  /** Eindtelling − verwacht (positief = meer in de kas dan verwacht). */
  differenceCents: number | null;
  /** Regels die meetellen (voor wisselgeld/eindtelling alleen de laatste). */
  countedIds: string[];
}

const time = (d: Date | string) => new Date(d).getTime();

/** Kas van één dag: wisselgeld en eindtelling = laatste niet-ongedane regel; afromen = alle samen. */
export function summarizeCashDay(entries: CashEntryLike[], cashSalesCents: number): CashSummary {
  const valid = entries.filter((e) => !e.voidedAt).sort((a, b) => time(a.createdAt) - time(b.createdAt));
  const last = (kind: CashKind) => valid.filter((e) => e.kind === kind).at(-1) ?? null;
  const opening = last("OPENING");
  const closing = last("CLOSING");
  const skims = valid.filter((e) => e.kind === "SKIM");
  const skimCents = skims.reduce((s, e) => s + e.amountCents, 0);
  const expectedCents = (opening?.amountCents ?? 0) + cashSalesCents - skimCents;
  return {
    openingCents: opening?.amountCents ?? null,
    skimCents,
    skimCount: skims.length,
    cashSalesCents,
    expectedCents,
    closingCents: closing?.amountCents ?? null,
    differenceCents: closing ? closing.amountCents - expectedCents : null,
    countedIds: [opening?.id, closing?.id, ...skims.map((e) => e.id)].filter((x): x is string => Boolean(x)),
  };
}

/** "12,50" / "12.50" / "€ 1.250,00" / "150" → centen; null bij ongeldig, negatief of te groot. */
export function parseCashAmount(input: string): number | null {
  let s = input.replace(/[€\s]/g, "");
  if (!s) return null;
  // "1.250,00" → "1250.00"; "1,250.00" → "1250.00"; "12,5" → "12.5"
  if (s.includes(",") && s.includes(".")) {
    s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (s.includes(",")) {
    s = s.replace(",", ".");
  }
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return Number.isFinite(cents) && cents <= 10_000_000 ? cents : null;
}

/** Munten en biljetten (in centen) waarmee de kas geteld wordt, van klein naar groot. */
export const CASH_DENOMINATIONS_CENTS = [5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000, 10000] as const;

/** Aantallen per munt-/biljetsoort, sleutel = waarde in centen ("5", "10", … "10000"). */
export type DenominationCounts = Record<string, number>;

const MAX_COUNT = 100_000;

/** "0,05" / "1" / "20": label van een munt- of biljetsoort. */
export function denominationLabel(cents: number): string {
  return cents < 100 ? `0,${String(cents).padStart(2, "0")}` : String(cents / 100);
}

/** Alleen bekende soorten met een geheel aantal 1..MAX; null bij een ongeldig aantal. */
export function cleanDenominationCounts(input: unknown): DenominationCounts | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const out: DenominationCounts = {};
  for (const [key, value] of Object.entries(input as Record<string, unknown>)) {
    if (!CASH_DENOMINATIONS_CENTS.some((d) => String(d) === key)) return null;
    if (value === 0 || value === null || value === undefined || value === "") continue;
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > MAX_COUNT) return null;
    out[key] = value;
  }
  return out;
}

export function denominationTotalCents(counts: DenominationCounts): number {
  return Object.entries(counts).reduce((sum, [cents, n]) => sum + Number(cents) * n, 0);
}

/** Korte opsomming voor lijsten, groot naar klein: "2× 50 · 3× 10 · 4× 0,50". */
export function describeDenominations(counts: DenominationCounts | null | undefined): string {
  if (!counts) return "";
  return [...CASH_DENOMINATIONS_CENTS]
    .reverse()
    .filter((d) => (counts[String(d)] ?? 0) > 0)
    .map((d) => `${counts[String(d)]}× ${denominationLabel(d)}`)
    .join(" · ");
}
