/* Afhaal-tijdslots (puur, getest in slots.test.ts). Een dag (bv. 31-12) van `start` tot `end` in
 * blokken van `minutes` minuten met elk `capacity` bestellingen. Bestellingen krijgen in volgorde
 * van bestellen het eerste slot met plek; wie bestelt na `laterSince` (het moment dat de regeling
 * inging) begint pas bij `laterFrom` (bv. 12:00). Is alles vol, dan het minst volle slot vanaf het
 * beginslot (de capaciteit is een richtlijn, geen harde grens). Eenmaal toegewezen blijft een slot staan. */
import { parseAmsterdamDatetimeLocal } from "../utils/datetime";

/** "order": slots automatisch in volgorde van bestellen; "customer": de klant kiest bij het afrekenen. */
export type PickupSlotMode = "order" | "customer";

export interface PickupSlotConfig {
  enabled: boolean;
  mode: PickupSlotMode;
  /** "2026-12-31" */
  date: string;
  /** "10:00" */
  start: string;
  /** "14:00" */
  end: string;
  minutes: number;
  capacity: number;
  /** Bestellingen na `laterSince` beginnen bij dit tijdstip, bv. "12:00"; leeg = gewoon het eerste vrije slot. */
  laterFrom: string;
  /** ISO-tijdstip waarop de regeling inging; null = alle bestellingen gelden als "bestaand". */
  laterSince: string | null;
}

export const DEFAULT_PICKUP_SLOT_CONFIG: PickupSlotConfig = {
  enabled: false,
  mode: "order",
  date: "",
  start: "10:00",
  end: "14:00",
  minutes: 30,
  capacity: 13,
  laterFrom: "12:00",
  laterSince: null,
};

export const isTime = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

const at = (date: string, time: string) => parseAmsterdamDatetimeLocal(`${date}T${time}`);

/** Begintijden van alle slots. */
export function slotStarts(config: PickupSlotConfig): Date[] {
  if (!isDate(config.date) || !isTime(config.start) || !isTime(config.end) || config.minutes < 5) return [];
  const first = at(config.date, config.start).getTime();
  const last = at(config.date, config.end).getTime();
  const out: Date[] = [];
  for (let t = first; t + config.minutes * 60_000 <= last; t += config.minutes * 60_000) out.push(new Date(t));
  return out;
}

const hm = (d: Date) =>
  d.toLocaleTimeString("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" });

/** "10:30–11:00" */
export function slotLabel(start: Date, minutes: number): string {
  return `${hm(start)}–${hm(new Date(start.getTime() + minutes * 60_000))}`;
}

export interface SlotOrder {
  id: string;
  createdAt: Date;
  buyerEmail?: string | null;
  buyerPhone?: string | null;
}

/** Herkenning van dezelfde koper: e-mailadres (hoofdletters maken niet uit) of telefoonnummer (06… = +316…). */
export function buyerKeys(o: { buyerEmail?: string | null; buyerPhone?: string | null }): string[] {
  const keys: string[] = [];
  const email = o.buyerEmail?.trim().toLowerCase();
  if (email) keys.push(`e:${email}`);
  const digits = (o.buyerPhone ?? "").replace(/[^\d+]/g, "").replace(/^(\+|00)31/, "0");
  if (digits.length >= 9) keys.push(`p:${digits}`);
  return keys;
}

/** Nieuwe toewijzingen voor bestellingen zonder slot. `existing`: orderId → slotStart (ms). Een extra bestelling
 * van dezelfde koper (zie buyerKeys) komt in hetzelfde slot als diens eerdere bestelling, ook als dat slot vol is. */
export function assignSlots(params: {
  config: PickupSlotConfig;
  orders: SlotOrder[];
  existing: Map<string, number>;
}): Map<string, Date> {
  const { config, existing } = params;
  const slots = slotStarts(config);
  const result = new Map<string, Date>();
  if (slots.length === 0) return result;
  const count = new Map<number, number>(slots.map((s) => [s.getTime(), 0]));
  for (const t of existing.values()) if (count.has(t)) count.set(t, (count.get(t) ?? 0) + 1);

  const laterIdx = (() => {
    // Kiest de klant zelf, dan krijgen bestellingen zonder keuze gewoon het eerste slot met plek.
    if (config.mode === "customer" || !isTime(config.laterFrom)) return 0;
    const t = at(config.date, config.laterFrom).getTime();
    const i = slots.findIndex((s) => s.getTime() >= t);
    return i < 0 ? slots.length - 1 : i;
  })();
  const laterSince = config.laterSince ? new Date(config.laterSince).getTime() : Infinity;

  const sorted = [...params.orders].sort(
    (a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id),
  );
  // Koper → slot van diens eerste bestelling met een slot.
  const buyerSlot = new Map<string, number>();
  const remember = (o: SlotOrder, t: number) => {
    for (const k of buyerKeys(o)) if (!buyerSlot.has(k)) buyerSlot.set(k, t);
  };
  for (const o of sorted) {
    const t = existing.get(o.id);
    if (t !== undefined && count.has(t)) remember(o, t);
  }

  const todo = sorted.filter((o) => !existing.has(o.id));
  for (const o of todo) {
    const same = buyerKeys(o)
      .map((k) => buyerSlot.get(k))
      .find((t) => t !== undefined);
    if (same !== undefined) {
      count.set(same, (count.get(same) ?? 0) + 1);
      result.set(o.id, new Date(same));
      remember(o, same);
      continue;
    }
    const from = o.createdAt.getTime() >= laterSince ? laterIdx : 0;
    const candidates = slots.slice(from);
    const free = candidates.find((s) => (count.get(s.getTime()) ?? 0) < config.capacity);
    const pick =
      free ??
      candidates.reduce((best, s) => ((count.get(s.getTime()) ?? 0) < (count.get(best.getTime()) ?? 0) ? s : best));
    count.set(pick.getTime(), (count.get(pick.getTime()) ?? 0) + 1);
    result.set(o.id, pick);
    remember(o, pick.getTime());
  }
  return result;
}

export interface SlotAvailability {
  /** ISO-tijdstip van het begin van het slot. */
  start: string;
  /** "10:30–11:00" */
  label: string;
  /** Nog vrije plekken (0 = vol). */
  remaining: number;
}

/** Slots die een klant bij het afrekenen nog kan kiezen: niet vol en nog niet afgelopen. `taken`: slotStart (ms) → aantal. */
/** Kiest de klant zelf een tijdslot bij het afrekenen? */
export const customerChoosesSlot = (config: PickupSlotConfig) => config.enabled && config.mode === "customer";

export function bookableSlots(
  config: PickupSlotConfig,
  taken: Map<number, number>,
  now: Date = new Date(),
): SlotAvailability[] {
  if (!customerChoosesSlot(config)) return [];
  return slotStarts(config)
    .filter((s) => s.getTime() + config.minutes * 60_000 > now.getTime())
    .map((s) => ({
      start: s.toISOString(),
      label: slotLabel(s, config.minutes),
      remaining: Math.max(0, config.capacity - (taken.get(s.getTime()) ?? 0)),
    }))
    .filter((s) => s.remaining > 0);
}
