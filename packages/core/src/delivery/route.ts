/* Bezorgroute: volgorde van de adressen vanaf de verkooplocatie. Puur (geen database, geen netwerk), getest in
 * route.test.ts. Afstanden zijn hemelsbreed; over de weg is het meestal zo'n 1,3 keer zo ver.
 *  - "loop": een rondje terug naar de start, zo kort mogelijk (dichtstbijzijnde buur, verbeterd met 2-opt).
 *  - "nearFar": van dichtbij naar ver weg (oplopend op afstand tot de start). */
import { distanceKm } from "../forecast/weather";

export interface GeoPoint {
  lat: number;
  lon: number;
}
export type RouteMode = "loop" | "nearFar";

export interface RouteStop<T> {
  item: T;
  point: GeoPoint;
  /** Volgnummer in de route (1, 2, …). */
  stop: number;
  /** Afstand vanaf het vorige adres (of de start), km. */
  legKm: number;
  /** Afstand tot de start, km. */
  fromStartKm: number;
}

export interface PlannedRoute<T> {
  stops: RouteStop<T>[];
  /** Adressen zonder coördinaten (niet gevonden): zelf inplannen. */
  unlocated: T[];
  /** Totaal langs alle adressen, km (bij "loop" inclusief de terugweg). */
  totalKm: number;
  /** Laatste adres terug naar de start, km. */
  returnKm: number;
}

function tourLength(start: GeoPoint, order: GeoPoint[], closed: boolean): number {
  let km = 0;
  let prev = start;
  for (const p of order) {
    km += distanceKm(prev, p);
    prev = p;
  }
  if (closed && order.length > 0) km += distanceKm(prev, start);
  return km;
}

/** Rondje: dichtstbijzijnde buur als begin, daarna 2-opt (stukken omdraaien zolang het korter wordt). */
function loopOrder(start: GeoPoint, points: GeoPoint[]): number[] {
  const left = new Set(points.map((_, i) => i));
  const order: number[] = [];
  let at = start;
  while (left.size > 0) {
    let best = -1;
    let bestKm = Infinity;
    for (const i of left) {
      const km = distanceKm(at, points[i]);
      if (km < bestKm - 1e-12 || (Math.abs(km - bestKm) <= 1e-12 && i < best)) {
        best = i;
        bestKm = km;
      }
    }
    order.push(best);
    left.delete(best);
    at = points[best];
  }
  // 2-opt op de gesloten tour start → order → start.
  const node = (k: number) => (k < 0 || k >= order.length ? start : points[order[k]]);
  let improved = true;
  for (let round = 0; improved && round < 50; round++) {
    improved = false;
    for (let i = 0; i < order.length - 1; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const a = node(i - 1);
        const b = node(i);
        const c = node(j);
        const d = node(j + 1);
        const delta = distanceKm(a, c) + distanceKm(b, d) - distanceKm(a, b) - distanceKm(c, d);
        if (delta < -1e-9) {
          order.splice(i, j - i + 1, ...order.slice(i, j + 1).reverse());
          improved = true;
        }
      }
    }
  }
  return order;
}

export function planRoute<T>(
  start: GeoPoint,
  items: { item: T; point: GeoPoint | null }[],
  mode: RouteMode,
): PlannedRoute<T> {
  const located = items.filter((x): x is { item: T; point: GeoPoint } => x.point !== null);
  const unlocated = items.filter((x) => x.point === null).map((x) => x.item);
  const points = located.map((x) => x.point);
  const order =
    mode === "loop"
      ? loopOrder(start, points)
      : points
          .map((p, i) => ({ i, km: distanceKm(start, p) }))
          .sort((a, b) => a.km - b.km || a.i - b.i)
          .map((x) => x.i);
  let prev = start;
  const stops = order.map((i, k) => {
    const point = points[i];
    const legKm = distanceKm(prev, point);
    prev = point;
    return { item: located[i].item, point, stop: k + 1, legKm, fromStartKm: distanceKm(start, point) };
  });
  const returnKm = stops.length > 0 ? distanceKm(prev, start) : 0;
  const open = tourLength(
    start,
    stops.map((s) => s.point),
    false,
  );
  return { stops, unlocated, totalKm: mode === "loop" ? open + returnKm : open, returnKm };
}

/** Google Maps-routelinks in stukken (Google neemt maximaal 9 tussenstops per link): elk stuk begint waar het
 * vorige eindigde. Met coördinaten, zodat er geen namen of adressen in de link staan. */
export function mapsRouteLinks(
  start: GeoPoint,
  stops: GeoPoint[],
  options: { returnToStart: boolean; perLink?: number },
): { from: number; to: number; url: string }[] {
  const perLink = options.perLink ?? 10;
  const ll = (p: GeoPoint) => `${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
  const route = options.returnToStart && stops.length > 0 ? [...stops, start] : stops;
  const links: { from: number; to: number; url: string }[] = [];
  for (let i = 0; i < route.length; i += perLink) {
    const part = route.slice(i, i + perLink);
    const origin = i === 0 ? start : route[i - 1];
    const params = new URLSearchParams({
      api: "1",
      origin: ll(origin),
      destination: ll(part[part.length - 1]),
      travelmode: "driving",
    });
    if (part.length > 1) params.set("waypoints", part.slice(0, -1).map(ll).join("|"));
    links.push({
      from: i + 1,
      to: Math.min(i + part.length, stops.length),
      url: `https://www.google.com/maps/dir/?${params.toString()}`,
    });
  }
  return links;
}
