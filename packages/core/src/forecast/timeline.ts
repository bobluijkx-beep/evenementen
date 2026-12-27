/* Verloop per jaar: omzet, aantallen en inkoop per uur, om jaren met elkaar te vergelijken (dashboard).
 * Puur, getest in timeline.test.ts. Jaren worden uitgelijnd op de sluiting van de webshop: "op dit moment
 * vorig jaar" = even lang vóór de sluiting van toen. */

export interface TimelinePoint {
  /** Begin van het uur (ISO, UTC). */
  at: string;
  webCents: number;
  webUnits: number | null;
  webCostCents: number | null;
  stallCents: number;
  stallUnits: number | null;
  stallCostCents: number | null;
}

export interface YearTimeline {
  year: number;
  /** Sluiting van de webshop (ISO). */
  closeAt: string;
  /** Waar de cijfers vandaan komen, bv. "live", "referentie", "Mollie-export". */
  source: string;
  points: TimelinePoint[];
  /** Eindtotaal webstuks als de stuks per uur onbekend zijn (dan geschat naar rato van de omzet). */
  webUnitsTotal?: number | null;
  /** Geschatte inkoop van alle webstuks als die per uur onbekend is. */
  webCostTotalCents?: number | null;
  /** Kraam bevat alleen pinbetalingen (contant ontbreekt). */
  stallCardOnly?: boolean;
}

export type Metric = "revenue" | "result" | "units";
export type Channel = "web" | "stall" | "total";

const HOUR = 3_600_000;

export function hourKey(date: Date): string {
  return new Date(Math.floor(date.getTime() / HOUR) * HOUR).toISOString();
}

export interface LiveOrder {
  status: string;
  isVisible: boolean;
  createdAt: Date;
  totalCents: number;
  items: { quantity: number; costCents: number | null; isDonation: boolean }[];
}
export interface LiveStallSale {
  soldAt: Date;
  voidedAt: Date | null;
  isVisible: boolean;
  totalCents: number;
  items: { quantity: number; costCents: number | null; isDonation: boolean }[];
}

/** Verloop van dit jaar uit de database (alleen betaalde, zichtbare bestellingen; geen ongedaan gemaakte of
 * inactieve kraamverkopen). Donaties tellen mee in de omzet, niet in de stuks of de inkoop. */
export function buildLiveTimeline(params: {
  year: number;
  closeAt: Date;
  orders: LiveOrder[];
  sales: LiveStallSale[];
  /** Alleen verkopen vanaf dit moment (een hergebruikt evenement bevat ook oude jaren). */
  from?: Date;
}): YearTimeline {
  const map = new Map<string, TimelinePoint>();
  const get = (at: Date) => {
    const key = hourKey(at);
    let p = map.get(key);
    if (!p) {
      p = { at: key, webCents: 0, webUnits: 0, webCostCents: 0, stallCents: 0, stallUnits: 0, stallCostCents: 0 };
      map.set(key, p);
    }
    return p;
  };
  const from = params.from?.getTime() ?? -Infinity;
  for (const o of params.orders) {
    if (o.status !== "PAID" || !o.isVisible || o.createdAt.getTime() < from) continue;
    const p = get(o.createdAt);
    p.webCents += o.totalCents;
    for (const i of o.items) {
      if (i.isDonation) continue;
      p.webUnits! += i.quantity;
      p.webCostCents! += i.quantity * (i.costCents ?? 0);
    }
  }
  for (const s of params.sales) {
    if (!s.isVisible || s.voidedAt || s.soldAt.getTime() < from) continue;
    const p = get(s.soldAt);
    p.stallCents += s.totalCents;
    for (const i of s.items) {
      if (i.isDonation) continue;
      p.stallUnits! += i.quantity;
      p.stallCostCents! += i.quantity * (i.costCents ?? 0);
    }
  }
  return {
    year: params.year,
    closeAt: params.closeAt.toISOString(),
    source: "live",
    points: [...map.values()].sort((a, b) => a.at.localeCompare(b.at)),
  };
}

