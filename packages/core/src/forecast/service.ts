import "server-only";
import { Client } from "@upstash/qstash";
import type { Event, Prisma, UserRole } from "@lions/db";
import { prisma } from "../db";
import { getSetting, setSetting } from "../settings/settings";
import { collectActuals, hourlySales, webCurveFromOrders, type OrderLike, type StallSaleLike } from "./data";
import { computeForecast, placedFromMoments } from "./model";
import { serializeForecast, type SnapshotJson } from "./snapshot";
import { defaultForecastSettings, normalizeForecastSettings, type ForecastSettings } from "./settings";
import type { ReferenceData } from "./reference";
import { buildLiveTimeline, type YearTimeline } from "./timeline";

const ROLES_SETTING = "forecast_roles";
const ALL_ROLES: UserRole[] = ["ADMIN", "FINANCE", "EDITOR", "DOOR_STAFF"];

/** Wie de pagina "Voorspelling & bakkersbestelling" mag gebruiken (instelbaar; standaard alleen beheerders).
 * ADMIN heeft altijd toegang. */
export async function getForecastRoles(organizationId: string): Promise<UserRole[]> {
  const raw = await getSetting(organizationId, ROLES_SETTING);
  let roles: UserRole[] = ["ADMIN"];
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) roles = parsed.filter((r): r is UserRole => ALL_ROLES.includes(r as UserRole));
    } catch {
      // ongeldige waarde: standaard
    }
  }
  return roles.includes("ADMIN") ? roles : ["ADMIN", ...roles];
}

export async function setForecastRoles(organizationId: string, roles: UserRole[]): Promise<void> {
  const clean = [...new Set<UserRole>(["ADMIN", ...roles.filter((r) => ALL_ROLES.includes(r))])];
  await setSetting(organizationId, ROLES_SETTING, JSON.stringify(clean));
}

/** Producten die in de voorspelling meedoen: alles behalve donaties, in een vaste volgorde. */
export async function forecastProducts(eventId: string) {
  return prisma.product.findMany({
    where: { eventId, kind: { not: "DONATION" } },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true },
  });
}

export async function loadForecastSettings(
  event: Pick<Event, "id" | "startsAt" | "onlineOrdersCloseAt">,
): Promise<ForecastSettings> {
  const [products, config] = await Promise.all([
    forecastProducts(event.id),
    prisma.forecastConfig.findUnique({ where: { eventId: event.id } }),
  ]);
  return normalizeForecastSettings(config?.settings, defaultForecastSettings(event, products));
}

export async function saveForecastSettings(
  eventId: string,
  settings: ForecastSettings,
  userId: string | null,
): Promise<void> {
  const json = settings as unknown as Prisma.InputJsonValue;
  await prisma.forecastConfig.upsert({
    where: { eventId },
    create: { eventId, settings: json, updatedBy: userId },
    update: { settings: json, updatedBy: userId },
  });
}

async function loadSales(eventId: string): Promise<{ orders: OrderLike[]; sales: StallSaleLike[] }> {
  const [orders, sales] = await Promise.all([
    prisma.order.findMany({
      where: { eventId },
      select: {
        status: true,
        isVisible: true,
        createdAt: true,
        items: { select: { productId: true, quantity: true } },
      },
    }),
    prisma.stallSale.findMany({
      where: { eventId },
      select: { soldAt: true, voidedAt: true, isVisible: true, items: { select: { productId: true, quantity: true } } },
    }),
  ]);
  return { orders, sales };
}

/** Alles voor de pagina: instellingen, werkelijke cijfers, al besteld en de voorspelling (live of per `asOf`). */
export async function loadForecastState(event: Event, asOf?: Date) {
  const now = asOf ?? new Date();
  const [settings, { orders, sales }, moments] = await Promise.all([
    loadForecastSettings(event),
    loadSales(event.id),
    prisma.forecastOrderMoment.findMany({ where: { eventId: event.id }, orderBy: { scheduledAt: "asc" } }),
  ]);
  const actuals = collectActuals(settings, orders, sales, asOf);
  // Al besteld: alleen wat vóór het peilmoment als besteld is gemarkeerd.
  const placed = placedFromMoments(moments.filter((m) => !asOf || (m.orderedAt && m.orderedAt <= asOf)));
  const result = computeForecast({ now, settings, actuals, placed });
  const snapshot = serializeForecast({ asOf: now, settings, actuals, placed, result });
  return { settings, actuals, placed, result, snapshot, moments, orders, sales };
}

