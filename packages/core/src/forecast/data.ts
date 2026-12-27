/* Tellen van webbestellingen en kraamverkopen voor de voorspelling (puur, getest). Alleen geldige, betaalde
 * en zichtbare bestellingen tellen: geen geannuleerde, verlopen, mislukte, terugbetaalde of onbetaalde, en
 * geen testbestellingen (op inactief gezet). Pakketten zijn bij het bestellen al in losse producten
 * opgesplitst (OrderItem per product), dus het aantal stuks per product komt rechtstreeks uit de regels. */
import { toAmsterdamDatetimeLocalValue } from "../utils/datetime";
import type { ProductActuals } from "./model";
import type { ForecastSettings } from "./settings";

export interface OrderLike {
  status: string;
  isVisible: boolean;
  createdAt: Date;
  items: { productId: string; quantity: number }[];
}

export interface StallSaleLike {
  soldAt: Date;
  voidedAt: Date | null;
  isVisible: boolean;
  items: { productId: string; quantity: number }[];
}

export function isCountedOrder(order: OrderLike, asOf?: Date): boolean {
  return order.status === "PAID" && order.isVisible && (!asOf || order.createdAt <= asOf);
}

export function isCountedStallSale(sale: StallSaleLike, asOf?: Date): boolean {
  if (!sale.isVisible) return false;
  if (asOf && sale.soldAt > asOf) return false;
  // Ongedaan gemaakt: telt niet, tenzij dat pas na het peilmoment gebeurde.
  if (sale.voidedAt && (!asOf || sale.voidedAt <= asOf)) return false;
  return true;
}

/** Stuks per product in geldige webbestellingen (optioneel tot en met `asOf`). */
export function countWebUnits(orders: OrderLike[], asOf?: Date): Record<string, number> {
  const out: Record<string, number> = {};
  for (const order of orders) {
    if (!isCountedOrder(order, asOf)) continue;
    for (const item of order.items) out[item.productId] = (out[item.productId] ?? 0) + item.quantity;
  }
  return out;
}

const localParts = (date: Date) => {
  const value = toAmsterdamDatetimeLocalValue(date); // "2026-12-30T09:15"
  return { date: value.slice(0, 10), hour: Number(value.slice(11, 13)) };
};

/** Werkelijke aantallen per product: web, kraam dag 1 en kraam dag 2 (kraamdag = Amsterdamse datum). */
export function collectActuals(
  settings: ForecastSettings,
  orders: OrderLike[],
  sales: StallSaleLike[],
  asOf?: Date,
): Record<string, ProductActuals> {
  const out: Record<string, ProductActuals> = {};
  const get = (id: string) => (out[id] ??= { web: 0, stall1: 0, stall2: 0 });
  for (const [id, qty] of Object.entries(countWebUnits(orders, asOf))) get(id).web = qty;
  const [day1, day2] = settings.stallDays.map((d) => d.date);
  for (const sale of sales) {
    if (!isCountedStallSale(sale, asOf)) continue;
    const { date } = localParts(sale.soldAt);
    const key = date === day1 ? "stall1" : date === day2 ? "stall2" : null;
    if (!key) continue;
    for (const item of sale.items) get(item.productId)[key] += item.quantity;
  }
  return out;
}

export interface HourBucket {
  /** Amsterdamse datum en uur (0–23). */
  date: string;
  hour: number;
  web: Record<string, number>;
  stall: Record<string, number>;
}

/** Verkoop per uur (web en kraam apart), gesorteerd op tijd. */
export function hourlySales(orders: OrderLike[], sales: StallSaleLike[]): HourBucket[] {
  const buckets = new Map<string, HourBucket>();
  const bucket = (d: Date) => {
    const { date, hour } = localParts(d);
    const key = `${date}T${String(hour).padStart(2, "0")}`;
    let b = buckets.get(key);
    if (!b) buckets.set(key, (b = { date, hour, web: {}, stall: {} }));
    return b;
  };
  for (const order of orders) {
    if (!isCountedOrder(order)) continue;
    const b = bucket(order.createdAt);
    for (const item of order.items) b.web[item.productId] = (b.web[item.productId] ?? 0) + item.quantity;
  }
  for (const sale of sales) {
    if (!isCountedStallSale(sale)) continue;
    const b = bucket(sale.soldAt);
    for (const item of sale.items) b.stall[item.productId] = (b.stall[item.productId] ?? 0) + item.quantity;
  }
  return [...buckets.values()].sort((a, b) => (a.date === b.date ? a.hour - b.hour : a.date < b.date ? -1 : 1));
}

/** Punten waarop het verloop van de webverkoop wordt vastgelegd (uren voor sluiting). */
export const CURVE_HOURS = [0, 1, 2, 3, 4, 6, 8, 12, 18, 24, 36, 48, 72, 96, 120, 168, 240, 336, 504, 720];

/** Aandeel van de uiteindelijke webverkoop (de gekozen producten samen) dat op x uur voor sluiting binnen
 * was — de basis voor de voorspelling van volgend jaar. Aandelen als decimale tekst (4 decimalen). */
export function webCurveFromOrders(
  orders: OrderLike[],
  closeAt: Date,
  productIds: string[],
): { hoursBeforeClose: number; share: string }[] {
  const ids = new Set(productIds);
  const units = orders
    .filter((o) => isCountedOrder(o))
    .map((o) => ({
      at: o.createdAt.getTime(),
      qty: o.items.filter((i) => ids.has(i.productId)).reduce((sum, i) => sum + i.quantity, 0),
    }))
    .filter((u) => u.qty > 0);
  const total = units.reduce((sum, u) => sum + u.qty, 0);
  if (total === 0) return [];
  return CURVE_HOURS.map((h) => {
    const cutoff = closeAt.getTime() - h * 3_600_000;
    const inBefore = units.filter((u) => u.at <= cutoff).reduce((sum, u) => sum + u.qty, 0);
    return { hoursBeforeClose: h, share: (Math.round((inBefore / total) * 10_000) / 10_000).toFixed(4) };
  });
}
