import "server-only";
import type { Event } from "@lions/db";
import { prisma } from "../db";
import { getWeatherConfig, weatherAddress } from "../forecast/weather-service";
import { shortOrderNumber } from "../orders/pickup";
import { getSetting, setSetting } from "../settings/settings";
import { ensurePickupSlots } from "../pickup-slots/service";
import { slotLabel } from "../pickup-slots/slots";
import {
  DEFAULT_PACKING_OPTIONS,
  MIX_MODES,
  defaultPackingRule,
  packOrder,
  type Box,
  type MixMode,
  type PackingOptions,
  type PackingRule,
} from "./boxes";
import { planDriverRoutes, type GeoPoint, type PlannedRoute, type RouteMode } from "./route";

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
  items: { productId: string; name: string; quantity: number }[];
  units: number;
  /** Zakjes poedersuiker die erbij moeten (0 = geen). */
  powderedSugarBags: number;
  /** Indeling in dozen (zie boxes.ts). */
  boxes: Box[];
  /** Afhaal-tijdslot (admin → Tijdslots), bv. "10:30–11:00"; null = geen tijdslots of bezorging. */
  slot: string | null;
  slotStart: Date | null;
  createdAt: Date;
  /** Afgehaald / bezorgd. */
  doneAt: Date | null;
}

export type PrintFilter = "all" | "pickup" | "delivery";

/* Dozen: per product het maximum per doos en de groep, per evenement instelbaar (admin → Afdrukken). */
const packingKey = (eventId: string) => `print_packing:${eventId}`;

const packingOptionsKey = (eventId: string) => `print_packing_options:${eventId}`;

/** Zak-grens en mengen, per evenement (admin → Afdrukken → Dozen). */
export async function loadPackingOptions(event: Pick<Event, "id" | "organizationId">): Promise<PackingOptions> {
  const raw = await getSetting(event.organizationId, packingOptionsKey(event.id));
  let v: Partial<PackingOptions> = {};
  try {
    v = raw ? (JSON.parse(raw) as Partial<PackingOptions>) : {};
  } catch {
    v = {};
  }
  const bag = Number(v.bagBelow);
  return {
    bagBelow: Number.isInteger(bag) && bag >= 0 ? bag : DEFAULT_PACKING_OPTIONS.bagBelow,
    mix: MIX_MODES.some((m) => m.key === v.mix) ? (v.mix as MixMode) : DEFAULT_PACKING_OPTIONS.mix,
  };
}

export async function savePackingOptions(
  event: Pick<Event, "id" | "organizationId">,
  options: PackingOptions,
): Promise<void> {
  await setSetting(event.organizationId, packingOptionsKey(event.id), JSON.stringify(options));
}

export interface PackingProductRule extends PackingRule {
  productId: string;
  name: string;
}

