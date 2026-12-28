import "server-only";
import type { Event } from "@lions/db";
import { prisma } from "../db";
import { getSetting, setSetting } from "../settings/settings";
import { DEFAULT_PICKUP_SLOT_CONFIG, assignSlots, isDate, isTime, slotStarts, type PickupSlotConfig } from "./slots";

type EventRef = Pick<Event, "id" | "organizationId">;
const key = (eventId: string) => `pickup_slots:${eventId}`;

export async function loadPickupSlotConfig(event: EventRef): Promise<PickupSlotConfig> {
  const raw = await getSetting(event.organizationId, key(event.id));
  let v: Partial<PickupSlotConfig> = {};
  try {
    v = raw ? (JSON.parse(raw) as Partial<PickupSlotConfig>) : {};
  } catch {
    v = {};
  }
  const d = DEFAULT_PICKUP_SLOT_CONFIG;
  const int = (x: unknown, fallback: number) => (Number.isInteger(Number(x)) && Number(x) > 0 ? Number(x) : fallback);
  return {
    enabled: v.enabled === true,
    date: typeof v.date === "string" && isDate(v.date) ? v.date : d.date,
    start: typeof v.start === "string" && isTime(v.start) ? v.start : d.start,
    end: typeof v.end === "string" && isTime(v.end) ? v.end : d.end,
    minutes: int(v.minutes, d.minutes),
    capacity: int(v.capacity, d.capacity),
    laterFrom:
      typeof v.laterFrom === "string" && (v.laterFrom === "" || isTime(v.laterFrom)) ? v.laterFrom : d.laterFrom,
    laterSince: typeof v.laterSince === "string" ? v.laterSince : null,
  };
}

export async function savePickupSlotConfig(event: EventRef, config: PickupSlotConfig): Promise<void> {
  await setSetting(event.organizationId, key(event.id), JSON.stringify(config));
}

/** Betaalde, zichtbare afhaalbestellingen met minstens één product (geen alleen-donatie of tickets). */
const pickupOrderWhere = (eventId: string) => ({
  eventId,
  status: "PAID" as const,
  isVisible: true,
  isDelivery: false,
  items: { some: { product: { kind: { notIn: ["DONATION" as const, "TICKET" as const] } } } },
});

export interface PickupSlotState {
  config: PickupSlotConfig;
  slots: Date[];
  /** orderId → begin van het slot (alleen als de tijdslots aanstaan). */
  slotOf: Map<string, Date>;
}

/** Wijst ontbrekende slots toe (idempotent; bestaande blijven staan) en geeft de stand terug. */
export async function ensurePickupSlots(event: EventRef): Promise<PickupSlotState> {
  const config = await loadPickupSlotConfig(event);
  const slots = slotStarts(config);
  if (!config.enabled || slots.length === 0) return { config, slots, slotOf: new Map() };

  const [orders, assigned] = await Promise.all([
    prisma.order.findMany({ where: pickupOrderWhere(event.id), select: { id: true, createdAt: true } }),
    prisma.pickupSlotAssignment.findMany({ where: { eventId: event.id }, select: { orderId: true, slotStart: true } }),
  ]);
  const live = new Set(orders.map((o) => o.id));
  // Alleen slots van bestellingen die nog meetellen (geannuleerd/verborgen tellen niet mee).
  const existing = new Map(assigned.filter((a) => live.has(a.orderId)).map((a) => [a.orderId, a.slotStart.getTime()]));
  const fresh = assignSlots({ config, orders, existing });
  if (fresh.size > 0) {
    await prisma.pickupSlotAssignment.createMany({
      data: [...fresh].map(([orderId, slotStart]) => ({ orderId, eventId: event.id, slotStart, source: "auto" })),
      skipDuplicates: true,
    });
  }
  const slotOf = new Map<string, Date>([...existing].map(([id, t]) => [id, new Date(t)]));
  // Na een gelijktijdige toewijzing elders wint wat er in de database staat.
  if (fresh.size > 0) {
    const stored = await prisma.pickupSlotAssignment.findMany({
      where: { orderId: { in: [...fresh.keys()] } },
      select: { orderId: true, slotStart: true },
    });
    for (const s of stored) slotOf.set(s.orderId, s.slotStart);
  }
  return { config, slots, slotOf };
}

/** Slot van één bestelling (bv. voor de scanner); wijst zo nodig eerst toe. */
export async function pickupSlotForOrder(event: EventRef, orderId: string): Promise<Date | null> {
  const state = await ensurePickupSlots(event);
  return state.slotOf.get(orderId) ?? null;
}
