import "server-only";
import { notFound } from "next/navigation";
import {
  boxContents,
  MAX_DRIVERS,
  prisma,
  scopeEventsForActor,
  type PrintFilter,
  type PrintOrder,
  type RouteMode,
} from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";

/** Afdrukken bevat namen, adressen en telefoonnummers: zelfde rollen als Bestellingen. */
export const PRINT_ROLES = ["ADMIN", "FINANCE"] as const;

export async function loadPrintEvent(eventId: string) {
  const actor = await requireStaffRole([...PRINT_ROLES]);
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) notFound();
  return event;
}

export type PrintSearch = Promise<Record<string, string | string[] | undefined>>;

export function readOptions(sp: Record<string, string | string[] | undefined>) {
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : sp[k]) as string | undefined;
  const filter: PrintFilter = one("filter") === "pickup" ? "pickup" : one("filter") === "delivery" ? "delivery" : "all";
  const mode: RouteMode = one("route") === "nearFar" ? "nearFar" : "loop";
  const includeDone = one("done") === "1";
  // Aantal chauffeurs (1–MAX_DRIVERS): ieder een eigen deel van de bezorgroute.
  const drivers = Math.min(MAX_DRIVERS, Math.max(1, Math.floor(Number(one("chauffeurs") ?? "1")) || 1));
  // Eén afhaal-tijdslot (bv. "10:30–11:00"); leeg = alle bestellingen.
  const slot = one("slot")?.trim() || null;
  return { filter, mode, includeDone, drivers, slot, one };
}

export const ROUTE_LABEL: Record<RouteMode, string> = {
  loop: "rondje, zo kort mogelijk (terug naar de start)",
  nearFar: "van dichtbij naar ver weg",
};

export const km = (n: number) =>
  `${n.toLocaleString("nl-NL", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} km`;

export const printedAt = () =>
  new Date().toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Amsterdam" });

/** Afhalen op naam; bezorgen in de volgorde van de route (niet gevonden adressen achteraan). */
export function sortForPacking(orders: PrintOrder[], stopOf: Map<string, number>): PrintOrder[] {
  // Afhalen op tijdslot (vroegste eerst), daarbinnen op naam.
  const pickup = orders
    .filter((o) => !o.isDelivery)
    .sort(
      (a, b) =>
        (a.slotStart?.getTime() ?? 9e15) - (b.slotStart?.getTime() ?? 9e15) ||
        a.buyerName.localeCompare(b.buyerName, "nl"),
    );
  const delivery = orders
    .filter((o) => o.isDelivery)
    .sort(
      (a, b) => (stopOf.get(a.id) ?? 1e9) - (stopOf.get(b.id) ?? 1e9) || a.buyerName.localeCompare(b.buyerName, "nl"),
    );
  return [...pickup, ...delivery];
}

/** Alleen de bestellingen van één afhaal-tijdslot (bezorgingen hebben geen slot en vallen dan weg). */
export function onlySlot(orders: PrintOrder[], slot: string | null): PrintOrder[] {
  return slot ? orders.filter((o) => o.slot === slot) : orders;
}

export function backHref(eventId: string) {
  return `/afdrukken?eventId=${eventId}`;
}

/** Etiketformaat van een rol (labelprinter), in mm. Standaard 102 × 38 mm. */
export function readRollSize(one: (k: string) => string | undefined) {
  const num = (k: string, fallback: number, min: number, max: number) => {
    const v = Number((one(k) ?? "").replace(",", "."));
    return Number.isFinite(v) && v > 0 ? Math.min(max, Math.max(min, Math.round(v * 10) / 10)) : fallback;
  };
  return { widthMm: num("w", 102, 20, 104), heightMm: num("h", 38, 15, 300) };
}

/** Eén etiket per doos: de bestelling, het doosnummer ("2/3") en wat er in die doos zit. */
export function boxLabels(orders: PrintOrder[]) {
  return orders.flatMap((o) =>
    o.boxes.map((b, i) => ({
      o,
      box: `${i + 1}/${o.boxes.length}`,
      isBag: b.kind === "bag",
      // Op een zak staat "ZAK" voor de inhoud, zodat het inpakteam meteen ziet wat het wordt.
      contents: `${b.kind === "bag" ? "ZAK · " : ""}${boxContents(b)}`,
      key: `${o.id}-${i}`,
    })),
  );
}
