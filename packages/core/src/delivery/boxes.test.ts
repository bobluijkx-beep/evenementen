import { describe, expect, it } from "vitest";
import { defaultPackingRule, packOrder, type PackItem } from "./boxes";

const MET = (q: number): PackItem => ({ productId: "met", name: "Oliebol met krenten", quantity: q });
const ZONDER = (q: number): PackItem => ({ productId: "zonder", name: "Oliebol zonder krenten", quantity: q });
const APPEL = (q: number): PackItem => ({ productId: "appel", name: "Appelbeignet", quantity: q });
const pack = (...items: PackItem[]) =>
  packOrder(items, (i) => defaultPackingRule(i.name)).map((b) =>
    b.items.map((i) => `${i.quantity}${i.productId[0]}`).join("+"),
  );

describe("dozenindeling", () => {
  it("standaard: oliebollen 10 per doos, appelbeignets 15 (3 beignets = 2 oliebollen)", () => {
    expect(defaultPackingRule("Oliebol met krenten")).toEqual({ maxPerBox: 10, group: "oliebollen" });
    expect(defaultPackingRule("Appelbeignet")).toEqual({ maxPerBox: 15, group: "appel" });
  });

  it("één product: zo min mogelijk dozen, gelijk verdeeld", () => {
    expect(pack(MET(9))).toEqual(["9m"]);
    expect(pack(MET(10))).toEqual(["10m"]);
    expect(pack(MET(18))).toEqual(["9m", "9m"]);
    expect(pack(MET(20))).toEqual(["10m", "10m"]);
    expect(pack(MET(21))).toEqual(["7m", "7m", "7m"]);
    expect(pack(APPEL(15))).toEqual(["15a"]);
  });

  it("liefst één product per doos als dat geen extra doos kost", () => {
    expect(pack(MET(10), ZONDER(10), APPEL(8))).toEqual(["10m", "10z", "8a"]);
  });

  it("met en zonder krenten samen als dat een doos scheelt", () => {
    expect(pack(MET(6), ZONDER(4))).toEqual(["6m+4z"]);
    expect(pack(MET(12), ZONDER(6))).toEqual(["10m", "2m+6z"]);
  });

  it("appelbeignets pas bij oliebollen als dat daarna nog een doos scheelt", () => {
    // 6 + 4 oliebollen = 1 volle doos; 3 beignets in een eigen doos (2 dozen, ook gemengd niet minder).
    expect(pack(MET(6), ZONDER(4), APPEL(3))).toEqual(["6m+4z", "3a"]);
    // 4 oliebollen + 3 beignets passen samen in één doos (4/10 + 3/15 = 0,6).
    expect(pack(MET(4), APPEL(3))).toEqual(["4m+3a"]);
    // 22 oliebollen = 3 dozen; de 4 beignets passen in de derde.
    expect(pack(MET(20), ZONDER(2), APPEL(4))).toEqual(["10m", "10m", "2z+4a"]);
  });

  it("nooit voller dan het maximum", () => {
    for (let m = 0; m <= 30; m++)
      for (let a = 0; a <= 20; a += 3) {
        const boxes = packOrder([MET(m), APPEL(a)], (i) => defaultPackingRule(i.name));
        for (const b of boxes) {
          const fill = b.items.reduce((s, i) => s + i.quantity / (i.productId === "appel" ? 15 : 10), 0);
          expect(fill).toBeLessThanOrEqual(1 + 1e-9);
        }
        expect(boxes.reduce((s, b) => s + b.units, 0)).toBe(m + a);
        expect(boxes.length).toBeLessThanOrEqual(Math.ceil((m / 10 + a / 15) * (1 + 1e-9)) + 1);
      }
  });

  it("instelbaar: ander maximum per doos", () => {
    const boxes = packOrder([MET(16)], () => ({ maxPerBox: 8, group: "x" }));
    expect(boxes.map((b) => b.units)).toEqual([8, 8]);
  });
});
