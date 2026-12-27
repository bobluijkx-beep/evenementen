/* Rekenmodel voorspelling & bakkersbestelling (puur, getest in model.test.ts).
 *
 * Per product:
 *  1. Web-eindstand: na sluiting het werkelijke aantal; daarvoor huidige stand ÷ aandeel dat vorig jaar op
 *     hetzelfde aantal uren voor sluiting binnen was (webCurve), anders ÷ "% al binnen", anders de huidige
 *     stand als ondergrens (met waarschuwing).
 *  2. Kraam dag 1 = web-eindstand × (kraam1 / web vorig jaar) × factor dag 1; na sluiting de werkelijke verkoop.
 *  3. Kraam dag 2 = (web-eindstand + kraam dag 1) × (kraam2 / (web + kraam1) vorig jaar) × factor dag 2 van het
 *     scenario. Voor kraam dag 1 telt de voorspelling zolang de dag loopt, daarna de werkelijke verkoop, of de
 *     geschatte vraag als het product uitverkocht was.
 *  4. Levering dag 1 = kraam dag 1; levering dag 2 = alle webbestellingen (nooit opgehoogd) + kraam dag 2
 *     (min het restant van dag 1 als dat op dag 2 verkocht wordt).
 *  Afronden gebeurt pas aan het eind: naar boven, op de verpakkingseenheid. */
import { Q, ceilToPack } from "./rational";
import {
  SCENARIOS,
  type DeliveryKey,
  type ForecastSettings,
  type ProductForecastSettings,
  type ScenarioKey,
} from "./settings";

export type FigureKind = "actual" | "forecast" | "lowerBound" | "estimate";

export const FIGURE_KIND_LABEL: Record<FigureKind, string> = {
  actual: "werkelijk",
  forecast: "voorspeld",
  lowerBound: "ondergrens",
  estimate: "schatting",
};

export interface Figure {
  value: Q;
  kind: FigureKind;
  /** Hoe het getal tot stand kwam, in gewoon Nederlands. */
  explain: string;
}

export interface ProductActuals {
  /** Stuks in geldige, betaalde webbestellingen (tot nu). */
  web: number;
  /** Stuks verkocht in de kraam op dag 1 en dag 2 (tot nu). */
  stall1: number;
  stall2: number;
}

export interface ForecastInput {
  now: Date;
  settings: ForecastSettings;
  actuals: Record<string, ProductActuals>;
  /** Al bij de bakker besteld (definitief, knop "Besteld") per product per levering. */
  placed: Record<string, Partial<Record<DeliveryKey, number>>>;
}

export interface DeliveryLine {
  /** Webbestellingen (alleen levering dag 2). */
  web: Figure | null;
  /** Kraamvoorraad. */
  stall: Figure;
  /** Exact totaal (web + kraam). */
  total: Q;
  /** Advies: totaal naar boven afgerond op de verpakkingseenheid. */
  advice: number;
  placed: number;
  /** Nu (extra) te bestellen: advies − al besteld, nooit lager dan 0, afgerond op de verpakkingseenheid. */
  toOrder: number;
  /** Te veel besteld t.o.v. het advies (0 = niet). */
  over: number;
}

export interface ProductForecast {
  productId: string;
  label: string;
  packSize: number;
  web: Figure;
  stall1: Figure;
  /** Kraam dag 1 zoals gebruikt voor dag 2 (geschatte vraag als het product uitverkocht was). */
  stall1Basis: Figure;
  stall2: Record<ScenarioKey, Figure>;
  /** Restant dag 1 dat op dag 2 verkocht wordt (alleen bij "restant verkopen op dag 2"). */
  leftover1: Figure | null;
  delivery1: DeliveryLine;
  delivery2: Record<ScenarioKey, DeliveryLine>;
  warnings: string[];
}

export interface ForecastResult {
  now: Date;
  webClosed: boolean;
  day1Closed: boolean;
  day2Closed: boolean;
  scenario: ScenarioKey;
  products: ProductForecast[];
  warnings: string[];
}

/** Getal voor uitleg: max. 1 decimaal, Nederlandse komma. */
export function fmt(value: Q | number): string {
  const n = typeof value === "number" ? value : value.toNumber();
  return (Math.round(n * 10) / 10).toLocaleString("nl-NL", { maximumFractionDigits: 1 });
}

const pctText = (share: Q) => `${fmt(share.mul(Q.int(100)))}%`;

