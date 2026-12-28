/* Momentopname van de voorspelling als JSON (ForecastSnapshot.data): getallen als gewone getallen voor de
 * weergave, plus de exacte breuk ("n/d") zodat er later niets verloren gaat. Puur. */
import type { DeliveryLine, Figure, ForecastResult, ProductActuals } from "./model";
import { Q, ceilToPack } from "./rational";
import type { DeliveryKey, ForecastSettings, ScenarioKey } from "./settings";

export interface FigureJson {
  value: number;
  exact: string;
  kind: Figure["kind"];
  explain: string;
}

export interface LineJson {
  web: FigureJson | null;
  stall: FigureJson;
  total: number;
  /** Exact totaal als breuk ("n/d"), om "nu te bestellen" opnieuw uit te rekenen. */
  totalExact: string;
  advice: number;
  placed: number;
  toOrder: number;
  over: number;
}

export interface SnapshotProductJson {
  productId: string;
  label: string;
  packSize: number;
  web: FigureJson;
  stall1: FigureJson;
  stall1Basis: FigureJson;
  stall2: Record<ScenarioKey, FigureJson>;
  leftover1: FigureJson | null;
  delivery1: LineJson;
  delivery2: Record<ScenarioKey, LineJson>;
  warnings: string[];
}

export interface SnapshotJson {
  version: 1;
  asOf: string;
  computedAt: string;
  scenario: ScenarioKey;
  webClosed: boolean;
  day1Closed: boolean;
  day2Closed: boolean;
  settings: ForecastSettings;
  actuals: Record<string, ProductActuals>;
  placed: Record<string, Partial<Record<DeliveryKey, number>>>;
  products: SnapshotProductJson[];
  warnings: string[];
}

const fig = (f: Figure): FigureJson => ({
  value: f.value.toNumber(),
  exact: f.value.toString(),
  kind: f.kind,
  explain: f.explain,
});

const lineJson = (l: DeliveryLine): LineJson => ({
  web: l.web ? fig(l.web) : null,
  stall: fig(l.stall),
  total: l.total.toNumber(),
  totalExact: l.total.toString(),
  advice: l.advice,
  placed: l.placed,
  toOrder: l.toOrder,
  over: l.over,
});

const perScenario = <T, U>(rec: Record<ScenarioKey, T>, f: (v: T) => U): Record<ScenarioKey, U> => ({
  careful: f(rec.careful),
  advice: f(rec.advice),
  generous: f(rec.generous),
  custom: f(rec.custom),
});

export function serializeForecast(params: {
  asOf: Date;
  settings: ForecastSettings;
  actuals: Record<string, ProductActuals>;
  placed: Record<string, Partial<Record<DeliveryKey, number>>>;
  result: ForecastResult;
}): SnapshotJson {
  const { result } = params;
  return {
    version: 1,
    asOf: params.asOf.toISOString(),
    computedAt: new Date().toISOString(),
    scenario: result.scenario,
    webClosed: result.webClosed,
    day1Closed: result.day1Closed,
    day2Closed: result.day2Closed,
    settings: params.settings,
    actuals: params.actuals,
    placed: params.placed,
    products: result.products.map((p) => ({
      productId: p.productId,
      label: p.label,
      packSize: p.packSize,
      web: fig(p.web),
      stall1: fig(p.stall1),
      stall1Basis: fig(p.stall1Basis),
      stall2: perScenario(p.stall2, fig),
      leftover1: p.leftover1 ? fig(p.leftover1) : null,
      delivery1: lineJson(p.delivery1),
      delivery2: perScenario(p.delivery2, lineJson),
      warnings: p.warnings,
    })),
    warnings: result.warnings,
  };
}

/** De bestellijst voor één levering uit een (live of vastgelegde) voorspelling. */
export interface OrderListRow {
  productId: string;
  label: string;
  web: number | null;
  stall: number;
  total: number;
  placed: number;
  toOrder: number;
  over: number;
  packSize: number;
}

function parseExact(text: string): Q {
  const [n, d = "1"] = text.split("/");
  return new Q(BigInt(n), BigInt(d));
}

/** Bestellijst voor één levering. Met `placed` wordt "al besteld" en "nu te bestellen" opnieuw berekend
 * (bv. het advies van een vastgelegde momentopname tegen wat er nu al besteld is). */
export function orderListRows(
  snapshot: SnapshotJson,
  delivery: DeliveryKey,
  options: { scenario?: ScenarioKey; placed?: Record<string, Partial<Record<DeliveryKey, number>>> } = {},
): OrderListRow[] {
  return snapshot.products.map((p) => {
    // Oudere momentopnamen kennen "Eigen %" nog niet: dan geldt het scenario van die momentopname.
    const l =
      delivery === "DAY1"
        ? p.delivery1
        : (p.delivery2[options.scenario ?? snapshot.scenario] ?? p.delivery2[snapshot.scenario]);
    let { placed, toOrder, over } = l;
    if (options.placed) {
      placed = options.placed[p.productId]?.[delivery] ?? 0;
      const total = l.totalExact ? parseExact(l.totalExact) : (Q.parse(String(l.total)) ?? Q.ZERO);
      toOrder = ceilToPack(total.sub(Q.int(placed)).max(Q.ZERO), p.packSize);
      over = placed > l.advice ? placed - l.advice : 0;
    }
    return {
      productId: p.productId,
      label: p.label,
      web: l.web ? l.web.value : null,
      stall: l.stall.value,
      total: l.advice,
      placed,
      toOrder,
      over,
      packSize: p.packSize,
    };
  });
}

/** Tekst voor WhatsApp/e-mail aan de bakker. */
export function orderListText(params: {
  title: string;
  deliveryLabel: string;
  rows: { label: string; quantity: number }[];
  isExtra: boolean;
  note?: string;
}): string {
  const lines = [
    `${params.title} — levering ${params.deliveryLabel}`,
    params.isExtra ? "Extra bovenop de eerdere bestelling:" : "Bestelling:",
    ...params.rows.map((r) => `- ${r.label}: ${r.quantity}`),
  ];
  if (params.note?.trim()) lines.push("", params.note.trim());
  return lines.join("\n");
}
