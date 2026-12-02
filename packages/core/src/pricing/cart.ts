// Zonder "server-only": dezelfde berekening in de kassa (browser, voor het bedrag op het scherm) en op
// de server (die het bedrag bij het opslaan opnieuw uitrekent en nooit dat van de browser vertrouwt).
import { priceTierGroup, type TierGroupConfig } from "./tiers";

export interface CartProduct {
  id: string;
  priceCents: number;
  tierGroupId: string | null;
}

export interface CartResult {
  lines: { productId: string; quantity: number; lineCents: number }[];
  totalCents: number;
}

/** Totaal voor een mandje met dezelfde prijzen en staffelkortingen als de webshop: producten in
 * dezelfde staffelgroep tellen samen (bv. 6 met + 6 zonder krenten = 12 stuks). */
export function priceCart(
  products: CartProduct[],
  tierGroups: TierGroupConfig[],
  items: { productId: string; quantity: number }[],
): CartResult {
  const byId = new Map(products.map((p) => [p.id, p]));
  const merged = new Map<string, number>();
  for (const item of items) {
    if (!byId.has(item.productId) || !Number.isInteger(item.quantity) || item.quantity <= 0) continue;
    merged.set(item.productId, (merged.get(item.productId) ?? 0) + item.quantity);
  }

  const lineCents = new Map<string, number>();
  const grouped = new Map<string, { key: string; quantity: number; unitPriceCents: number }[]>();
  for (const [productId, quantity] of merged) {
    const product = byId.get(productId)!;
    const group = product.tierGroupId ? tierGroups.find((g) => g.id === product.tierGroupId) : undefined;
    if (group) {
      const list = grouped.get(group.id) ?? [];
      list.push({ key: productId, quantity, unitPriceCents: product.priceCents });
      grouped.set(group.id, list);
    } else {
      lineCents.set(productId, quantity * product.priceCents);
    }
  }
  for (const [groupId, lines] of grouped) {
    const result = priceTierGroup(
      tierGroups.find((g) => g.id === groupId)!,
      lines,
    );
    for (const line of lines) lineCents.set(line.key, result.perLineCents.get(line.key) ?? 0);
  }

  const lines = [...merged].map(([productId, quantity]) => ({
    productId,
    quantity,
    lineCents: lineCents.get(productId) ?? 0,
  }));
  return { lines, totalCents: lines.reduce((sum, l) => sum + l.lineCents, 0) };
}
