/* Poedersuiker bij online bestellingen (admin → Instellingen → Poedersuiker): de koper kiest "nee" of een aantal
 * zakjes, maximaal 1 zakje per `perUnits` oliebollen (naar boven afgerond), tegen `priceCents` per zakje (0 = gratis). Puur, getest in powdered-sugar.test.ts. Zonder imports: ook de afrekenpagina gebruikt dit. */

export interface PowderedSugarConfig {
  enabled: boolean;
  /** 1 zakje per zoveel oliebollen, bv. 10. */
  perUnits: number;
  /** Prijs per zakje in centen; 0 = gratis. */
  priceCents: number;
  /** Producten die meetellen; leeg = alle producten met "oliebol" in de naam. */
  productIds: string[];
}

export const DEFAULT_POWDERED_SUGAR: PowderedSugarConfig = {
  enabled: false,
  perUnits: 10,
  priceCents: 0,
  productIds: [],
};

export const POWDERED_SUGAR_LABEL = "Zakje poedersuiker";

export function readPowderedSugarConfig(raw: unknown): PowderedSugarConfig {
  let v: Record<string, unknown> = {};
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (parsed && typeof parsed === "object") v = parsed as Record<string, unknown>;
  } catch {
    v = {};
  }
  const perUnits = Number(v.perUnits);
  const priceCents = Number(v.priceCents);
  return {
    enabled: v.enabled === true,
    perUnits:
      Number.isInteger(perUnits) && perUnits >= 1 && perUnits <= 1000 ? perUnits : DEFAULT_POWDERED_SUGAR.perUnits,
    priceCents: Number.isInteger(priceCents) && priceCents >= 0 && priceCents <= 10_000 ? priceCents : 0,
    productIds: Array.isArray(v.productIds) ? v.productIds.filter((x): x is string => typeof x === "string") : [],
  };
}

/** Telt dit product mee voor de poedersuiker? */
export function countsForPowderedSugar(
  config: PowderedSugarConfig,
  product: { id: string; name: string; kind?: string },
): boolean {
  if (product.kind && product.kind !== "MERCHANDISE") return false;
  return config.productIds.length > 0 ? config.productIds.includes(product.id) : /oliebol/i.test(product.name);
}

/** Maximaal aantal zakjes bij `units` meetellende stuks (0 als het uit staat of er geen oliebollen zijn). */
export function powderedSugarBagsFor(config: PowderedSugarConfig, units: number): number {
  if (!config.enabled || units <= 0) return 0;
  return Math.ceil(units / config.perUnits);
}

/** Het gevraagde aantal zakjes, begrensd op 0 … het maximum (ongeldige invoer = 0). */
export function clampPowderedSugarBags(config: PowderedSugarConfig, units: number, requested: unknown): number {
  const n = Math.floor(Number(requested));
  return Number.isFinite(n) && n > 0 ? Math.min(n, powderedSugarBagsFor(config, units)) : 0;
}

/** "gratis" of "€ 0,50 per zakje". */
export function powderedSugarPriceText(config: PowderedSugarConfig): string {
  return config.priceCents === 0 ? "gratis" : `€ ${(config.priceCents / 100).toFixed(2).replace(".", ",")} per zakje`;
}
