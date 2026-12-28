import "server-only";
import type { Event } from "@lions/db";
import { prisma } from "../db";
import { getWeatherConfig, weatherAddress } from "../forecast/weather-service";
import { shortOrderNumber } from "../orders/pickup";
import { planRoute, type GeoPoint, type PlannedRoute, type RouteMode } from "./route";

/* Gegevens voor de afdrukpagina's (admin → Afdrukken): bezorgroute, pakbonnen en etiketten. Adressen worden
 * omgezet naar coördinaten via PDOK (Kadaster, alleen postcode + huisnummer, geen namen), met cache. */

const PDOK_URL = "https://api.pdok.nl/bzk/locatieserver/search/v3_1/free";
const TIMEOUT_MS = 8000;

export interface PrintOrder {
  id: string;
  number: string;
  buyerName: string;
  buyerPhone: string | null;
  buyerEmail: string;
  isDelivery: boolean;
  /** Bezorgadres: straat + nummer, postcode + plaats. */
  addressLines: string[];
  postcode: string | null;
  houseNumber: string | null;
  houseNumberAddition: string | null;
  items: { name: string; quantity: number }[];
  units: number;
  createdAt: Date;
  /** Afgehaald / bezorgd. */
  doneAt: Date | null;
}

export type PrintFilter = "all" | "pickup" | "delivery";

/** Betaalde, actieve bestellingen van het evenement met hun producten (zonder donaties). */
export async function loadPrintOrders(
  eventId: string,
  options: { filter: PrintFilter; includeDone: boolean },
): Promise<PrintOrder[]> {
  const orders = await prisma.order.findMany({
    where: {
      eventId,
      status: "PAID",
      isVisible: true,
      ...(options.filter === "pickup"
        ? { isDelivery: false }
        : options.filter === "delivery"
          ? { isDelivery: true }
          : {}),
      ...(options.includeDone ? {} : { pickedUpAt: null }),
    },
    orderBy: { buyerName: "asc" },
    select: {
      id: true,
      buyerName: true,
      buyerPhone: true,
      buyerEmail: true,
      isDelivery: true,
      deliveryStreet: true,
      deliveryHouseNumber: true,
      deliveryHouseNumberAddition: true,
      deliveryPostcode: true,
      deliveryCity: true,
      pickedUpAt: true,
      createdAt: true,
      items: { select: { quantity: true, product: { select: { id: true, name: true, kind: true } } } },
    },
  });
  return orders
    .map((o) => {
      const byProduct = new Map<string, { name: string; quantity: number }>();
      for (const i of o.items) {
        if (i.product.kind === "DONATION" || i.product.kind === "TICKET") continue;
        const row = byProduct.get(i.product.id) ?? { name: i.product.name, quantity: 0 };
        row.quantity += i.quantity;
        byProduct.set(i.product.id, row);
      }
      const items = [...byProduct.values()].sort((a, b) => a.name.localeCompare(b.name, "nl"));
      const number = [o.deliveryHouseNumber, o.deliveryHouseNumberAddition].filter(Boolean).join(" ");
      return {
        id: o.id,
        number: shortOrderNumber(o.id),
        buyerName: o.buyerName,
        buyerPhone: o.buyerPhone,
        buyerEmail: o.buyerEmail,
        isDelivery: o.isDelivery,
        addressLines: o.isDelivery
          ? [
              [o.deliveryStreet, number].filter(Boolean).join(" "),
              [o.deliveryPostcode, o.deliveryCity].filter(Boolean).join(" "),
            ].filter(Boolean)
          : [],
        postcode: o.deliveryPostcode,
        houseNumber: o.deliveryHouseNumber,
        houseNumberAddition: o.deliveryHouseNumberAddition,
        items,
        units: items.reduce((a, i) => a + i.quantity, 0),
        createdAt: o.createdAt,
        doneAt: o.pickedUpAt,
      };
    })
    .filter((o) => o.items.length > 0);
}

interface PdokDoc {
  weergavenaam: string;
  centroide_ll: string;
  huis_nlt?: string;
}

