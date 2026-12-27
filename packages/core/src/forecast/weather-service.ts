import "server-only";
import type { Event } from "@lions/db";
import { prisma } from "../db";
import { getSetting, setSetting } from "../settings/settings";
import { parseAmsterdamDatetimeLocal } from "../utils/datetime";
import { loadForecastSettings } from "./service";
import {
  findAddressInPage,
  knmiRange,
  mapKnmiRow,
  nearestStations,
  parseKnmiStations,
  type KnmiHourRow,
  type PrecipitationKind,
} from "./weather";

/* Automatisch het gemeten weer per uur ophalen voor de kraamdagen: adres → coördinaten (PDOK Locatieserver)
 * → dichtstbijzijnde KNMI-stations → uurgegevens. Alleen het (openbare) adres van de verkooplocatie gaat naar
 * buiten; geen persoonsgegevens. */

const KNMI_URL = "https://www.daggegevens.knmi.nl/klimatologie/uurgegevens";
const PDOK_URL = "https://api.pdok.nl/bzk/locatieserver/search/v3_1/free";
const VARS = "T:RH:FH:DR:WW:N:SQ";
/** Lokale uren die per kraamdag worden ingevuld. */
export const WEATHER_HOURS = Array.from({ length: 13 }, (_, i) => 7 + i); // 07:00 t/m 19:00
const RETRY_MS = 3 * 3_600_000;
const TIMEOUT_MS = 8_000;
const MAX_STATION_KM = 40;

export interface WeatherConfig {
  /** Zelf ingevuld adres; leeg = het adres van de website. */
  address: string | null;
  location?: { query: string; label: string; lat: number; lon: number };
  stations?: { code: number; name: string; distanceKm: number }[];
  checkedAt?: string;
  message?: string;
}

const key = (eventId: string) => `forecast_weather:${eventId}`;
const pastKey = (eventId: string) => `forecast_weather_past:${eventId}`;

export async function getWeatherConfig(event: Pick<Event, "id" | "organizationId">): Promise<WeatherConfig> {
  const raw = await getSetting(event.organizationId, key(event.id));
  if (!raw) return { address: null };
  try {
    const parsed = JSON.parse(raw) as WeatherConfig;
    return { ...parsed, address: parsed.address ?? null };
  } catch {
    return { address: null };
  }
}

async function saveWeatherConfig(event: Pick<Event, "id" | "organizationId">, cfg: WeatherConfig) {
  await setSetting(event.organizationId, key(event.id), JSON.stringify(cfg));
}

export async function setWeatherAddress(event: Pick<Event, "id" | "organizationId">, address: string | null) {
  const cfg = await getWeatherConfig(event);
  await saveWeatherConfig(event, { address: address?.trim() || null });
  if ((cfg.address ?? null) !== (address?.trim() || null)) {
    await setSetting(event.organizationId, pastKey(event.id), "{}");
  }
}

/** Het adres van de verkooplocatie: zelf ingevuld, anders uit de website (blok "Waar en wanneer"), anders de
 * locatienaam van het evenement. */
export async function weatherAddress(event: Pick<Event, "id" | "venue">, cfg: WeatherConfig): Promise<string | null> {
  if (cfg.address) return cfg.address;
  const pages = await prisma.eventPage.findMany({
    where: { eventId: event.id },
    select: { publishedData: true },
    orderBy: { createdAt: "asc" },
  });
  for (const p of pages) {
    const found = findAddressInPage(p.publishedData);
    if (found) return found;
  }
  return event.venue?.trim() || null;
}

