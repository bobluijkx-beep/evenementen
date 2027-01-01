import { describe, expect, it } from "vitest";
import {
  clampPowderedSugarBags,
  countsForPowderedSugar,
  powderedSugarBagsFor,
  powderedSugarPriceText,
  readPowderedSugarConfig,
} from "./powdered-sugar";

describe("Poedersuiker", () => {
  it("standaard uit; ongeldige waarden worden de standaard", () => {
    expect(readPowderedSugarConfig(null)).toEqual({ enabled: false, perUnits: 10, priceCents: 0, productIds: [] });
    expect(readPowderedSugarConfig('{"enabled":true,"perUnits":0,"priceCents":-5}')).toMatchObject({
      enabled: true,
      perUnits: 10,
      priceCents: 0,
    });
  });

  it("1 zakje per x oliebollen, naar boven afgerond", () => {
    const c = readPowderedSugarConfig({ enabled: true, perUnits: 10, priceCents: 0 });
    expect(powderedSugarBagsFor(c, 0)).toBe(0);
    expect(powderedSugarBagsFor(c, 1)).toBe(1);
    expect(powderedSugarBagsFor(c, 10)).toBe(1);
    expect(powderedSugarBagsFor(c, 11)).toBe(2);
    expect(powderedSugarBagsFor({ ...c, enabled: false }, 20)).toBe(0);
  });

  it("welke producten meetellen: standaard alles met 'oliebol', anders de gekozen producten", () => {
    const c = readPowderedSugarConfig({ enabled: true });
    expect(countsForPowderedSugar(c, { id: "a", name: "Oliebol met krenten", kind: "MERCHANDISE" })).toBe(true);
    expect(countsForPowderedSugar(c, { id: "b", name: "Appelbeignet", kind: "MERCHANDISE" })).toBe(false);
    expect(countsForPowderedSugar(c, { id: "c", name: "Oliebollen-donatie", kind: "DONATION" })).toBe(false);
    const chosen = { ...c, productIds: ["b"] };
    expect(countsForPowderedSugar(chosen, { id: "a", name: "Oliebol met krenten" })).toBe(false);
    expect(countsForPowderedSugar(chosen, { id: "b", name: "Appelbeignet" })).toBe(true);
  });

  it("de klant kiest nee of een aantal tot het maximum", () => {
    const c = readPowderedSugarConfig({ enabled: true, perUnits: 10 });
    expect(clampPowderedSugarBags(c, 25, 2)).toBe(2);
    expect(clampPowderedSugarBags(c, 25, 9)).toBe(3);
    expect(clampPowderedSugarBags(c, 25, 0)).toBe(0);
    expect(clampPowderedSugarBags(c, 25, "abc")).toBe(0);
    expect(clampPowderedSugarBags(c, 25, -1)).toBe(0);
    expect(clampPowderedSugarBags({ ...c, enabled: false }, 25, 2)).toBe(0);
  });

  it("prijs: 0 = gratis", () => {
    expect(powderedSugarPriceText(readPowderedSugarConfig({ priceCents: 0 }))).toBe("gratis");
    expect(powderedSugarPriceText(readPowderedSugarConfig({ priceCents: 50 }))).toBe("€ 0,50 per zakje");
  });
});