async function pdok(params: URLSearchParams): Promise<PdokDoc[]> {
  // force-cache: een adres verandert niet; elk adres wordt zo maar één keer opgezocht.
  const res = await fetch(`${PDOK_URL}?${params}`, { cache: "force-cache", signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`PDOK: HTTP ${res.status}`);
  return ((await res.json()) as { response: { docs: PdokDoc[] } }).response.docs;
}

function pointOf(doc: PdokDoc | undefined): GeoPoint | null {
  const m = doc && /POINT\((-?[\d.]+) (-?[\d.]+)\)/.exec(doc.centroide_ll);
  return m ? { lon: Number(m[1]), lat: Number(m[2]) } : null;
}

/** Coördinaten van een Nederlands adres (postcode + huisnummer + toevoeging); null = niet gevonden. */
export async function geocodeAddress(postcode: string, houseNumber: string, addition?: string | null) {
  const pc = postcode.replace(/\s+/g, "").toUpperCase();
  const nr = /^\d+/.exec(houseNumber.trim())?.[0];
  if (!/^\d{4}[A-Z]{2}$/.test(pc) || !nr) return null;
  const params = new URLSearchParams({ q: `${pc} ${nr}`, rows: "20", fl: "weergavenaam,centroide_ll,huis_nlt" });
  params.append("fq", "type:adres");
  params.append("fq", `postcode:${pc}`);
  params.append("fq", `huisnummer:${nr}`);
  const docs = await pdok(params);
  const wanted = `${nr}${(addition ?? houseNumber.trim().slice(nr.length)).replace(/[\s-]/g, "")}`.toLowerCase();
  const exact = docs.find((d) => (d.huis_nlt ?? "").replace(/[\s-]/g, "").toLowerCase() === wanted);
  return pointOf(exact ?? docs[0]);
}

/** Startpunt van de route: de verkooplocatie (zelfde adres als bij het weer: ingesteld of van de website). */
export async function routeStart(event: Pick<Event, "id" | "organizationId" | "venue">) {
  const cfg = await getWeatherConfig(event);
  const address = await weatherAddress(event, cfg);
  if (!address) return null;
  if (cfg.location && cfg.location.query === address) {
    return { label: cfg.location.label, point: { lat: cfg.location.lat, lon: cfg.location.lon } };
  }
  const docs = await pdok(new URLSearchParams({ q: address, rows: "1", fl: "weergavenaam,centroide_ll" }));
  const point = pointOf(docs[0]);
  return point ? { label: docs[0].weergavenaam, point } : null;
}

export interface DeliveryRoute {
  start: { label: string; point: GeoPoint } | null;
  route: PlannedRoute<PrintOrder> | null;
  /** Stopnummer per bestelling. */
  stopOf: Map<string, number>;
  error: string | null;
}

/** Route langs de bezorgadressen van deze bestellingen (afhaalbestellingen tellen niet mee). */
export async function buildDeliveryRoute(
  event: Pick<Event, "id" | "organizationId" | "venue">,
  orders: PrintOrder[],
  mode: RouteMode,
): Promise<DeliveryRoute> {
  const deliveries = orders.filter((o) => o.isDelivery);
  try {
    const start = await routeStart(event);
    if (!start) {
      return { start: null, route: null, stopOf: new Map(), error: "Geen adres van de verkooplocatie gevonden." };
    }
    // Met een paar tegelijk opzoeken (vriendelijk voor PDOK, en snel genoeg).
    const points: (GeoPoint | null)[] = new Array(deliveries.length).fill(null);
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(5, deliveries.length) }, async () => {
        while (next < deliveries.length) {
          const i = next++;
          const o = deliveries[i];
          points[i] =
            o.postcode && o.houseNumber
              ? await geocodeAddress(o.postcode, o.houseNumber, o.houseNumberAddition).catch(() => null)
              : null;
        }
      }),
    );
    const route = planRoute(
      start.point,
      deliveries.map((o, i) => ({ item: o, point: points[i] })),
      mode,
    );
    return { start, route, stopOf: new Map(route.stops.map((s) => [s.item.id, s.stop])), error: null };
  } catch (err) {
    return {
      start: null,
      route: null,
      stopOf: new Map(),
      error: `Route berekenen mislukt: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
