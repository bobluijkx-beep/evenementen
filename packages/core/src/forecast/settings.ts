/* Instellingen van de voorspelling (ForecastConfig.settings, JSON). Puur (geen database), zodat de
 * rekenmodule en de tests er zonder server bij kunnen. */
import { parseAmsterdamDatetimeLocal, toAmsterdamDatetimeLocalValue } from "../utils/datetime";
import { Q } from "./rational";

export type DeliveryKey = "DAY1" | "DAY2";
export type ScenarioKey = "careful" | "advice" | "generous" | "custom";
/** Scenario's met een eigen factor per product; "custom" gebruikt één zelf ingevuld percentage. */
export type FixedScenarioKey = Exclude<ScenarioKey, "custom">;
export type StallBasis = "web" | "lastYear";

export const SCENARIOS: { key: ScenarioKey; label: string; defaultFactor: string }[] = [
  { key: "careful", label: "Voorzichtig", defaultFactor: "1.20" },
  { key: "advice", label: "Advies", defaultFactor: "1.40" },
  { key: "generous", label: "Ruim", defaultFactor: "1.60" },
  { key: "custom", label: "Eigen %", defaultFactor: "1.00" },
];
export const FIXED_SCENARIOS = SCENARIOS.filter(
  (s): s is { key: FixedScenarioKey; label: string; defaultFactor: string } => s.key !== "custom",
);

export interface ProductForecastSettings {
  productId: string;
  label: string;
  /** Verkochte stuks vorig jaar: web, kraam dag 1, kraam dag 2. */
  prevWeb: number;
  prevStall1: number;
  prevStall2: number;
  /** Ophoogfactor kraam dag 1 (decimale tekst, bv. "1.00"). */
  factor1: string;
  /** Ophoogfactor kraam dag 2 per scenario. */
  factor2: Record<FixedScenarioKey, string>;
  /** Verpakkingseenheid bij de bakker (≥ 1): de bestelling wordt hierop naar boven afgerond. */
  packSize: number;
  /** "% al binnen" voor dit product; leeg = het algemene percentage. */
  alreadyInPercent: string;
}

export interface StallDayStatus {
  /** ISO-tijdstip waarop de kraam door dit product heen was; null = niet uitverkocht. */
  soldOutAt: string | null;
  /** Geschatte echte vraag (stuks) als het product uitverkocht was. */
  estimatedDemand: number | null;
}

export interface StallDay {
  /** Datum in Europe/Amsterdam, "2026-12-30". */
  date: string;
  /** ISO-tijdstip van sluiting. */
  closeAt: string;
}

export interface ForecastSettings {
  version: 1;
  webCloseAt: string;
  stallDays: [StallDay, StallDay];
  /** Algemeen "% al binnen" van de webverkoop; leeg = onbekend. */
  alreadyInPercent: string;
  /** Verloop van de webverkoop vorig jaar: aandeel (0–1) dat op x uur voor sluiting binnen was.
   * Leeg = geen tijdgegevens; dan geldt "% al binnen". */
  webCurve: { hoursBeforeClose: number; share: string }[];
  webCurveSource: string;
  scenario: ScenarioKey;
  /** Zelf ingevuld ophoogpercentage voor kraam dag 2 (scenario "Eigen %"), bv. "0" = gelijk aan vorig jaar. */
  customPercent: string;
  /** Restant van dag 1 op dag 2 verkopen (alleen van de kraamvoorraad dag 2 af, nooit van web). */
  carryOverLeftover: boolean;
  /** Waar de kraamvoorspelling op rust: "web" = meegroeien met de webverkoop (verhoudingen vorig jaar);
   * "lastYear" = kraamverkoop vorig jaar × factor, los van de webverkoop (dag 2 volgt na sluiting van dag 1 de
   * werkelijke verkoop van dag 1). */
  stallBasis: StallBasis;
  products: ProductForecastSettings[];
  stallStatus: Record<string, Partial<Record<DeliveryKey, StallDayStatus>>>;
}

/** Cijfers vorig jaar (oliebollen 2025), herkend aan de productnaam. */
const PREVIOUS_YEAR: { match: RegExp; label: string; web: number; stall1: number; stall2: number }[] = [
  { match: /zonder\s+krenten/i, label: "Zonder", web: 153, stall1: 120, stall2: 147 },
  { match: /met\s+krenten/i, label: "Met", web: 474, stall1: 440, stall2: 546 },
  { match: /appel/i, label: "Appel", web: 253, stall1: 200, stall2: 311 },
];

