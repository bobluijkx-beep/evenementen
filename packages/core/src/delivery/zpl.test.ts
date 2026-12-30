import { describe, expect, it } from "vitest";
import { zplLabel, zplLabels, type ZplLabel } from "./zpl";

const label: ZplLabel = {
  name: "Jan ^Jansen~",
  kind: "BEZORGEN · stop 3",
  number: "AB12CD34",
  addressLines: ["Dorpsstraat 1", "2251AA Voorschoten"],
  contents: "10× Oliebol met krenten · 4× Appelbeignet",
  eventName: "Oliebollenverkoop",
  qr: "P.abc.def",
};

describe("ZPL-etiketten", () => {
  it("één blok per etiket met het formaat in punten (8 per mm)", () => {
    const zpl = zplLabel(label, { widthMm: 102, heightMm: 76 });
    expect(zpl.startsWith("^XA")).toBe(true);
    expect(zpl.endsWith("^XZ")).toBe(true);
    expect(zpl).toContain("^PW816");
    expect(zpl).toContain("^LL608");
    expect(zpl).toContain("^CI28"); // UTF-8: ·, × en é komen goed
    expect(zpl).toContain("^BQN,2,");
    expect(zpl).toContain("^FDMA,P.abc.def^FS");
  });

  it("stuurtekens ^ en ~ uit de tekst gehaald", () => {
    const zpl = zplLabel(label, { widthMm: 102, heightMm: 76 });
    expect(zpl).toContain("^FDJan Jansen^FS");
    expect(zpl).not.toContain("^Jansen");
  });

  it("breder dan de printer (104 mm) wordt afgekapt", () => {
    expect(zplLabel(label, { widthMm: 150, heightMm: 100 })).toContain("^PW832");
  });

  it("102 × 38 mm zonder QR: volle breedte, adres op twee regels, zonder evenementnaam", () => {
    const zpl = zplLabel({ ...label, qr: null }, { widthMm: 102, heightMm: 38 });
    expect(zpl).toContain("^PW816");
    expect(zpl).toContain("^LL304");
    expect(zpl).not.toContain("^BQN");
    expect(zpl).toContain("^FB784,1,0,L^FDDorpsstraat 1^FS");
    expect(zpl).toContain("^FDBEZORGEN · stop 3 · AB12CD34^FS");
    expect(zpl).not.toContain("Oliebollenverkoop");
  });

  it("heel klein etiket: adres op één regel, zonder evenementnaam", () => {
    const zpl = zplLabel(label, { widthMm: 57, heightMm: 25 });
    // Adres op één regel, ingekort zodat ZPL het niet over zichzelf heen drukt.
    expect(zpl).toMatch(/\^FDDorpsstraat 1, 2251[^\n]*\.\.\^FS/);
    expect(zpl).not.toContain("Oliebollenverkoop");
  });

  it("te lange naam op één regel wordt ingekort", () => {
    const zpl = zplLabel(
      { ...label, name: "Johanna Wilhelmina van der Voorbeeld-Testmans" },
      { widthMm: 57, heightMm: 25 },
    );
    expect(zpl).toMatch(/\^FDJohanna[^\n^]*\.\.\^FS/);
  });

  it("ruime marge bovenaan (4 mm op 102 × 38 mm), alles past nog binnen het etiket", () => {
    const zpl = zplLabel({ ...label, qr: null, box: "1/2" }, { widthMm: 102, heightMm: 38 });
    expect(zpl).toContain("^FO16,32^A0N,58,58");
    const ys = [...zpl.matchAll(/\^FO\d+,(\d+)\^A0N,(\d+)/g)].map((r) => Number(r[1]) + Number(r[2]));
    expect(Math.max(...ys)).toBeLessThanOrEqual(304 - 16);
  });

  it("doosnummer groot rechtsboven, naam ernaast", () => {
    const zpl = zplLabel({ ...label, qr: null, box: "2/3" }, { widthMm: 102, heightMm: 38 });
    expect(zpl).toMatch(/\^FB\d+,1,0,R\^FD2\/3\^FS/);
    expect(zpl).toContain("^FDJan Jansen^FS");
  });

  it("meerdere etiketten achter elkaar", () => {
    const zpl = zplLabels([label, { ...label, qr: null }], { widthMm: 102, heightMm: 76 });
    expect(zpl.match(/\^XA/g)).toHaveLength(2);
    expect(zpl.match(/\^BQN/g)).toHaveLength(1);
  });
});