/** Legt een momentopname vast (handmatig of bij een bestelmoment). */
export async function takeForecastSnapshot(params: {
  event: Event;
  asOf?: Date;
  momentId?: string | null;
  createdBy?: string | null;
}): Promise<string> {
  const state = await loadForecastState(params.event, params.asOf);
  const row = await prisma.forecastSnapshot.create({
    data: {
      eventId: params.event.id,
      momentId: params.momentId ?? null,
      asOf: params.asOf ?? new Date(),
      data: state.snapshot as unknown as Prisma.InputJsonValue,
      createdBy: params.createdBy ?? null,
    },
  });
  return row.id;
}

/** Automatische momentopname van een bestelmoment, precies één keer (claim op snapshotTakenAt). De cijfers
 * worden teruggerekend naar het geplande tijdstip, ook als dit pas later draait (vangnet bij openen admin). */
export async function takeMomentSnapshot(momentId: string): Promise<boolean> {
  const now = new Date();
  const moment = await prisma.forecastOrderMoment.findUnique({ where: { id: momentId }, include: { event: true } });
  if (!moment || moment.snapshotTakenAt || moment.scheduledAt.getTime() > now.getTime() + 60_000) return false;
  const claimed = await prisma.forecastOrderMoment.updateMany({
    where: { id: momentId, snapshotTakenAt: null },
    data: { snapshotTakenAt: now },
  });
  if (claimed.count === 0) return false;
  try {
    const asOf = moment.scheduledAt < now ? moment.scheduledAt : now;
    await takeForecastSnapshot({ event: moment.event, asOf, momentId });
    return true;
  } catch (err) {
    await prisma.forecastOrderMoment.update({ where: { id: momentId }, data: { snapshotTakenAt: null } });
    throw err;
  }
}

/** Vangnet: neemt alle verlopen momentopnames die nog niet gemaakt zijn (bij het openen van de admin). */
export async function takeDueMomentSnapshots(organizationId: string): Promise<void> {
  const due = await prisma.forecastOrderMoment.findMany({
    where: { snapshotTakenAt: null, scheduledAt: { lte: new Date() }, event: { organizationId } },
    select: { id: true },
    take: 10,
  });
  for (const m of due) {
    try {
      await takeMomentSnapshot(m.id);
    } catch (err) {
      console.error("Momentopname mislukt", m.id, err);
    }
  }
}

/** Plant via QStash een aanroep op het tijdstip van het bestelmoment. Zonder QStash-sleutels gebeurt het
 * vangnet bij het eerstvolgende openen van de admin. */
export async function scheduleMomentSnapshot(momentId: string, at: Date, callbackUrl: string): Promise<void> {
  if (!process.env.QSTASH_TOKEN) return;
  try {
    const client = new Client({ token: process.env.QSTASH_TOKEN, baseUrl: process.env.QSTASH_URL });
    await client.publishJSON({
      url: callbackUrl,
      body: { momentId },
      notBefore: Math.max(Math.floor(Date.now() / 1000), Math.ceil(at.getTime() / 1000)),
    });
  } catch (err) {
    console.error("Momentopname inplannen mislukt", momentId, err);
  }
}

/** Nog niet weggeklikte meldingen van automatische momentopnames. */
export async function listUnseenMomentSnapshots(organizationId: string) {
  return prisma.forecastSnapshot.findMany({
    where: { seenAt: null, momentId: { not: null }, event: { organizationId } },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: {
      id: true,
      asOf: true,
      eventId: true,
      moment: { select: { delivery: true, isFinal: true, note: true } },
    },
  });
}

export function snapshotData(row: { data: Prisma.JsonValue }): SnapshotJson {
  return row.data as unknown as SnapshotJson;
}

/** Bewaart dit jaar als referentie voor volgend jaar: totalen, verkoop per uur, verloop webverkoop,
 * uitverkochttijden en weer. */
