/* Facturen bij kraamverkopen: de pure rekenregels (zonder database), zodat ze ook te testen zijn.
 * Opslag en pdf: stall-invoice.ts. */

export type InvoiceVatMode = "none" | "included";

/** Gegevens van de club op de factuur (admin → Instellingen → Facturen kraamverkoop). */
export interface InvoiceSettings {
  name: string;
  /** Adres over meerdere regels, bv. "Postbus 12\n2250 AA Voorschoten". */
  address: string;
  email: string;
  kvk: string;
  vatNumber: string;
  iban: string;
  /** Voorvoegsel van het factuurnummer: "F" geeft F-2027-0001. */
  prefix: string;
  /** "none": geen btw op de factuur (met vatNote); "included": prijzen zijn inclusief btw (vatRatePercent). */
  vatMode: InvoiceVatMode;
  vatRatePercent: number;
  vatNote: string;
  /** Optionele regel onderaan, bv. "De opbrengst gaat naar de goede doelen van de club." */
  footer: string;
  /** Aan: eerst naam/bedrijf van de koper invullen. Uit (standaard): na "Factuur" meteen de QR-code en het
   * e-mailveld; naam of bedrijf kan daarna nog optioneel worden toegevoegd. */
  requireCustomerDetails: boolean;
}

export const DEFAULT_INVOICE_SETTINGS: InvoiceSettings = {
  name: "Lionsclub Voorschoten",
  address: "",
  email: "",
  kvk: "",
  vatNumber: "",
  iban: "",
  prefix: "F",
  vatMode: "none",
  vatRatePercent: 9,
  vatNote: "Er is geen btw in rekening gebracht.",
  footer: "",
  requireCustomerDetails: false,
};

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export function readInvoiceSettings(raw: string | null): InvoiceSettings {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }
  const d = DEFAULT_INVOICE_SETTINGS;
  const rate = Number(parsed.vatRatePercent);
  const prefix = str(parsed.prefix, 10).replace(/[^A-Za-z0-9]/g, "");
  return {
    name: str(parsed.name, 100) || d.name,
    address: str(parsed.address, 300),
    email: str(parsed.email, 200),
    kvk: str(parsed.kvk, 20),
    vatNumber: str(parsed.vatNumber, 30),
    iban: str(parsed.iban, 40),
    prefix: prefix || d.prefix,
    vatMode: parsed.vatMode === "included" ? "included" : "none",
    vatRatePercent: [0, 9, 21].includes(rate) ? rate : d.vatRatePercent,
    vatNote: typeof parsed.vatNote === "string" ? str(parsed.vatNote, 200) : d.vatNote,
    footer: str(parsed.footer, 300),
    requireCustomerDetails: parsed.requireCustomerDetails === true,
  };
}

/** Kan er gefactureerd worden? Naam en adres van de club zijn het minimum voor een geldige factuur. */
export function invoiceSettingsComplete(s: InvoiceSettings): boolean {
  return s.name.trim() !== "" && s.address.trim() !== "";
}

export function formatInvoiceNumber(prefix: string, year: number, seq: number): string {
  return `${prefix}-${year}-${String(seq).padStart(4, "0")}`;
}

export interface InvoiceLine {
  label: string;
  quantity: number;
  /** Regelbedrag inclusief eventuele btw. */
  lineCents: number;
  /** Btw-tarief van deze regel (0 = geen btw of buiten de btw, bv. een donatie). */
  vatRatePercent: number;
  /** Donatie: valt altijd buiten de btw. */
  donation?: boolean;
}

/** Verkoopregels (per product, ook gesplitste staffelregels) samengevoegd tot factuurregels. */
export function invoiceLinesFromSale(
  items: { productId: string; name: string; kind: string; quantity: number; lineCents: number }[],
  settings: Pick<InvoiceSettings, "vatMode" | "vatRatePercent">,
): InvoiceLine[] {
  const rate = settings.vatMode === "included" ? settings.vatRatePercent : 0;
  const byProduct = new Map<string, InvoiceLine>();
  for (const item of items) {
    const donation = item.kind === "DONATION";
    const key = donation ? `donatie:${item.productId}` : item.productId;
    const line = byProduct.get(key) ?? {
      label: donation ? "Donatie" : item.name,
      quantity: 0,
      lineCents: 0,
      vatRatePercent: donation ? 0 : rate,
      ...(donation ? { donation: true } : {}),
    };
    line.quantity += donation ? 0 : item.quantity;
    line.lineCents += item.lineCents;
    byProduct.set(key, line);
  }
  return [...byProduct.values()].map((l) => (l.donation ? { ...l, quantity: 1 } : l));
}

export interface InvoiceTotals {
  totalCents: number;
  vatCents: number;
  /** Per tarief: het bedrag inclusief btw en de btw daarin (alleen tarieven > 0). */
  byRate: { ratePercent: number; grossCents: number; vatCents: number }[];
}

/** Btw uit de bedragen inclusief btw: per tarief één keer afronden (zoals op een kassabon). */
export function invoiceTotals(lines: InvoiceLine[]): InvoiceTotals {
  const gross = new Map<number, number>();
  for (const l of lines)
    if (l.vatRatePercent > 0) gross.set(l.vatRatePercent, (gross.get(l.vatRatePercent) ?? 0) + l.lineCents);
  const byRate = [...gross]
    .sort((a, b) => a[0] - b[0])
    .map(([ratePercent, grossCents]) => ({
      ratePercent,
      grossCents,
      vatCents: Math.round((grossCents * ratePercent) / (100 + ratePercent)),
    }));
  return {
    totalCents: lines.reduce((sum, l) => sum + l.lineCents, 0),
    vatCents: byRate.reduce((sum, r) => sum + r.vatCents, 0),
    byRate,
  };
}