export interface ChannelValue {
  value: number;
  /** Geschat (stuks of inkoop naar rato van de omzet). */
  estimated: boolean;
  /** Onvolledig (bv. kraam zonder contant). */
  partial: boolean;
}

function totals(t: YearTimeline) {
  return t.points.reduce((a, p) => ({ webCents: a.webCents + p.webCents, stallCents: a.stallCents + p.stallCents }), {
    webCents: 0,
    stallCents: 0,
  });
}

/** Waarde van één uur voor een metriek en kanaal; null = niet bekend. */
function pointValue(t: YearTimeline, p: TimelinePoint, metric: Metric, channel: Channel, webTotalCents: number) {
  const web = (): ChannelValue | null => {
    if (metric === "revenue") return { value: p.webCents, estimated: false, partial: false };
    const share = webTotalCents > 0 ? p.webCents / webTotalCents : 0;
    if (metric === "units") {
      if (p.webUnits !== null) return { value: p.webUnits, estimated: false, partial: false };
      return t.webUnitsTotal ? { value: t.webUnitsTotal * share, estimated: true, partial: false } : null;
    }
    if (p.webCostCents !== null) return { value: p.webCents - p.webCostCents, estimated: false, partial: false };
    return t.webCostTotalCents !== null && t.webCostTotalCents !== undefined
      ? { value: p.webCents - t.webCostTotalCents * share, estimated: true, partial: false }
      : null;
  };
  const stall = (): ChannelValue | null => {
    const partial = Boolean(t.stallCardOnly);
    if (metric === "revenue") return { value: p.stallCents, estimated: false, partial };
    if (metric === "units") return p.stallUnits === null ? null : { value: p.stallUnits, estimated: false, partial };
    return p.stallCostCents === null ? null : { value: p.stallCents - p.stallCostCents, estimated: false, partial };
  };
  if (channel === "web") return web();
  if (channel === "stall") return stall();
  const w = web();
  const s = stall();
  if (!w || !s) return null;
  return { value: w.value + s.value, estimated: w.estimated || s.estimated, partial: w.partial || s.partial };
}

export interface SeriesPoint {
  /** Tijd uitgelijnd op het referentiejaar (ms). */
  t: number;
  /** Cumulatief. */
  v: number;
}
export interface Series {
  year: number;
  source: string;
  estimated: boolean;
  partial: boolean;
  points: SeriesPoint[];
}

/** Cumulatieve lijn, verschoven zodat de sluiting van de webshop samenvalt met `alignCloseAt`. Null als de
 * metriek voor dit jaar niet bekend is. */
export function cumulativeSeries(
  t: YearTimeline,
  metric: Metric,
  channel: Channel,
  alignCloseAt: Date,
  until?: Date,
): Series | null {
  const shift = alignCloseAt.getTime() - Date.parse(t.closeAt);
  const webTotal = totals(t).webCents;
  const points: SeriesPoint[] = [];
  let sum = 0;
  let estimated = false;
  let partial = false;
  let known = false;
  for (const p of t.points) {
    const at = Date.parse(p.at) + shift;
    if (until && at > until.getTime()) break;
    const v = pointValue(t, p, metric, channel, webTotal);
    if (!v) continue;
    known = true;
    estimated ||= v.estimated;
    partial ||= v.partial;
    sum += v.value;
    points.push({ t: at + HOUR, v: Math.round(sum) });
  }
  if (!known) return null;
  return { year: t.year, source: t.source, estimated, partial, points };
}

/** Cumulatieve webstuks op `hoursBeforeClose` uur vóór de sluiting, plus het eindtotaal. */
export function webUnitsAt(
  t: YearTimeline,
  msBeforeClose: number,
): { units: number; total: number; estimated: boolean } | null {
  const cut = Date.parse(t.closeAt) - msBeforeClose;
  const webTotal = totals(t).webCents;
  let units = 0;
  let total = 0;
  let estimated = false;
  for (const p of t.points) {
    const v = pointValue(t, p, "units", "web", webTotal);
    if (!v) return null;
    estimated ||= v.estimated;
    total += v.value;
    // Het uur telt mee als het helemaal vóór het peilmoment ligt; het lopende uur naar rato.
    const start = Date.parse(p.at);
    if (start + HOUR <= cut) units += v.value;
    else if (start < cut) units += (v.value * (cut - start)) / HOUR;
  }
  return { units: Math.round(units), total: Math.round(total), estimated };
}