export async function saveForecastReference(event: Event, label: string, userId: string | null): Promise<string> {
  const state = await loadForecastState(event);
  const weather = await prisma.weatherObservation.findMany({
    where: { eventId: event.id },
    orderBy: { hourStart: "asc" },
  });
  const productIds = state.settings.products.map((p) => p.productId);
  const data: ReferenceData = {
    version: 1,
    eventName: event.name,
    webCloseAt: state.settings.webCloseAt,
    stallDays: state.settings.stallDays,
    products: state.settings.products.map((p) => ({
      productId: p.productId,
      label: p.label,
      web: state.actuals[p.productId]?.web ?? 0,
      stall1: state.actuals[p.productId]?.stall1 ?? 0,
      stall2: state.actuals[p.productId]?.stall2 ?? 0,
      soldOut: state.settings.stallStatus[p.productId] ?? {},
    })),
    webCurve: webCurveFromOrders(state.orders, new Date(state.settings.webCloseAt), productIds),
    timeline: await loadLiveTimeline(event),
    hourly: hourlySales(state.orders, state.sales),
    weather: weather.map((w) => ({
      hourStart: w.hourStart.toISOString(),
      temperatureC: w.temperatureC,
      precipitation: w.precipitation,
      windBft: w.windBft,
      precipitationMm: w.precipitationMm,
      sunshineMin: w.sunshineMin,
      source: w.source,
      note: w.note,
    })),
  };
  const row = await prisma.forecastReference.create({
    data: {
      organizationId: event.organizationId,
      eventId: event.id,
      label,
      data: data as unknown as Prisma.InputJsonValue,
      createdBy: userId,
    },
  });
  return row.id;
}

// ── Jaarvergelijking (dashboard) ───────────────────────────────────────────────────────────────

const SEASON_DAYS = 120;

/** Verloop van dit seizoen uit de database (bestellingen en kraamverkopen per uur). */
export async function loadLiveTimeline(
  event: Pick<Event, "id" | "startsAt" | "onlineOrdersCloseAt">,
): Promise<YearTimeline> {
  const settings = await loadForecastSettings(event);
  const closeAt = new Date(settings.webCloseAt);
  const from = new Date(closeAt.getTime() - SEASON_DAYS * 86_400_000);
  const itemSelect = { quantity: true, product: { select: { costPriceCents: true, kind: true } } } as const;
  const [orders, sales] = await Promise.all([
    prisma.order.findMany({
      where: { eventId: event.id, status: "PAID", isVisible: true, createdAt: { gte: from } },
      select: { status: true, isVisible: true, createdAt: true, totalCents: true, items: { select: itemSelect } },
    }),
    prisma.stallSale.findMany({
      where: { eventId: event.id, isVisible: true, voidedAt: null, soldAt: { gte: from } },
      select: { soldAt: true, voidedAt: true, isVisible: true, totalCents: true, items: { select: itemSelect } },
    }),
  ]);
  const mapItems = (items: { quantity: number; product: { costPriceCents: number | null; kind: string } }[]) =>
    items.map((i) => ({
      quantity: i.quantity,
      costCents: i.product.costPriceCents,
      isDonation: i.product.kind === "DONATION",
    }));
  return buildLiveTimeline({
    year: Number(settings.stallDays[0].date.slice(0, 4)),
    closeAt,
    from,
    orders: orders.map((o) => ({ ...o, items: mapItems(o.items) })),
    sales: sales.map((x) => ({ ...x, items: mapItems(x.items) })),
  });
}

/** Dit jaar (live) en eerdere jaren (uit de referenties), nieuwste eerst. Per jaar de laatst bewaarde
 * referentie. */
export async function loadYearTimelines(
  event: Event,
  previousYears = 2,
): Promise<{ current: YearTimeline; previous: YearTimeline[] }> {
  const [current, refs] = await Promise.all([
    loadLiveTimeline(event),
    prisma.forecastReference.findMany({
      where: { organizationId: event.organizationId },
      orderBy: { createdAt: "desc" },
      select: { data: true },
    }),
  ]);
  const byYear = new Map<number, YearTimeline>();
  for (const r of refs) {
    const t = (r.data as unknown as ReferenceData | null)?.timeline;
    if (!t || !Array.isArray(t.points) || t.year >= current.year || byYear.has(t.year)) continue;
    byYear.set(t.year, t);
  }
  const previous = [...byYear.values()].sort((a, b) => b.year - a.year).slice(0, previousYears);
  return { current, previous };
}

/** Bewaart na afloop van de kraamdagen dit jaar automatisch als referentie (eenmalig per jaar), zodat volgend
 * jaar vanzelf met dit jaar vergeleken kan worden. */
export async function ensureSeasonReference(event: Event, now = new Date()): Promise<string | null> {
  const settings = await loadForecastSettings(event);
  const lastClose = Date.parse(settings.stallDays[1].closeAt);
  if (!(now.getTime() > lastClose + 24 * 3_600_000)) return null;
  const year = Number(settings.stallDays[0].date.slice(0, 4));
  const refs = await prisma.forecastReference.findMany({
    where: { organizationId: event.organizationId, eventId: event.id },
    select: { data: true },
  });
  if (refs.some((r) => (r.data as unknown as ReferenceData | null)?.timeline?.year === year)) return null;
  return saveForecastReference(event, `${event.name} ${year} (automatisch)`, "automatisch");
}