/** Aandeel dat op `hoursBefore` uur voor sluiting binnen was, lineair tussen de punten van de curve. */
export function shareFromCurve(curve: { hoursBeforeClose: number; share: string }[], hoursBefore: Q): Q | null {
  const points = curve
    .map((p) => ({ h: Q.parse(p.hoursBeforeClose), s: Q.parse(p.share) }))
    .filter((p): p is { h: Q; s: Q } => p.h !== null && p.s !== null)
    .sort((a, b) => a.h.cmp(b.h));
  if (points.length === 0) return null;
  if (hoursBefore.cmp(points[0].h) <= 0) return points[0].s;
  const last = points[points.length - 1];
  if (hoursBefore.cmp(last.h) >= 0) return last.s;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (hoursBefore.cmp(b.h) <= 0) {
      const t = hoursBefore.sub(a.h).div(b.h.sub(a.h));
      return a.s.add(b.s.sub(a.s).mul(t));
    }
  }
  return last.s;
}

function webFigure(p: ProductForecastSettings, settings: ForecastSettings, current: number, now: Date): Figure {
  const C = Q.int(current);
  const closeAt = new Date(settings.webCloseAt);
  if (now >= closeAt) {
    return { value: C, kind: "actual", explain: `werkelijk: ${current} stuks in betaalde webbestellingen` };
  }
  const hoursBefore = new Q(BigInt(closeAt.getTime() - now.getTime()), 3_600_000n);
  let share: Q | null = null;
  let source = "";
  if (settings.webCurve.length > 0) {
    share = shareFromCurve(settings.webCurve, hoursBefore);
    source = `vorig jaar was op ${fmt(hoursBefore)} uur voor sluiting ${share ? pctText(share) : "?"} binnen`;
  }
  if (!share || !share.isPositive()) {
    const pct = Q.parse(p.alreadyInPercent) ?? Q.parse(settings.alreadyInPercent);
    if (pct && pct.isPositive()) {
      share = pct.div(Q.int(100));
      source = `ingesteld: ${fmt(pct)}% al binnen`;
    }
  }
  if (!share || !share.isPositive()) {
    return {
      value: C,
      kind: "lowerBound",
      explain: `ondergrens: huidige stand ${current} stuks (geen "% al binnen" ingevuld, dus niet doorgerekend)`,
    };
  }
  share = share.min(Q.ONE);
  return {
    value: C.div(share),
    kind: "forecast",
    explain: `voorspeld: huidige stand ${current} ÷ ${pctText(share)} (${source}) = ${fmt(C.div(share))}`,
  };
}

function line(web: Figure | null, stall: Figure, placed: number, packSize: number): DeliveryLine {
  const total = (web?.value ?? Q.ZERO).add(stall.value);
  const advice = ceilToPack(total, packSize);
  const remaining = total.sub(Q.int(placed));
  return {
    web,
    stall,
    total,
    advice,
    placed,
    toOrder: ceilToPack(remaining.max(Q.ZERO), packSize),
    over: placed > advice ? placed - advice : 0,
  };
}

