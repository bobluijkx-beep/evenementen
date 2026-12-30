import { describe, expect, it } from "vitest";
import { summarizeOrderLines } from "./line-summary";

const bol = (name: string, id: string) => ({
  name,
  kind: "MERCHANDISE",
  priceCents: 165,
  priceTierGroupId: "g1",
  priceTierGroup: { name: "Oliebollen" },
});

describe("summarizeOrderLines", () => {
  it("rekent een verdeelde staffelkorting terug naar normale prijs + kortingsregel", () => {
    const s = summarizeOrderLines([
      { productId: "z", quantity: 8, unitPriceCents: 151, product: bol("Oliebol zonder krenten", "z") },
      { productId: "m", quantity: 7, unitPriceCents: 151, product: bol("Oliebol met krenten", "m") },
      { productId: "m", quantity: 1, unitPriceCents: 150, product: bol("Oliebol met krenten", "m") },
      {
        productId: "a",
        quantity: 8,
        unitPriceCents: 250,
        product: {
          name: "Appelbeignet",
          kind: "MERCHANDISE",
          priceCents: 275,
          priceTierGroupId: "g2",
          priceTierGroup: { name: "Appelbeignets" },
        },
      },
    ]);
    expect(s.rows.map((r) => [r.name, r.quantity, r.displayCents])).toEqual([
      ["Oliebol zonder krenten", 8, 1320],
      ["Oliebol met krenten", 8, 1320],
      ["Appelbeignet", 8, 2200],
    ]);
    expect(s.discounts).toEqual([
      { label: "Korting oliebollen", cents: 225 },
      { label: "Korting appelbeignets", cents: 200 },
    ]);
    const shown = s.rows.reduce((t, r) => t + r.displayCents, 0) - s.discounts.reduce((t, d) => t + d.cents, 0);
    expect(shown).toBe(4415);
  });

  it("laat producten zonder staffel, donaties en combi-regels ongemoeid", () => {
    const s = summarizeOrderLines([
      {
        productId: "d",
        quantity: 1,
        unitPriceCents: 500,
        product: { name: "Donatie", kind: "DONATION", priceCents: 500 },
      },
      {
        productId: "z",
        quantity: 2,
        unitPriceCents: 100,
        bundleId: "b1",
        product: bol("Oliebol zonder krenten", "z"),
      },
    ]);
    expect(s.discounts).toEqual([]);
    expect(s.rows.map((r) => r.displayCents)).toEqual([500, 200]);
  });

  it("splitst niet als de normale prijs inmiddels lager is dan wat betaald is", () => {
    const s = summarizeOrderLines([
      { productId: "z", quantity: 5, unitPriceCents: 180, product: bol("Oliebol zonder krenten", "z") },
    ]);
    expect(s.discounts).toEqual([]);
    expect(s.rows[0].displayCents).toBe(900);
  });
});
