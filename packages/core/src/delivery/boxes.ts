/* Dozenindeling per bestelling (pakbonnen en etiketten). Puur, getest in boxes.test.ts.
 *  - Elk product heeft een maximum per doos (bv. 10 oliebollen of 15 appelbeignets: 3 beignets nemen evenveel
 *    ruimte in als 2 oliebollen). Een doos is vol als de som van aantal/maximum 1 is.
 *  - Zo min mogelijk dozen.
 *  - Liefst één product per doos; producten van dezelfde groep (bv. "oliebollen": met en zonder krenten) gaan
 *    samen als dat een doos scheelt, andere groepen (bv. "appel") pas als het daarna nog een doos scheelt.
 *  - Dozen met maar één product worden gelijk verdeeld (18 stuks = 9 + 9).
 *  - Zitten er minder dan `bagBelow` stuks in, dan wordt het een papieren zak in plaats van een doos.
 *  - `mix` bepaalt of verschillende producten bij elkaar mogen. */

/** Mogen verschillende producten in één doos? */
export type MixMode = "prefer-apart" | "group-only" | "never" | "free";
export const MIX_MODES: { key: MixMode; label: string }[] = [
  { key: "prefer-apart", label: "Liefst apart, samen als dat een doos scheelt" },
  { key: "group-only", label: "Alleen binnen dezelfde groep (bv. met en zonder krenten)" },
  { key: "never", label: "Nooit: elk product in eigen dozen" },
  { key: "free", label: "Maakt niet uit: alles bij elkaar" },
];

export interface PackingOptions {
  /** Minder dan dit aantal stuks = papieren zak; 0 = nooit een zak. */
  bagBelow: number;
  mix: MixMode;
}
export const DEFAULT_PACKING_OPTIONS: PackingOptions = { bagBelow: 7, mix: "prefer-apart" };

export interface PackingRule {
  /** Hoeveel stuks van dit product er maximaal in één doos passen (≥ 1). */
  maxPerBox: number;
  /** Producten van dezelfde groep mogen liever samen dan met een andere groep. */
  group: string;
}

export interface PackItem {
  productId: string;
  name: string;
  quantity: number;
}

export interface Box {
  items: PackItem[];
  /** Stuks in deze doos. */
  units: number;
  /** Doos, of papieren zak als er minder dan `bagBelow` stuks in zitten. */
  kind: "box" | "bag";
}

/** Standaard: appelbeignets 15 per doos (groep "appel"), de rest 10 per doos (groep "oliebollen"). */
export function defaultPackingRule(productName: string): PackingRule {
  return /appel/i.test(productName) ? { maxPerBox: 15, group: "appel" } : { maxPerBox: 10, group: "oliebollen" };
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
const lcm = (a: number, b: number) => (a / gcd(a, b)) * b;

interface Sized extends PackItem {
  size: number;
  group: string;
}

function box(items: PackItem[]): Box {
  return { items, units: items.reduce((a, i) => a + i.quantity, 0), kind: "box" };
}

/** Achter elkaar in dozen "gieten" (elke doos zo vol mogelijk), in de gegeven volgorde. */
function pour(items: Sized[], capacity: number): Box[] {
  const boxes: PackItem[][] = [];
  let current: PackItem[] = [];
  let used = 0;
  for (const it of items) {
    let left = it.quantity;
    while (left > 0) {
      const fit = Math.floor((capacity - used) / it.size);
      if (fit === 0) {
        boxes.push(current);
        current = [];
        used = 0;
        continue;
      }
      const take = Math.min(fit, left);
      current.push({ productId: it.productId, name: it.name, quantity: take });
      used += take * it.size;
      left -= take;
    }
  }
  if (current.length > 0) boxes.push(current);
  return evenOut(boxes.map(box));
}

/** Opeenvolgende dozen met alleen hetzelfde product gelijk verdelen (10 + 8 → 9 + 9). */
function evenOut(boxes: Box[]): Box[] {
  const out: Box[] = [];
  let i = 0;
  while (i < boxes.length) {
    const only = boxes[i].items.length === 1 ? boxes[i].items[0].productId : null;
    let j = i + 1;
    while (only && j < boxes.length && boxes[j].items.length === 1 && boxes[j].items[0].productId === only) j++;
    if (only && j - i > 1) {
      const run = boxes.slice(i, j);
      const total = run.reduce((a, b) => a + b.units, 0);
      const n = run.length;
      for (let k = 0; k < n; k++) {
        const q = Math.floor(total / n) + (k < total % n ? 1 : 0);
        out.push(box([{ ...run[0].items[0], quantity: q }]));
      }
    } else {
      out.push(boxes[i]);
    }
    i = j;
  }
  return out;
}

/** Elk product in eigen dozen. */
function separate(items: Sized[], capacity: number): Box[] {
  return items.flatMap((it) => pour([it], capacity));
}

const byQuantity = (a: Sized, b: Sized) => b.quantity - a.quantity || a.name.localeCompare(b.name, "nl");

export function packOrder(
  items: PackItem[],
  ruleOf: (item: PackItem) => PackingRule,
  options: PackingOptions = DEFAULT_PACKING_OPTIONS,
): Box[] {
  const boxes = packBoxes(items, ruleOf, options.mix);
  return boxes.map((b) => (b.units < options.bagBelow ? { ...b, kind: "bag" } : b));
}

function packBoxes(items: PackItem[], ruleOf: (item: PackItem) => PackingRule, mix: MixMode): Box[] {
  const list = items.filter((i) => i.quantity > 0);
  if (list.length === 0) return [];
  const rules = list.map((i) => {
    const r = ruleOf(i);
    return { maxPerBox: Math.max(1, Math.floor(r.maxPerBox)), group: r.group || "" };
  });
  const capacity = rules.reduce((a, r) => lcm(a, r.maxPerBox), 1);
  const sized: Sized[] = list.map((i, k) => ({
    ...i,
    size: capacity / rules[k].maxPerBox,
    group: rules[k].group,
  }));
  // Groepen: de grootste eerst, zodat een eventuele mengdoos aan het eind zit.
  const groups = new Map<string, Sized[]>();
  for (const s of sized) groups.set(s.group, [...(groups.get(s.group) ?? []), s]);
  const ordered = [...groups.values()]
    .map((g) => g.sort(byQuantity))
    .sort((a, b) => b.reduce((s, x) => s + x.quantity * x.size, 0) - a.reduce((s, x) => s + x.quantity * x.size, 0));

  if (mix === "never") return separate(ordered.flat(), capacity);
  if (mix === "free") return pour(ordered.flat(), capacity);
  const perGroup = ordered.flatMap((g) => {
    const apart = separate(g, capacity);
    const together = pour(g, capacity);
    return apart.length <= together.length ? apart : together;
  });
  if (mix === "group-only") return perGroup;
  const allTogether = pour(ordered.flat(), capacity);
  return perGroup.length <= allTogether.length ? perGroup : allTogether;
}

/** Aantal dozen en zakken, bv. "2 dozen + 1 zak". */
export function containerSummary(boxes: Box[]): string {
  const d = boxes.filter((b) => b.kind === "box").length;
  const z = boxes.length - d;
  const parts = [];
  if (d > 0) parts.push(`${d} ${d === 1 ? "doos" : "dozen"}`);
  if (z > 0) parts.push(`${z} ${z === 1 ? "zak" : "zakken"}`);
  return parts.join(" + ") || "—";
}

/** "10× Oliebol met krenten · 4× Appelbeignet" */
export function boxContents(b: Box): string {
  return b.items.map((i) => `${i.quantity}× ${i.name}`).join(" · ");
}