function timeText(iso: string): string {
  return new Date(iso).toLocaleTimeString("nl-NL", {
    timeZone: "Europe/Amsterdam",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function computeForecast(input: ForecastInput): ForecastResult {
  const { now, settings } = input;
  const day1Closed = now >= new Date(settings.stallDays[0].closeAt);
  const day2Closed = now >= new Date(settings.stallDays[1].closeAt);
  const webClosed = now >= new Date(settings.webCloseAt);
  const globalWarnings: string[] = [];

  const products = settings.products.map((p): ProductForecast => {
    const warnings: string[] = [];
    const actual = input.actuals[p.productId] ?? { web: 0, stall1: 0, stall2: 0 };
    const placed = input.placed[p.productId] ?? {};
    const status = settings.stallStatus[p.productId] ?? {};
    const f1 = Q.parse(p.factor1) ?? Q.ONE;

    // 1. Web-eindstand
    const web = webFigure(p, settings, actual.web, now);
    if (web.kind === "lowerBound") warnings.push(`${p.label}: webverkoop is een ondergrens — vul "% al binnen" in.`);

    // 2. Kraam dag 1
    let stall1: Figure;
    if (day1Closed) {
      stall1 = { value: Q.int(actual.stall1), kind: "actual", explain: `werkelijk verkocht: ${actual.stall1}` };
    } else if (settings.stallBasis === "lastYear") {
      const predicted = Q.int(p.prevStall1).mul(f1);
      stall1 =
        Q.int(actual.stall1).cmp(predicted) > 0
          ? {
              value: Q.int(actual.stall1),
              kind: "forecast",
              explain: `al ${actual.stall1} verkocht, meer dan de voorspelling (${fmt(predicted)})`,
            }
          : {
              value: predicted,
              kind: "forecast",
              explain: `voorspeld (los van web): kraam vorig jaar ${p.prevStall1} × ${fmt(f1)} = ${fmt(predicted)}`,
            };
    } else if (p.prevWeb > 0) {
      const ratio = new Q(BigInt(p.prevStall1), BigInt(p.prevWeb));
      const predicted = web.value.mul(ratio).mul(f1);
      const explain = `voorspeld: web ${fmt(web.value)} × (kraam ${p.prevStall1} / web ${p.prevWeb} vorig jaar) × ${fmt(f1)} = ${fmt(predicted)}`;
      stall1 =
        Q.int(actual.stall1).cmp(predicted) > 0
          ? {
              value: Q.int(actual.stall1),
              kind: "forecast",
              explain: `al ${actual.stall1} verkocht, meer dan de voorspelling (${fmt(predicted)})`,
            }
          : { value: predicted, kind: web.kind === "lowerBound" ? "lowerBound" : "forecast", explain };
    } else {
      stall1 = {
        value: Q.int(actual.stall1),
        kind: "lowerBound",
        explain: "geen webcijfer vorig jaar: alleen de verkoop tot nu",
      };
      warnings.push(`${p.label}: vul de webverkoop van vorig jaar in.`);
    }

    // Geschatte vraag als het product op dag 1 uitverkocht was.
    let stall1Basis = stall1;
    const sold1 = status.DAY1;
    if (sold1?.soldOutAt) {
      if (sold1.estimatedDemand !== null && sold1.estimatedDemand !== undefined) {
        const est = Q.int(Math.round(sold1.estimatedDemand));
        if (est.cmp(stall1.value) > 0) {
          stall1Basis = {
            value: est,
            kind: "estimate",
            explain: `uitverkocht om ${timeText(sold1.soldOutAt)}: geschatte vraag ${sold1.estimatedDemand}`,
          };
        }
      } else {
        warnings.push(`${p.label}: uitverkocht op dag 1 — vul de geschatte vraag in.`);
      }
    }

    // 3. Kraam dag 2 per scenario
    const lastYear = settings.stallBasis === "lastYear";
    const denominator = p.prevWeb + p.prevStall1;
    if (!lastYear && denominator === 0)
      warnings.push(`${p.label}: geen cijfers van vorig jaar voor web en kraam dag 1.`);
    const base = web.value.add(stall1Basis.value);
    const stall2 = {} as Record<ScenarioKey, Figure>;
    for (const s of SCENARIOS) {
      const f2 = Q.parse(p.factor2[s.key]) ?? Q.parse(s.defaultFactor)!;
      if (day2Closed) {
        stall2[s.key] = {
          value: Q.int(actual.stall2),
          kind: "actual",
          explain: `werkelijk verkocht: ${actual.stall2}`,
        };
        continue;
      }
      let predicted: Q;
      let explain: string;
      if (lastYear) {
        // Los van web: kraam dag 2 volgt kraam dag 1 (voorspeld, of na sluiting de werkelijke verkoop).
        predicted =
          p.prevStall1 > 0
            ? stall1Basis.value.mul(new Q(BigInt(p.prevStall2), BigInt(p.prevStall1))).mul(f2)
            : Q.int(p.prevStall2).mul(f2);
        explain =
          p.prevStall1 > 0
            ? `voorspeld (los van web): kraam dag 1 ${fmt(stall1Basis.value)} × (kraam dag 2 ${p.prevStall2} / kraam dag 1 ${p.prevStall1} vorig jaar) × ${fmt(f2)} = ${fmt(predicted)}`
            : `voorspeld (los van web): kraam dag 2 vorig jaar ${p.prevStall2} × ${fmt(f2)} = ${fmt(predicted)}`;
      } else {
        predicted = denominator > 0 ? base.mul(new Q(BigInt(p.prevStall2), BigInt(denominator))).mul(f2) : Q.ZERO;
        explain = `voorspeld: (web ${fmt(web.value)} + kraam dag 1 ${fmt(stall1Basis.value)}) × (kraam dag 2 ${p.prevStall2} / ${denominator} vorig jaar) × ${fmt(f2)} = ${fmt(predicted)}`;
      }
      const stallKind: FigureKind = !lastYear && web.kind === "lowerBound" ? "lowerBound" : "forecast";
      stall2[s.key] =
        Q.int(actual.stall2).cmp(predicted) > 0
          ? {
              value: Q.int(actual.stall2),
              kind: "forecast",
              explain: `al ${actual.stall2} verkocht, meer dan de voorspelling (${fmt(predicted)})`,
            }
          : { value: predicted, kind: stallKind, explain };
    }

    // Restant dag 1 (alleen van de kraamvoorraad dag 2 af).
    let leftover1: Figure | null = null;
    if (settings.carryOverLeftover) {
      if (day1Closed) {
        const left = Math.max(0, (placed.DAY1 ?? 0) - actual.stall1);
        leftover1 = {
          value: Q.int(left),
          kind: "actual",
          explain: `besteld ${placed.DAY1 ?? 0} − verkocht ${actual.stall1} = ${left}`,
        };
      } else {
        leftover1 = { value: Q.ZERO, kind: "forecast", explain: "restant pas bekend na sluiting van dag 1" };
      }
    }

    // 4. Leveringen
    const delivery1 = line(null, stall1, placed.DAY1 ?? 0, p.packSize);
    const delivery2 = {} as Record<ScenarioKey, DeliveryLine>;
    for (const s of SCENARIOS) {
      let stall = stall2[s.key];
      if (leftover1 && leftover1.value.isPositive()) {
        const net = stall.value.sub(leftover1.value).max(Q.ZERO);
        stall = {
          value: net,
          kind: stall.kind,
          explain: `${stall.explain}; min restant dag 1 (${fmt(leftover1.value)}) = ${fmt(net)}`,
        };
      }
      delivery2[s.key] = line(web, stall, placed.DAY2 ?? 0, p.packSize);
    }
    const chosen = delivery2[settings.scenario];
    if (chosen.over > 0) warnings.push(`${p.label}: ${chosen.over} meer besteld dan het advies voor levering dag 2.`);
    if (!day1Closed && delivery1.over > 0)
      warnings.push(`${p.label}: ${delivery1.over} meer besteld dan het advies voor levering dag 1.`);

    return {
      productId: p.productId,
      label: p.label,
      packSize: p.packSize,
      web,
      stall1,
      stall1Basis,
      stall2,
      leftover1,
      delivery1,
      delivery2,
      warnings,
    };
  });

  for (const p of products) globalWarnings.push(...p.warnings);
  return { now, webClosed, day1Closed, day2Closed, scenario: settings.scenario, products, warnings: globalWarnings };
}

/** Al besteld per product per levering: alleen definitieve momenten waarop "Besteld" is geklikt. */
export function placedFromMoments(
  moments: { delivery: string; isFinal: boolean; orderedAt: Date | string | null; orderedQuantities: unknown }[],
): Record<string, Partial<Record<DeliveryKey, number>>> {
  const placed: Record<string, Partial<Record<DeliveryKey, number>>> = {};
  for (const m of moments) {
    if (!m.isFinal || !m.orderedAt || (m.delivery !== "DAY1" && m.delivery !== "DAY2")) continue;
    const quantities = (m.orderedQuantities ?? {}) as Record<string, unknown>;
    for (const [productId, raw] of Object.entries(quantities)) {
      const qty = Number(raw);
      if (!Number.isFinite(qty) || qty <= 0) continue;
      const entry = (placed[productId] ??= {});
      entry[m.delivery] = (entry[m.delivery] ?? 0) + Math.round(qty);
    }
  }
  return placed;
}

/** Waarschuwingen bij een bestelmoment. */
export function momentWarnings(
  moment: { scheduledAt: Date; delivery: string; isFinal: boolean },
  settings: ForecastSettings,
): string[] {
  const warnings: string[] = [];
  if (moment.delivery === "DAY2" && moment.isFinal && moment.scheduledAt < new Date(settings.webCloseAt)) {
    warnings.push(
      "Deze definitieve bestelling staat vóór de sluiting van de webshop gepland: er kunnen daarna nog webbestellingen bijkomen.",
    );
  }
  if (moment.delivery === "DAY1" && moment.scheduledAt > new Date(settings.stallDays[0].closeAt)) {
    warnings.push("Dit moment ligt na de sluiting van kraamdag 1.");
  }
  return warnings;
}
