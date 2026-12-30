// Bewust zonder "server-only" en zonder imports: pure weergavelogica voor mail, afhaalbewijs en admin.

/* Staffelkorting (pricing/tiers.ts) wordt bij het bestellen over de stuks verdeeld (OrderItem.unitPriceCents
 * is dan bv. €1,52 i.p.v. €1,65). Voor de klant is dat onduidelijk; hier rekenen we het terug naar
 * "aantal × normale prijs" per product plus een aparte kortingsregel per staffelgroep. Het totaal blijft
 * exact gelijk aan wat er betaald is (som van de regels − korting = som van quantity × unitPriceCents). */

export interface LineSummaryItem {
  productId: string;
  quantity: number;
  unitPriceCents: number;
  bundleId?: string | null;
  product: {
    name: string;
    kind: string;
    imageUrl?: string | null;
    priceCents?: number;
    priceTierGroupId?: string | null;
    priceTierGroup?: { name: string } | null;
  };
}

export interface LineSummaryRow {
  productId: string;
  bundleId: string | null;
  name: string;
  kind: string;
  imageUrl: string | null;
  quantity: number;
  /** Wat er voor deze regel werkelijk betaald is (na verdeling van de korting). */
  chargedCents: number;
  /** Te tonen regelbedrag: aantal × normale prijs bij staffelkorting, anders gelijk aan chargedCents. */
  displayCents: number;
}

export interface LineSummaryDiscount {
  label: string;
  /** Positief bedrag; tonen als −€… */
  cents: number;
}

export interface LineSummary {
  rows: LineSummaryRow[];
  discounts: LineSummaryDiscount[];
}

function discountLabel(groupName: string | undefined): string {
  if (!groupName?.trim()) return "Korting";
  const name = groupName.trim();
  return `Korting ${name.charAt(0).toLowerCase()}${name.slice(1)}`;
}

export function summarizeOrderLines(items: LineSummaryItem[]): LineSummary {
  const rows = new Map<string, LineSummaryRow & { tierGroupId: string | null; groupName?: string; unit?: number }>();
  for (const item of items) {
    // Combi-regels (bundleId) hebben een eigen prijsverdeling, geen staffel: apart en ongewijzigd laten.
    const key = `${item.productId}|${item.bundleId ?? ""}`;
    const tierGroupId = !item.bundleId && item.product.priceTierGroupId ? item.product.priceTierGroupId : null;
    const row = rows.get(key) ?? {
      productId: item.productId,
      bundleId: item.bundleId ?? null,
      name: item.product.name,
      kind: item.product.kind,
      imageUrl: item.product.imageUrl ?? null,
      quantity: 0,
      chargedCents: 0,
      displayCents: 0,
      tierGroupId,
      groupName: item.product.priceTierGroup?.name,
      unit: item.product.priceCents,
    };
    row.quantity += item.quantity;
    row.chargedCents += item.quantity * item.unitPriceCents;
    rows.set(key, row);
  }

  const discountByGroup = new Map<string, LineSummaryDiscount>();
  const result: LineSummaryRow[] = [];
  for (const row of rows.values()) {
    const full = row.unit !== undefined ? row.quantity * row.unit : row.chargedCents;
    // Alleen terugrekenen als het klopt: staffelproduct en de normale prijs is niet lager dan wat betaald is.
    const split = row.tierGroupId !== null && row.unit !== undefined && full > row.chargedCents;
    if (split) {
      const d = discountByGroup.get(row.tierGroupId!) ?? { label: discountLabel(row.groupName), cents: 0 };
      d.cents += full - row.chargedCents;
      discountByGroup.set(row.tierGroupId!, d);
    }
    result.push({
      productId: row.productId,
      bundleId: row.bundleId,
      name: row.name,
      kind: row.kind,
      imageUrl: row.imageUrl,
      quantity: row.quantity,
      chargedCents: row.chargedCents,
      displayCents: split ? full : row.chargedCents,
    });
  }
  return { rows: result, discounts: [...discountByGroup.values()].filter((d) => d.cents > 0) };
}
