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

/** Per adres rekenen we deze "afstand" erbij voor het uitstappen en afgeven, zodat de chauffeurs niet alleen
 * evenveel kilometers maar ook ongeveer evenveel adressen krijgen (≈ 2–3 minuten per adres). */
export const STOP_EFFORT_KM = 1;
export const MAX_DRIVERS = 6;

export interface DriverRoutes<T> {
  /** Eén route per chauffeur (stops per chauffeur genummerd vanaf 1); lege chauffeurs vallen weg. */
  routes: PlannedRoute<T>[];
  unlocated: T[];
}

/** Meerdere chauffeurs: eerst één zo kort mogelijk rondje langs alle adressen, dat in aaneengesloten stukken
 * wordt geknipt (elk stuk is dan een eigen "wijk"). De knippen (en het beginpunt in het rondje) worden zo
 * gekozen dat de langste rit (rondje vanaf de start + STOP_EFFORT_KM per adres) zo kort mogelijk is; bij
 * gelijke stand telt de totale afstand. Daarna wordt elk stuk nog apart geoptimaliseerd met planRoute. */
export function planDriverRoutes<T>(
  start: GeoPoint,
  items: { item: T; point: GeoPoint | null }[],
  mode: RouteMode,
  drivers: number,
): DriverRoutes<T> {
  const located = items.filter((x): x is { item: T; point: GeoPoint } => x.point !== null);
  const unlocated = items.filter((x) => x.point === null).map((x) => x.item);
  const k = Math.max(1, Math.min(MAX_DRIVERS, Math.floor(drivers) || 1, located.length));
  if (k <= 1) {
    const r = planRoute(start, located, mode);
    return { routes: r.stops.length > 0 ? [r] : [], unlocated };
  }
  const tour = loopOrder(
    start,
    located.map((x) => x.point),
  );
  const n = tour.length;
  const pts = tour.map((i) => located[i].point);
  const rotations = n <= 150 ? n : 1;
  let best: { cuts: number[]; rot: number; max: number; sum: number } | null = null;
  for (let rot = 0; rot < rotations; rot++) {
    const seq = [...pts.slice(rot), ...pts.slice(0, rot)];
    // cost[i][j]: rit start → seq[i..j] → start, plus moeite per adres.
    const cost: number[][] = [];
    for (let i = 0; i < n; i++) {
      cost[i] = [];
      let along = 0;
      for (let j = i; j < n; j++) {
        if (j > i) along += distanceKm(seq[j - 1], seq[j]);
        cost[i][j] = distanceKm(start, seq[i]) + along + distanceKm(seq[j], start) + (j - i + 1) * STOP_EFFORT_KM;
      }
    }
    // dp[d][j]: beste (max, som) om seq[0..j-1] over d chauffeurs te verdelen.
    const dp: { max: number; sum: number; prev: number }[][] = Array.from({ length: k + 1 }, () =>
      new Array(n + 1).fill(null).map(() => ({ max: Infinity, sum: Infinity, prev: -1 })),
    );
    dp[0][0] = { max: 0, sum: 0, prev: -1 };
    for (let d = 1; d <= k; d++) {
      for (let j = d; j <= n - (k - d); j++) {
        for (let i = d - 1; i < j; i++) {
          const from = dp[d - 1][i];
          if (!Number.isFinite(from.max)) continue;
          const c = cost[i][j - 1];
          const max = Math.max(from.max, c);
          const sum = from.sum + c;
          const cur = dp[d][j];
          if (max < cur.max - 1e-9 || (Math.abs(max - cur.max) <= 1e-9 && sum < cur.sum - 1e-9)) {
            dp[d][j] = { max, sum, prev: i };
          }
        }
      }
    }
    const end = dp[k][n];
    if (!best || end.max < best.max - 1e-9 || (Math.abs(end.max - best.max) <= 1e-9 && end.sum < best.sum - 1e-9)) {
      const cuts: number[] = [];
      let j = n;
      for (let d = k; d >= 1; d--) {
        cuts.unshift(j);
        j = dp[d][j].prev;
      }
      best = { cuts, rot, max: end.max, sum: end.sum };
    }
  }
  const order = [...tour.slice(best!.rot), ...tour.slice(0, best!.rot)];
  const routes: PlannedRoute<T>[] = [];
  let from = 0;
  for (const to of best!.cuts) {
    routes.push(
      planRoute(
        start,
        order.slice(from, to).map((i) => located[i]),
        mode,
      ),
    );
    from = to;
  }
  return { routes: routes.filter((r) => r.stops.length > 0), unlocated };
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