async function getJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`${new URL(url).host}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function knmiPost(body: Record<string, string>): Promise<Response> {
  const res = await fetch(KNMI_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`KNMI: HTTP ${res.status}`);
  return res;
}

/** Zorgt voor coördinaten en de dichtstbijzijnde stations; alleen opnieuw opzoeken als het adres verandert. */
async function resolveLocation(event: Pick<Event, "id" | "venue">, cfg: WeatherConfig): Promise<WeatherConfig> {
  const query = await weatherAddress(event, cfg);
  if (!query) throw new Error("Geen adres van de verkooplocatie gevonden. Vul het adres in bij het weer.");
  let next = cfg;
  if (cfg.location?.query !== query) {
    const data = await getJson<{ response: { docs: { weergavenaam: string; centroide_ll: string }[] } }>(
      `${PDOK_URL}?${new URLSearchParams({ q: query, rows: "1", fl: "weergavenaam,centroide_ll" })}`,
    );
    const doc = data.response.docs[0];
    const m = doc && /POINT\((-?[\d.]+) (-?[\d.]+)\)/.exec(doc.centroide_ll);
    if (!doc || !m) throw new Error(`Adres "${query}" niet gevonden.`);
    next = { ...cfg, location: { query, label: doc.weergavenaam, lon: Number(m[1]), lat: Number(m[2]) }, stations: [] };
  }
  if (!next.stations?.length) {
    // De stationslijst staat in de kop van elk tekstantwoord van KNMI.
    const text = await (await knmiPost({ start: "2024010101", end: "2024010101", vars: "T", stns: "ALL" })).text();
    const near = nearestStations(next.location!, parseKnmiStations(text)).filter((s) => s.distanceKm <= MAX_STATION_KM);
    if (near.length === 0) throw new Error("Geen KNMI-station in de buurt van de verkooplocatie.");
    next = { ...next, stations: near.slice(0, 4).map(({ code, name, distanceKm }) => ({ code, name, distanceKm })) };
  }
  return next;
}

export interface MeasuredHour {
  hourStart: Date;
  temperatureC: number | null;
  precipitationMm: number | null;
  precipitation: PrecipitationKind | null;
  windBft: number | null;
  sunshineMin: number | null;
  cloudOctas: number | null;
  source: string;
}

/** Gemeten uurwaarden; per uur het dichtstbijzijnde station dat een temperatuur heeft. */
async function fetchMeasured(cfg: WeatherConfig, from: Date, to: Date): Promise<Map<number, MeasuredHour>> {
  const stations = cfg.stations ?? [];
  const range = knmiRange(from, to);
  const rows = (await (
    await knmiPost({ ...range, vars: VARS, stns: stations.map((s) => s.code).join(":"), fmt: "json" })
  ).json()) as KnmiHourRow[];
  const out = new Map<number, MeasuredHour>();
  for (const station of stations) {
    for (const row of rows.filter((r) => r.station_code === station.code && r.T !== null && r.T !== undefined)) {
      const w = mapKnmiRow(row);
      const t = w.hourStart.getTime();
      if (!out.has(t)) out.set(t, { ...w, source: `KNMI ${station.code} ${station.name}` });
    }
  }
  return out;
}

function localHour(date: string, hour: number): Date {
  return parseAmsterdamDatetimeLocal(`${date}T${String(hour).padStart(2, "0")}:00`);
}

export interface WeatherFillResult {
  filled: number;
  message: string;
}

/** Vult het gemeten weer in voor de kraamdagen (alleen uren die voorbij zijn). Handmatige waarden blijven staan;
 * eerder automatisch ingevulde waarden worden bijgewerkt. Zonder `force` hooguit eens per drie uur. */
export async function fillEventWeather(
  event: Pick<Event, "id" | "organizationId" | "venue" | "startsAt" | "onlineOrdersCloseAt">,
  opts: { force?: boolean; now?: Date } = {},
): Promise<WeatherFillResult | null> {
  const now = opts.now ?? new Date();
  let cfg = await getWeatherConfig(event);
  const settings = await loadForecastSettings(event);
  const wanted = settings.stallDays.flatMap((d) => WEATHER_HOURS.map((h) => localHour(d.date, h)));
  const ended = wanted.filter((h) => h.getTime() + 3_600_000 <= now.getTime());
  if (ended.length === 0) return opts.force ? { filled: 0, message: "De kraamdagen zijn nog niet geweest." } : null;

  const existing = await prisma.weatherObservation.findMany({ where: { eventId: event.id, hourStart: { in: ended } } });
  const byTime = new Map(existing.map((w) => [w.hourStart.getTime(), w]));
  const missing = ended.filter((h) => {
    const w = byTime.get(h.getTime());
    return !w || w.temperatureC === null || w.precipitationMm === null;
  });
  if (!opts.force) {
    if (missing.length === 0) return null;
    if (cfg.checkedAt && now.getTime() - Date.parse(cfg.checkedAt) < RETRY_MS) return null;
  }

  try {
    cfg = await resolveLocation(event, cfg);
    const measured = await fetchMeasured(cfg, ended[0]!, ended[ended.length - 1]!);
    let filled = 0;
    for (const hourStart of ended) {
      const m = measured.get(hourStart.getTime());
      if (!m) continue;
      const row = byTime.get(hourStart.getTime());
      const auto = !row || (row.source ?? "").startsWith("KNMI");
      // Handmatig ingevuld: alleen lege velden aanvullen.
      const pick = <T>(current: T | null | undefined, value: T | null) =>
        auto ? value : current === null || current === undefined ? value : current;
      const data = {
        temperatureC: pick(row?.temperatureC, m.temperatureC),
        precipitation: pick(row?.precipitation, m.precipitation),
        windBft: pick(row?.windBft, m.windBft),
        precipitationMm: m.precipitationMm,
        sunshineMin: m.sunshineMin,
        cloudOctas: m.cloudOctas,
        source: auto ? m.source : (row?.source ?? null),
      };
      await prisma.weatherObservation.upsert({
        where: { eventId_hourStart: { eventId: event.id, hourStart } },
        create: { eventId: event.id, hourStart, ...data },
        update: data,
      });
      filled++;
    }
    const station = cfg.stations?.[0];
    const message =
      filled > 0
        ? `${filled} uur ingevuld met metingen van KNMI-station ${station?.name} (${station?.distanceKm} km).`
        : "KNMI heeft nog geen metingen voor deze uren; die komen ongeveer twee dagen later beschikbaar.";
    await saveWeatherConfig(event, { ...cfg, checkedAt: now.toISOString(), message });
    return { filled, message };
  } catch (err) {
    const message = `Weer ophalen mislukt: ${err instanceof Error ? err.message : String(err)}`;
    await saveWeatherConfig(event, { ...cfg, checkedAt: now.toISOString(), message });
    return { filled: 0, message };
  }
}

export interface PastWeatherDay {
  date: string;
  hours: (Omit<MeasuredHour, "hourStart"> & { hour: number })[];
}

/** Gemeten weer op dezelfde kalenderdagen in eerdere jaren (bewaard; verleden verandert niet). */
export async function pastYearsWeather(
  event: Pick<Event, "id" | "organizationId" | "venue" | "startsAt" | "onlineOrdersCloseAt">,
  years = 3,
): Promise<{ year: number; days: PastWeatherDay[] }[]> {
  const settings = await loadForecastSettings(event);
  let cache: Record<string, PastWeatherDay> = {};
  try {
    cache = JSON.parse((await getSetting(event.organizationId, pastKey(event.id))) ?? "{}");
  } catch {
    cache = {};
  }
  const result: { year: number; days: PastWeatherDay[] }[] = [];
  let cfg: WeatherConfig | null = null;
  let changed = false;
  try {
    const current = await getWeatherConfig(event);
    const query = await weatherAddress(event, current);
    if (current.location?.query !== query || !current.stations?.length) cfg = await resolveLocation(event, current);
  } catch {
    // Locatie niet te vinden: de tabel blijft leeg, de pagina werkt gewoon.
  }
  const baseYear = Number(settings.stallDays[0].date.slice(0, 4));
  for (let k = 1; k <= years; k++) {
    const year = baseYear - k;
    const days: PastWeatherDay[] = [];
    for (const d of settings.stallDays) {
      const date = `${year}${d.date.slice(4)}`;
      let day = cache[date];
      if (!day) {
        try {
          cfg ??= await resolveLocation(event, await getWeatherConfig(event));
          const hours = WEATHER_HOURS.map((h) => ({ h, start: localHour(date, h) }));
          const measured = await fetchMeasured(cfg, hours[0]!.start, hours[hours.length - 1]!.start);
          day = {
            date,
            hours: hours.flatMap(({ h, start }) => {
              const m = measured.get(start.getTime());
              if (!m) return [];
              const { hourStart: _drop, ...rest } = m;
              return [{ hour: h, ...rest }];
            }),
          };
          if (day.hours.length > 0) {
            cache[date] = day;
            changed = true;
          }
        } catch {
          day = { date, hours: [] };
        }
      }
      days.push(day);
    }
    result.push({ year, days });
  }
  if (changed) await setSetting(event.organizationId, pastKey(event.id), JSON.stringify(cache));
  // Gevonden locatie en stations onthouden (dan hoeft het niet opnieuw en staat het op de pagina).
  if (cfg) {
    const current = await getWeatherConfig(event);
    if (current.location?.query !== cfg.location?.query || !current.stations?.length) {
      await saveWeatherConfig(event, { ...current, location: cfg.location, stations: cfg.stations });
    }
  }
  return result;
}
