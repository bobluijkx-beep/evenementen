// Pure rekenregels voor de pincontrole (zonder imports): Mollie-pinbetalingen per dag optellen.

export interface PosPaymentLike {
  createdAt: string;
  status: string;
  method: string | null;
  amountCents: number;
  refundedCents: number;
}

export interface PosDayTotals {
  /** Geslaagde pinbetalingen min wat ervan is terugbetaald. */
  paidCents: number;
  paidCount: number;
  refundedCents: number;
  /** Mislukt, geannuleerd of verlopen (geen geld binnen). */
  failedCount: number;
  /** Nog bezig (open/pending). */
  openCount: number;
}

const emptyTotals = (): PosDayTotals => ({
  paidCents: 0,
  paidCount: 0,
  refundedCents: 0,
  failedCount: 0,
  openCount: 0,
});

export const amsterdamDay = (iso: string) =>
  new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });

/** Alleen kraambetalingen (method "pointofsale", zoals Tap to Pay), per dag (Nederlandse tijd). */
export function bucketPosPayments(payments: PosPaymentLike[], days: string[]): Record<string, PosDayTotals> {
  const out: Record<string, PosDayTotals> = Object.fromEntries(days.map((d) => [d, emptyTotals()]));
  for (const p of payments) {
    if (p.method !== "pointofsale") continue;
    const t = out[amsterdamDay(p.createdAt)];
    if (!t) continue;
    if (p.status === "paid") {
      t.paidCount++;
      t.paidCents += p.amountCents - p.refundedCents;
      t.refundedCents += p.refundedCents;
    } else if (p.status === "open" || p.status === "pending" || p.status === "authorized") {
      t.openCount++;
    } else {
      t.failedCount++;
    }
  }
  return out;
}

export const euroToCents = (value: string | undefined | null) => (value ? Math.round(Number(value) * 100) : 0);
