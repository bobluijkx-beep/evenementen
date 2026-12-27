import { describe, expect, it } from "vitest";
import { simulateDemand, simulateLine, sumLines } from "./simulation";

const met = { base: 546, priceCents: 150, costCents: 84 };

describe("rekenpagina: extra inkoop kraam", () => {
  it("40% meer inkopen en alles verkocht", () => {
    const r = simulateLine({ ...met, upPercent: "40", soldPercent: "100" });
    expect(r.purchase).toBe(765); // 546 × 1,40 = 764,4 → 765
    expect(r.extraPurchase).toBe(219);
    expect(r.sold).toBe(765);
    expect(r.extraSold).toBe(219);
    expect(r.extraRevenueCents).toBe(219 * 150);
    expect(r.extraCostCents).toBe(219 * 84);
    expect(r.extraResultCents).toBe(219 * 66);
  });

  it("40% meer inkopen, 90% verkocht: extra = verkocht boven de basis min de extra inkoop", () => {
    const r = simulateLine({ ...met, upPercent: "40", soldPercent: "90" });
    expect(r.sold).toBe(689); // 765 × 0,9 = 688,5 → 689
    expect(r.extraSold).toBe(689 - 546);
    expect(r.unsold).toBe(76);
    expect(r.extraResultCents).toBe(143 * 150 - 219 * 84);
  });

  it("verkoop onder de basis: alle extra inkoop is verlies", () => {
    const r = simulateLine({ ...met, upPercent: "40", soldPercent: "70" });
    expect(r.sold).toBe(536); // 765 × 0,7 = 535,5 → 536 < 546
    expect(r.extraSold).toBe(0);
    expect(r.extraResultCents).toBe(-219 * 84);
  });

  it("geen verhoging: geen extra", () => {
    const r = simulateLine({ ...met, upPercent: "0", soldPercent: "100" });
    expect(r.extraPurchase).toBe(0);
    expect(r.extraResultCents).toBe(0);
  });

  it("quitte: het deel van de extra stuks dat verkocht moet worden = kostprijs / verkoopprijs", () => {
    expect(simulateLine({ ...met, upPercent: "40", soldPercent: "100" }).breakEvenPercent).toBe(56);
  });

  it("transactiekosten gaan van de extra opbrengst af", () => {
    const r = simulateLine({ ...met, upPercent: "40", soldPercent: "100", feePercent: "2" });
    expect(r.extraFeeCents).toBe(Math.round(219 * 150 * 0.02));
    expect(r.extraResultCents).toBe(219 * 150 - Math.round(219 * 150 * 0.02) - 219 * 84);
  });

  it("totalen met slechtste en beste geval", () => {
    const a = { ...met, upPercent: "40", soldPercent: "90" };
    const b = { base: 311, priceCents: 250, costCents: 178, upPercent: "20", soldPercent: "100" };
    const t = sumLines([a, b].map((input) => ({ input, result: simulateLine(input) })));
    const rb = simulateLine(b);
    expect(t.extraCostCents).toBe(219 * 84 + rb.extraPurchase * 178);
    expect(t.worstCaseCents).toBe(-t.extraCostCents);
    expect(t.bestCaseCents).toBe(219 * 66 + rb.extraPurchase * 72);
  });
});

describe("risicotabel: uitgaan van de vraag", () => {
  it("vraag 20% boven vorig jaar, 40% meer ingekocht: 109 extra verkocht, 110 over", () => {
    const r = simulateDemand({ ...met, upPercent: "40", demandPercent: "20" });
    expect(r.purchase).toBe(765);
    expect(r.sold).toBe(655); // 546 × 1,2 = 655,2 → 655
    expect(r.extraSold).toBe(109);
    expect(r.unsold).toBe(110);
    expect(r.extraResultCents).toBe(109 * 150 - 219 * 84);
  });

  it("vraag hoger dan de inkoop: alles verkocht", () => {
    const r = simulateDemand({ ...met, upPercent: "20", demandPercent: "50" });
    expect(r.sold).toBe(r.purchase);
    expect(r.unsold).toBe(0);
  });
});