export function amsterdamDate(date: Date): string {
  return toAmsterdamDatetimeLocalValue(date).slice(0, 10);
}

function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function defaultProductSettings(product: { id: string; name: string }): ProductForecastSettings {
  const prev = PREVIOUS_YEAR.find((p) => p.match.test(product.name));
  return {
    productId: product.id,
    label: prev?.label ?? product.name,
    prevWeb: prev?.web ?? 0,
    prevStall1: prev?.stall1 ?? 0,
    prevStall2: prev?.stall2 ?? 0,
    factor1: "1.00",
    factor2: { careful: "1.20", advice: "1.40", generous: "1.60" },
    packSize: 1,
    alreadyInPercent: "",
  };
}

export function defaultForecastSettings(
  event: { startsAt: Date; onlineOrdersCloseAt: Date | null },
  products: { id: string; name: string }[],
): ForecastSettings {
  const day1 = amsterdamDate(event.startsAt);
  const day2 = addDays(day1, 1);
  const webClose = event.onlineOrdersCloseAt ?? parseAmsterdamDatetimeLocal(`${addDays(day1, -1)}T16:00`);
  return {
    version: 1,
    webCloseAt: webClose.toISOString(),
    stallDays: [
      { date: day1, closeAt: parseAmsterdamDatetimeLocal(`${day1}T16:00`).toISOString() },
      { date: day2, closeAt: parseAmsterdamDatetimeLocal(`${day2}T16:00`).toISOString() },
    ],
    alreadyInPercent: "",
    webCurve: [],
    webCurveSource: "",
    scenario: "advice",
    customPercent: "0",
    carryOverLeftover: false,
    stallBasis: "web",
    products: products.map(defaultProductSettings),
    stallStatus: {},
  };
}

/** Opgeslagen instellingen aanvullen met de standaardwaarden; de productlijst volgt de huidige producten
 * (nieuw product → standaardwaarden, verwijderd product → weg). */
export function normalizeForecastSettings(raw: unknown, defaults: ForecastSettings): ForecastSettings {
  if (!raw || typeof raw !== "object") return defaults;
  const stored = raw as Partial<ForecastSettings>;
  const storedProducts = new Map((stored.products ?? []).map((p) => [p.productId, p]));
  return {
    ...defaults,
    ...stored,
    version: 1,
    stallDays: stored.stallDays?.length === 2 ? stored.stallDays : defaults.stallDays,
    webCurve: Array.isArray(stored.webCurve) ? stored.webCurve : [],
    stallStatus: stored.stallStatus ?? {},
    products: defaults.products.map((d) => {
      const s = storedProducts.get(d.productId);
      return s ? { ...d, ...s, factor2: { ...d.factor2, ...s.factor2 } } : d;
    }),
  };
}

export function deliveryLabel(settings: ForecastSettings, delivery: DeliveryKey): string {
  const day = settings.stallDays[delivery === "DAY1" ? 0 : 1];
  const [, m, d] = day.date.split("-");
  return `${d}-${m}`;
}

/** Ophoogfactor kraam dag 2 voor een scenario (exact). "Eigen %" = 1 + percentage/100 voor alle producten. */
export function scenarioFactor(
  settings: Pick<ForecastSettings, "customPercent">,
  product: Pick<ProductForecastSettings, "factor2">,
  key: ScenarioKey,
): Q {
  if (key === "custom") {
    const pct = Q.parse(settings.customPercent) ?? Q.ZERO;
    return Q.int(100).add(pct).div(Q.int(100));
  }
  const fallback = SCENARIOS.find((s) => s.key === key)!.defaultFactor;
  return Q.parse(product.factor2[key]) ?? Q.parse(fallback)!;
}

/** Ophoging in procenten (1,40 → 40). */
export function scenarioPercent(
  settings: Pick<ForecastSettings, "customPercent">,
  product: Pick<ProductForecastSettings, "factor2">,
  key: ScenarioKey,
): number {
  return Math.round((scenarioFactor(settings, product, key).toNumber() - 1) * 1000) / 10;
}

/** Naam van een scenario; bij "Eigen %" met het ingevulde percentage, bv. "Eigen +10%". */
export function scenarioName(settings: Pick<ForecastSettings, "customPercent">, key: ScenarioKey): string {
  if (key !== "custom") return SCENARIOS.find((s) => s.key === key)?.label ?? key;
  const pct = (Q.parse(settings.customPercent) ?? Q.ZERO).toNumber();
  return `Eigen ${pct > 0 ? "+" : ""}${pct.toLocaleString("nl-NL", { maximumFractionDigits: 1 })}%`;
}
