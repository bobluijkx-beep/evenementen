/* Referentiejaar (ForecastReference.data): wat dit jaar gebeurde, als basis voor de voorspelling van volgend
 * jaar. Puur. */
import type { HourBucket } from "./data";
import type { DeliveryKey, ForecastSettings, StallDay, StallDayStatus } from "./settings";

import type { YearTimeline } from "./timeline";

export interface ReferenceData {
  version: 1;
  eventName: string;
  webCloseAt: string;
  stallDays: [StallDay, StallDay];
  products: {
    productId: string;
    label: string;
    web: number;
    stall1: number;
    stall2: number;
    soldOut: Partial<Record<DeliveryKey, StallDayStatus>>;
  }[];
  webCurve: { hoursBeforeClose: number; share: string }[];
  hourly: HourBucket[];
  /** Verloop per uur (omzet, stuks, inkoop) voor de jaarvergelijking op het dashboard. */
  timeline?: YearTimeline;
  weather: {
    hourStart: string;
    temperatureC: number | null;
    precipitation: string | null;
    windBft: number | null;
    precipitationMm?: number | null;
    sunshineMin?: number | null;
    source?: string | null;
    note: string;
  }[];
}

/** Neemt de cijfers van een referentiejaar over als "vorig jaar" (product herkend aan id of korte naam) en
 * het verloop van de webverkoop. Bij een uitverkocht product telt de geschatte vraag als kraamcijfer. */
export function applyReference(settings: ForecastSettings, reference: ReferenceData, label: string): ForecastSettings {
  const norm = (s: string) => s.trim().toLowerCase();
  return {
    ...settings,
    webCurve: reference.webCurve,
    webCurveSource: label,
    products: settings.products.map((p) => {
      const ref =
        reference.products.find((r) => r.productId === p.productId) ??
        reference.products.find((r) => norm(r.label) === norm(p.label));
      if (!ref) return p;
      const demand = (day: DeliveryKey, sold: number) => Math.max(sold, ref.soldOut[day]?.estimatedDemand ?? 0);
      return { ...p, prevWeb: ref.web, prevStall1: demand("DAY1", ref.stall1), prevStall2: demand("DAY2", ref.stall2) };
    }),
  };
}
