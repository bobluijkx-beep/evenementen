/* Rekenpagina "Wat als?": wat levert extra inkoop voor de kraam op, en wat kost het als het niet verkocht wordt?
 * Puur (getest in simulation.test.ts). Webbestellingen zitten hier niet in: die zijn vooraf betaald en worden
 * precies besteld, dus zonder risico. Bedragen in centen, aantallen in hele stuks, percentages exact (Q). */
import { Q } from "./rational";

export interface SimLineInput {
  /** Inkoop zonder verhoging (stuks), bv. de kraamverkoop van vorig jaar. */
  base: number;
  /** Verhoging van de inkoop in procenten ("40" = 40% meer). */
  upPercent: string;
  /** Welk deel van de (verhoogde) inkoop uiteindelijk verkocht wordt, in procenten (0–100). */
  soldPercent: string;
  /** Gemiddelde verkoopprijs per stuk (centen). */
  priceCents: number;
  /** Inkoopprijs per stuk (centen). */
  costCents: number;
  /** Transactiekosten in procenten van de omzet (bv. pinkosten), optioneel. */
  feePercent?: string;
}

export interface SimLineResult {
  base: number;
  purchase: number;
  extraPurchase: number;
  sold: number;
  /** Wat er zonder verhoging verkocht was: min(basis, verkocht). */
  baselineSold: number;
  unsold: number;
  extraSold: number;
  extraRevenueCents: number;
  extraCostCents: number;
  extraFeeCents: number;
  /** Extra resultaat t.o.v. inkopen zonder verhoging. */
  extraResultCents: number;
  revenueCents: number;
  costCents: number;
  resultCents: number;
  /** Waarde (inkoop) van wat over blijft. */
  unsoldCostCents: number;
  /** Welk deel van de extra stuks verkocht moet worden om quitte te spelen (procent, 1 decimaal). */
  breakEvenPercent: number | null;
}

const pct = (text: string | undefined, fallback: Q) => Q.parse(text ?? "") ?? fallback;
const HUNDRED = Q.int(100);

/** Inkoop na verhoging, naar boven afgerond (je bestelt hele stuks). */
function purchaseOf(base: number, upPercent: string): number {
  return Math.max(
    0,
    Q.int(base)
      .mul(HUNDRED.add(pct(upPercent, Q.ZERO)))
      .div(HUNDRED)
      .ceil(),
  );
}

export function simulateLine(input: SimLineInput): SimLineResult {
  const base = Math.max(0, Math.round(input.base));
  const soldPct = pct(input.soldPercent, HUNDRED).max(Q.ZERO).min(HUNDRED);
  const purchase = purchaseOf(base, input.upPercent);
  // Verkocht afgerond op hele stuks.
  return evaluate(input, base, purchase, Math.min(purchase, Q.int(purchase).mul(soldPct).div(HUNDRED).round()));
}

/** Zelfde berekening, maar uitgaande van de vraag: "vraag" procent meer (of minder) dan de basis.
 * Verkocht = min(inkoop, vraag). Voor de risicotabel. */
export function simulateDemand(input: Omit<SimLineInput, "soldPercent"> & { demandPercent: string }): SimLineResult {
  const base = Math.max(0, Math.round(input.base));
  const purchase = purchaseOf(base, input.upPercent);
  const demand = Math.max(
    0,
    Q.int(base)
      .mul(HUNDRED.add(pct(input.demandPercent, Q.ZERO)))
      .div(HUNDRED)
      .round(),
  );
  return evaluate({ ...input, soldPercent: "100" }, base, purchase, Math.min(purchase, demand));
}

function evaluate(input: SimLineInput, base: number, purchase: number, sold: number): SimLineResult {
  const fee = pct(input.feePercent, Q.ZERO).max(Q.ZERO);
  const baselineSold = Math.min(base, sold);
  const extraPurchase = purchase - base;
  const extraSold = sold - baselineSold;

  const feeOf = (cents: number) => Q.int(cents).mul(fee).div(HUNDRED).round();
  const extraRevenueCents = extraSold * input.priceCents;
  const extraCostCents = extraPurchase * input.costCents;
  const extraFeeCents = feeOf(extraRevenueCents);
  const revenueCents = sold * input.priceCents;
  const costCents = purchase * input.costCents;

  return {
    base,
    purchase,
    extraPurchase,
    sold,
    baselineSold,
    unsold: purchase - sold,
    extraSold,
    extraRevenueCents,
    extraCostCents,
    extraFeeCents,
    extraResultCents: extraRevenueCents - extraFeeCents - extraCostCents,
    revenueCents,
    costCents,
    resultCents: revenueCents - feeOf(revenueCents) - costCents,
    unsoldCostCents: (purchase - sold) * input.costCents,
    breakEvenPercent:
      input.priceCents > 0
        ? Math.round((input.costCents / (input.priceCents * (1 - fee.toNumber() / 100))) * 1000) / 10
        : null,
  };
}

export interface SimTotals {
  extraPurchase: number;
  extraSold: number;
  unsold: number;
  extraRevenueCents: number;
  extraCostCents: number;
  extraFeeCents: number;
  extraResultCents: number;
  unsoldCostCents: number;
  /** Slechtste geval: niets van de extra stuks verkocht. */
  worstCaseCents: number;
  /** Beste geval: alle extra stuks verkocht. */
  bestCaseCents: number;
}

export function sumLines(lines: { input: SimLineInput; result: SimLineResult }[]): SimTotals {
  const t: SimTotals = {
    extraPurchase: 0,
    extraSold: 0,
    unsold: 0,
    extraRevenueCents: 0,
    extraCostCents: 0,
    extraFeeCents: 0,
    extraResultCents: 0,
    unsoldCostCents: 0,
    worstCaseCents: 0,
    bestCaseCents: 0,
  };
  for (const { input, result: r } of lines) {
    t.extraPurchase += r.extraPurchase;
    t.extraSold += r.extraSold;
    t.unsold += r.unsold;
    t.extraRevenueCents += r.extraRevenueCents;
    t.extraCostCents += r.extraCostCents;
    t.extraFeeCents += r.extraFeeCents;
    t.extraResultCents += r.extraResultCents;
    t.unsoldCostCents += r.unsoldCostCents;
    t.worstCaseCents -= r.extraCostCents;
    const best = simulateLine({ ...input, soldPercent: "100" });
    t.bestCaseCents += best.extraResultCents;
  }
  return t;
}