export interface YearComparison {
  nowUnits: number;
  lastYear: number;
  lastYearUnitsThen: number;
  lastYearTotal: number;
  /** Deel van het eindtotaal van vorig jaar dat op dit moment binnen was (0–1). */
  lastYearShareThen: number;
  /** Stand t.o.v. vorig jaar op hetzelfde moment (1,5 = 50% meer). */
  ratio: number | null;
  estimated: boolean;
}

/** Webstuks nu tegenover vorig jaar op hetzelfde moment (even lang vóór de sluiting). */
export function compareWebUnits(current: YearTimeline, previous: YearTimeline, now: Date): YearComparison | null {
  const before = Date.parse(current.closeAt) - now.getTime();
  const nowStat = webUnitsAt(current, before);
  const prev = webUnitsAt(previous, before);
  if (!nowStat || !prev) return null;
  return {
    nowUnits: nowStat.units,
    lastYear: previous.year,
    lastYearUnitsThen: prev.units,
    lastYearTotal: prev.total,
    lastYearShareThen: prev.total > 0 ? prev.units / prev.total : 0,
    ratio: prev.units > 0 ? nowStat.units / prev.units : null,
    estimated: prev.estimated,
  };
}

function amsterdamDay(ms: number): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Amsterdam",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(ms));
}

export interface StallDayComparison {
  date: string;
  /** Kraamstuks die op deze dag nu verkocht zijn. */
  nowUnits: number;
  lastYear: number;
  /** Totaal van vorig jaar op dezelfde kraamdag (stuks, contant + pin). */
  lastYearTotal: number;
  /** Deel van het dagtotaal van vorig jaar dat op dit moment binnen was (0–1); null = verloop onbekend. */
  lastYearShareThen: number | null;
  /** Het verloop van vorig jaar is geschat (bv. alleen pinbetalingen). */
  estimated: boolean;
  started: boolean;
}

/** Kraamstuks van één kraamdag nu, tegenover het dagtotaal van vorig jaar en hoe ver vorig jaar toen was
 * (zelfde kloktijd op dezelfde datum). Het verloop van vorig jaar volgt uit de kraamomzet per uur. */
export function compareStallDay(params: {
  current: YearTimeline;
  previous: YearTimeline | null;
  /** Kraamdag dit jaar, YYYY-MM-DD (Nederlandse tijd). */
  date: string;
  lastYear: number;
  lastYearTotal: number;
  now: Date;
}): StallDayComparison {
  const { current, previous, date, now } = params;
  let nowUnits = 0;
  for (const p of current.points) {
    const start = Date.parse(p.at);
    if (start < now.getTime() && amsterdamDay(start) === date) nowUnits += p.stallUnits ?? 0;
  }
  const prevDate = `${params.lastYear}${date.slice(4)}`;
  // Zelfde kloktijd vorig jaar: even ver na het begin van de kraamdag.
  const cut = now.getTime() - (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${prevDate}T00:00:00Z`));
  let share: number | null = null;
  if (previous) {
    let total = 0;
    let then = 0;
    for (const p of previous.points) {
      const start = Date.parse(p.at);
      if (!p.stallCents || amsterdamDay(start) !== prevDate) continue;
      total += p.stallCents;
      if (start + HOUR <= cut) then += p.stallCents;
      else if (start < cut) then += (p.stallCents * (cut - start)) / HOUR;
    }
    if (total > 0) share = then / total;
  }
  const started = amsterdamDay(now.getTime()) >= date;
  return {
    date,
    nowUnits,
    lastYear: params.lastYear,
    lastYearTotal: params.lastYearTotal,
    lastYearShareThen: share,
    estimated: !!previous?.stallCardOnly || previous?.points.some((p) => p.stallUnits === null) || false,
    started,
  };
}
