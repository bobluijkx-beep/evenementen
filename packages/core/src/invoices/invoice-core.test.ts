import { describe, expect, it } from "vitest";
import {
  formatInvoiceNumber,
  invoiceLinesFromSale,
  invoiceSettingsComplete,
  invoiceTotals,
  readInvoiceSettings,
} from "./invoice-core";

const items = [
  { productId: "a", name: "Oliebol met krenten", kind: "MERCHANDISE", quantity: 7, lineCents: 1155 },
  { productId: "a", name: "Oliebol met krenten", kind: "MERCHANDISE", quantity: 3, lineCents: 495 },
  { productId: "b", name: "Appelbeignet", kind: "MERCHANDISE", quantity: 2, lineCents: 500 },
  { productId: "d", name: "Donatie", kind: "DONATION", quantity: 1, lineCents: 500 },
];

describe("facturen kraamverkoop", () => {
  it("nummert doorlopend per jaar met voorloopnullen", () => {
    expect(formatInvoiceNumber("F", 2027, 1)).toBe("F-2027-0001");
    expect(formatInvoiceNumber("LC", 2027, 123)).toBe("LC-2027-0123");
  });

  it("voegt gesplitste staffelregels per product samen en zet een donatie apart", () => {
    const lines = invoiceLinesFromSale(items, { vatMode: "none", vatRatePercent: 9 });
    expect(lines).toEqual([
      { label: "Oliebol met krenten", quantity: 10, lineCents: 1650, vatRatePercent: 0 },
      { label: "Appelbeignet", quantity: 2, lineCents: 500, vatRatePercent: 0 },
      { label: "Donatie", quantity: 1, lineCents: 500, vatRatePercent: 0, donation: true },
    ]);
    expect(invoiceTotals(lines)).toEqual({ totalCents: 2650, vatCents: 0, byRate: [] });
  });

  it("rekent btw uit prijzen inclusief btw; een donatie valt erbuiten", () => {
    const lines = invoiceLinesFromSale(items, { vatMode: "included", vatRatePercent: 9 });
    const totals = invoiceTotals(lines);
    expect(totals.totalCents).toBe(2650);
    // 21,50 inclusief 9% btw: 21,50 * 9/109 = 1,775... -> 1,78
    expect(totals.byRate).toEqual([{ ratePercent: 9, grossCents: 2150, vatCents: 178 }]);
    expect(totals.vatCents).toBe(178);
  });

  it("leest de instellingen veilig en vraagt minimaal naam en adres", () => {
    const s = readInvoiceSettings(JSON.stringify({ address: "Postbus 1\n2250 AA Voorschoten", vatRatePercent: 12 }));
    expect(s.name).toBe("Lionsclub Voorschoten");
    expect(s.vatRatePercent).toBe(9);
    expect(s.prefix).toBe("F");
    expect(invoiceSettingsComplete(s)).toBe(true);
    expect(invoiceSettingsComplete(readInvoiceSettings(null))).toBe(false);
    expect(readInvoiceSettings("geen json").vatMode).toBe("none");
    // Gegevens van de koper standaard niet verplicht: meteen QR-code en e-mailveld.
    expect(readInvoiceSettings(null).requireCustomerDetails).toBe(false);
    expect(readInvoiceSettings(JSON.stringify({ requireCustomerDetails: true })).requireCustomerDetails).toBe(true);
  });
});
