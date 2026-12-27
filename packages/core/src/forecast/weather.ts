/* Gemeten weer per uur (KNMI-uurgegevens) — pure functies, getest in weather.test.ts.
 * Bron: https://www.daggegevens.knmi.nl/klimatologie/uurgegevens (gratis, zonder sleutel). Gemeten waarden,
 * geen voorspelling; ze komen ongeveer twee dagen later beschikbaar. */

export interface KnmiStation {
  code: number;
  name: string;
  lat: number;
  lon: number;
}

/** Eén uurregel uit de KNMI-JSON. Eenheden zoals KNMI ze levert: T in 0,1 °C, RH in 0,1 mm (-1 = < 0,05 mm),
 * FH in 0,1 m/s, DR en SQ in 0,1 uur (SQ -1 = < 0,05 uur), N in achtsten (9 = onzichtbaar), WW weercode. */
export interface KnmiHourRow {
  station_code: number;
  /** Datum als "2025-12-30T00:00:00.000Z". */
  date: string;
  /** Uurvak 1–24 in UT: uur 10 loopt van 09:00 tot 10:00 UT. */
  hour: number;
  T?: number | null;
  RH?: number | null;
  FH?: number | null;
  DR?: number | null;
  WW?: number | null;
  N?: number | null;
  SQ?: number | null;
}

export type PrecipitationKind = "DROOG" | "MOTREGEN" | "BUIEN" | "REGEN" | "SNEEUW";

export interface WeatherHour {
  /** Begin van het uur (UTC). */
  hourStart: Date;
  temperatureC: number | null;
  precipitationMm: number | null;
  precipitation: PrecipitationKind | null;
  windBft: number | null;
  sunshineMin: number | null;
  cloudOctas: number | null;
}

/** Leest de stationslijst uit de tekstkop van een KNMI-antwoord ("# 215  4.437  52.141  -1.10  Voorschoten"). */
export function parseKnmiStations(text: string): KnmiStation[] {
  const out: KnmiStation[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^#\s+(\d{3})\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)\s+(.+?)\s*$/.exec(line);
    if (m) out.push({ code: Number(m[1]), lon: Number(m[2]), lat: Number(m[3]), name: m[5]! });
  }
  return out;
}

/** Afstand over het aardoppervlak in km (haversine). */
export function distanceKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const rad = (x: number) => (x * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export function nearestStations(point: { lat: number; lon: number }, stations: KnmiStation[]) {
  return stations
    .map((s) => ({ ...s, distanceKm: Math.round(distanceKm(point, s) * 10) / 10 }))
    .sort((a, b) => a.distanceKm - b.distanceKm);
}

/** Beaufort uit de uurgemiddelde windsnelheid (m/s). */
export function beaufort(ms: number): number {
  const limits = [0.3, 1.6, 3.4, 5.5, 8.0, 10.8, 13.9, 17.2, 20.8, 24.5, 28.5, 32.7];
  const i = limits.findIndex((l) => ms < l);
  return i === -1 ? 12 : i;
}

/** Begin van het uurvak in UTC: uurvak HH loopt van HH-1 tot HH UT. */
export function knmiHourStart(row: Pick<KnmiHourRow, "date" | "hour">): Date {
  const day = Date.parse(row.date.slice(0, 10) + "T00:00:00Z");
  return new Date(day + (row.hour - 1) * 3_600_000);
}

const SNOW = new Set([22, 26, 36, 37, 38, 39, 68, 69, 70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 83, 84, 85, 86, 87, 88]);

/** Soort neerslag. Met een weercode (WW) die als basis; zonder weercode afgeleid uit hoeveelheid, duur en
 * temperatuur (een benadering: de meeste automatische stations geven geen weercode). */
export function precipitationKind(row: Pick<KnmiHourRow, "RH" | "DR" | "WW" | "T">): PrecipitationKind | null {
  const rh = row.RH;
  if (rh === null || rh === undefined) return null;
  const ww = row.WW ?? null;
  const duration = row.DR ?? 0; // 0,1 uur
  if (rh === 0 && duration === 0) return "DROOG";
  if (rh === -1 && duration < 3) return "DROOG"; // spoor (< 0,05 mm) en hooguit een paar minuten
  if (ww !== null) {
    if (SNOW.has(ww)) return "SNEEUW";
    if (ww >= 50 && ww <= 59) return "MOTREGEN";
    if (ww >= 80 && ww <= 99) return "BUIEN";
  }
  if (row.T !== null && row.T !== undefined && row.T <= 5) return "SNEEUW";
  if (rh <= 2) return "MOTREGEN";
  if (duration < 5) return "BUIEN"; // korter dan een half uur
  return "REGEN";
}

export function mapKnmiRow(row: KnmiHourRow): WeatherHour {
  const num = (v: number | null | undefined) => (v === null || v === undefined ? null : v);
  const t = num(row.T);
  const rh = num(row.RH);
  const fh = num(row.FH);
  const sq = num(row.SQ);
  const n = num(row.N);
  return {
    hourStart: knmiHourStart(row),
    temperatureC: t === null ? null : t / 10,
    precipitationMm: rh === null ? null : rh === -1 ? 0 : rh / 10,
    precipitation: precipitationKind(row),
    windBft: fh === null ? null : beaufort(fh / 10),
    sunshineMin: sq === null ? null : sq === -1 ? 0 : Math.round(sq * 6),
    cloudOctas: n === null || n > 8 ? null : n,
  };
}

/** "20251230" + uurvak voor de KNMI-aanvraag, van het eerste tot en met het laatste uur (UTC-begin). */
export function knmiRange(fromHourStart: Date, toHourStart: Date): { start: string; end: string } {
  const fmt = (d: Date) => {
    // Uurvak = begin-uur + 1 (1–24).
    const slot = new Date(d.getTime() + 3_600_000);
    let day = new Date(Date.UTC(slot.getUTCFullYear(), slot.getUTCMonth(), slot.getUTCDate()));
    let hour = slot.getUTCHours();
    if (hour === 0) {
      day = new Date(day.getTime() - 86_400_000);
      hour = 24;
    }
    const ymd = day.toISOString().slice(0, 10).replaceAll("-", "");
    return `${ymd}${String(hour).padStart(2, "0")}`;
  };
  return { start: fmt(fromHourStart), end: fmt(toHourStart) };
}

/** Zoekt het adres van de verkooplocatie in de gepubliceerde pagina's (blok "Waar en wanneer": props.address). */
export function findAddressInPage(data: unknown): string | null {
  const found: string[] = [];
  const walk = (v: unknown) => {
    if (!v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach(walk);
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (k === "address" && typeof x === "string" && x.trim()) found.push(x.replace(/\s+/g, " ").trim());
      else walk(x);
    }
  };
  walk(data);
  // Liefst een adres met een postcode.
  return found.find((a) => /\b\d{4}\s?[A-Z]{2}\b/.test(a)) ?? found[0] ?? null;
}