/** Producten van het evenement (geen donaties of tickets) met hun dozenregel: opgeslagen, anders standaard. */
export async function loadPackingRules(event: Pick<Event, "id" | "organizationId">): Promise<PackingProductRule[]> {
  const [raw, products] = await Promise.all([
    getSetting(event.organizationId, packingKey(event.id)),
    prisma.product.findMany({
      where: { eventId: event.id, kind: { notIn: ["DONATION", "TICKET"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  let stored: Record<string, Partial<PackingRule>> = {};
  try {
    stored = raw ? (JSON.parse(raw) as Record<string, Partial<PackingRule>>) : {};
  } catch {
    stored = {};
  }
  return products.map((p) => {
    const d = defaultPackingRule(p.name);
    const s = stored[p.id] ?? {};
    const max = Number(s.maxPerBox);
    return {
      productId: p.id,
      name: p.name,
      maxPerBox: Number.isInteger(max) && max >= 1 ? max : d.maxPerBox,
      group: typeof s.group === "string" && s.group.trim() ? s.group.trim().toLowerCase() : d.group,
    };
  });
}

export async function savePackingRules(
  event: Pick<Event, "id" | "organizationId">,
  rules: { productId: string; maxPerBox: number; group: string }[],
): Promise<void> {
  const value = Object.fromEntries(
    rules.map((r) => [r.productId, { maxPerBox: r.maxPerBox, group: r.group.trim().toLowerCase() }]),
  );
  await setSetting(event.organizationId, packingKey(event.id), JSON.stringify(value));
}

/** Betaalde, actieve bestellingen van het evenement met hun producten (zonder donaties) en de dozenindeling. */
export async function loadPrintOrders(
  event: Pick<Event, "id" | "organizationId">,
  options: { filter: PrintFilter; includeDone: boolean },
): Promise<PrintOrder[]> {
  const eventId = event.id;
  const [ruleList, packingOptions, slotState] = await Promise.all([
    loadPackingRules(event),
    loadPackingOptions(event),
    ensurePickupSlots(event),
  ]);
  const rules = new Map(ruleList.map((r) => [r.productId, r]));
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
      powderedSugarBags: true,
      items: { select: { quantity: true, product: { select: { id: true, name: true, kind: true } } } },
    },
  });
  return orders
    .map((o) => {
      const byProduct = new Map<string, { productId: string; name: string; quantity: number }>();
      for (const i of o.items) {
        if (i.product.kind === "DONATION" || i.product.kind === "TICKET") continue;
        const row = byProduct.get(i.product.id) ?? { productId: i.product.id, name: i.product.name, quantity: 0 };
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
        powderedSugarBags: o.powderedSugarBags,
        boxes: packOrder(items, (i) => rules.get(i.productId) ?? defaultPackingRule(i.name), packingOptions),
        createdAt: o.createdAt,
        doneAt: o.pickedUpAt,
        ...(() => {
          const start = o.isDelivery ? undefined : slotState.slotOf.get(o.id);
          return start
            ? { slot: slotLabel(start, slotState.config.minutes), slotStart: start }
            : { slot: null, slotStart: null };
        })(),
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
  /** Eén route per chauffeur (bij 1 chauffeur precies één). */
  routes: PlannedRoute<PrintOrder>[];
  /** Adressen zonder coördinaten: zelf inplannen. */
  unlocated: PrintOrder[];
  /** Volgorde over alle chauffeurs heen (chauffeur 1 eerst), voor het sorteren van pakbonnen/etiketten. */
  stopOf: Map<string, number>;
  /** Tekst voor op het etiket: "stop 3" of bij meer chauffeurs "chauffeur 2 · stop 3". */
  stopLabel: Map<string, string>;
  error: string | null;
}

/** Route langs de bezorgadressen van deze bestellingen (afhaalbestellingen tellen niet mee). */
const emptyRoute: Omit<DeliveryRoute, "error"> = {
  start: null,
  routes: [],
  unlocated: [],
  stopOf: new Map(),
  stopLabel: new Map(),
};

export async function buildDeliveryRoute(
  event: Pick<Event, "id" | "organizationId" | "venue">,
  orders: PrintOrder[],
  mode: RouteMode,
  drivers = 1,
): Promise<DeliveryRoute> {
  const deliveries = orders.filter((o) => o.isDelivery);
  try {
    const start = await routeStart(event);
    if (!start) {
      return { ...emptyRoute, error: "Geen adres van de verkooplocatie gevonden." };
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
    const { routes, unlocated } = planDriverRoutes(
      start.point,
      deliveries.map((o, i) => ({ item: o, point: points[i] })),
      mode,
      drivers,
    );
    const stopOf = new Map<string, number>();
    const stopLabel = new Map<string, string>();
    let seq = 0;
    routes.forEach((r, d) => {
      for (const s of r.stops) {
        stopOf.set(s.item.id, ++seq);
        stopLabel.set(s.item.id, routes.length > 1 ? `chauffeur ${d + 1} · stop ${s.stop}` : `stop ${s.stop}`);
      }
    });
    return { start, routes, unlocated, stopOf, stopLabel, error: null };
  } catch (err) {
    return {
      ...emptyRoute,
      error: `Route berekenen mislukt: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
