import { describe, expect, it } from "vitest";
import {
  cleanDenominationCounts,
  denominationLabel,
  denominationTotalCents,
  describeDenominations,
  parseCashAmount,
  summarizeCashDay,
  type CashEntryLike,
} from "./cash-summary";

const e = (
  id: string,
  kind: CashEntryLike["kind"],
  amountCents: number,
  min: number,
  voided = false,
): CashEntryLike => ({
  id,
  kind,
  amountCents,
  createdAt: new Date(Date.UTC(2026, 11, 30, 9, min)),
  voidedAt: voided ? new Date() : null,
});

describe("summarizeCashDay", () => {
  it("rekent verwacht = wisselgeld + contant − afgeroomd, en het verschil met de eindtelling", () => {
    const s = summarizeCashDay(
      [
        e("o", "OPENING", 15000, 0),
        e("s1", "SKIM", 40000, 10),
        e("s2", "SKIM", 20000, 20),
        e("c", "CLOSING", 36000, 30),
      ],
      81250,
    );
    expect(s.expectedCents).toBe(15000 + 81250 - 60000);
    expect(s.differenceCents).toBe(36000 - 36250);
    expect(s.skimCount).toBe(2);
  });
  it("telt bij wisselgeld en eindtelling alleen de laatste geldige regel", () => {
    const s = summarizeCashDay(
      [e("o1", "OPENING", 10000, 0), e("o2", "OPENING", 15000, 5), e("o3", "OPENING", 99900, 6, true)],
      0,
    );
    expect(s.openingCents).toBe(15000);
    expect(s.countedIds).toEqual(["o2"]);
    expect(s.closingCents).toBeNull();
    expect(s.differenceCents).toBeNull();
  });
  it("negeert ongedane afroomregels", () => {
    const s = summarizeCashDay([e("s1", "SKIM", 5000, 1, true), e("s2", "SKIM", 2500, 2)], 10000);
    expect(s.skimCents).toBe(2500);
    expect(s.expectedCents).toBe(7500);
  });
});

describe("parseCashAmount", () => {
  it.each([
    ["150", 15000],
    ["12,50", 1250],
    ["12.5", 1250],
    ["€ 1.250,00", 125000],
    ["1,250.00", 125000],
    ["0", 0],
  ])("%s → %i", (input, cents) => expect(parseCashAmount(input)).toBe(cents));
  it.each(["", "abc", "-5", "1,234", "12,345", "99999999"])("%s is ongeldig", (input) =>
    expect(parseCashAmount(input)).toBeNull(),
  );
});

describe("coupures", () => {
  it("telt aantallen per soort op tot een bedrag", () => {
    const counts = cleanDenominationCounts({ "5": 3, "50": 4, "200": 2, "1000": 5, "10000": 1 });
    expect(counts).not.toBeNull();
    expect(denominationTotalCents(counts!)).toBe(15 + 200 + 400 + 5000 + 10000);
  });
  it("laat lege en nul-aantallen weg en weigert onbekende soorten of halve aantallen", () => {
    expect(cleanDenominationCounts({ "5": 0, "100": 2 })).toEqual({ "100": 2 });
    expect(cleanDenominationCounts({ "25": 1 })).toBeNull();
    expect(cleanDenominationCounts({ "100": 1.5 })).toBeNull();
    expect(cleanDenominationCounts({ "100": -1 })).toBeNull();
    expect(cleanDenominationCounts([1, 2])).toBeNull();
  });
  it("labels en opsomming", () => {
    expect(denominationLabel(5)).toBe("0,05");
    expect(denominationLabel(50)).toBe("0,50");
    expect(denominationLabel(200)).toBe("2");
    expect(describeDenominations({ "50": 4, "5000": 2 })).toBe("2× 50 · 4× 0,50");
  });
});
