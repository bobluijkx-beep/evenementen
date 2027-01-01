"use server";

import { revalidatePath } from "next/cache";
import {
  ensurePickupSlots,
  isDate,
  isTime,
  loadPickupSlotConfig,
  logAudit,
  prisma,
  savePickupSlotConfig,
  scopeEventsForActor,
  slotStarts,
} from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";

export interface SlotActionState {
  ok?: string;
  error?: string;
}

async function loadEvent(eventId: string) {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  return { actor, event };
}

export async function saveSlotConfigAction(_prev: SlotActionState, formData: FormData): Promise<SlotActionState> {
  const { actor, event } = await loadEvent(String(formData.get("eventId") ?? ""));
  if (!event) return { error: "Evenement niet gevonden." };
  const current = await loadPickupSlotConfig(event);
  const str = (k: string) => String(formData.get(k) ?? "").trim();
  const enabled = formData.get("enabled") === "1";
  const mode = formData.get("mode") === "customer" ? ("customer" as const) : ("order" as const);
  const date = str("date");
  const start = str("start");
  const end = str("end");
  const laterFrom = str("laterFrom");
  const minutes = Number(str("minutes"));
  const capacity = Number(str("capacity"));
  if (!isDate(date)) return { error: "Vul de afhaaldatum in." };
  if (!isTime(start) || !isTime(end) || start >= end) return { error: "Vul een geldige begin- en eindtijd in." };
  if (laterFrom && (!isTime(laterFrom) || laterFrom < start || laterFrom >= end)) {
    return { error: '"Nieuwe bestellingen vanaf" moet tussen de begin- en eindtijd liggen (of leeg).' };
  }
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 240) return { error: "Slotlengte: 5 tot 240 minuten." };
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 1000) return { error: "Capaciteit: 1 tot 1000." };
  const config = {
    enabled,
    mode,
    date,
    start,
    end,
    minutes,
    capacity,
    laterFrom,
    // Het moment dat de regeling ingaat: bestellingen daarna gelden als "nieuw".
    laterSince: current.laterSince ?? (enabled ? new Date().toISOString() : null),
  };
  if (enabled && slotStarts(config).length === 0) return { error: "Met deze tijden past er geen enkel slot." };
  await savePickupSlotConfig(event, config);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "pickup_slots_config_updated",
    entityType: "Event",
    entityId: event.id,
    metadata: { ...config },
  });
  revalidatePath("/tijdslots");
  return {
    ok: enabled ? "Opgeslagen. De bestellingen zijn over de tijdslots verdeeld." : "Opgeslagen (tijdslots uit).",
  };
}

/** Eén bestelling met de hand naar een ander slot (blijft daarna staan, ook bij opnieuw verdelen). */
export async function moveOrderSlotAction(formData: FormData): Promise<void> {
  const { actor, event } = await loadEvent(String(formData.get("eventId") ?? ""));
  if (!event) return;
  const orderId = String(formData.get("orderId") ?? "");
  const slotStart = new Date(String(formData.get("slotStart") ?? ""));
  const config = await loadPickupSlotConfig(event);
  if (!slotStarts(config).some((s) => s.getTime() === slotStart.getTime())) return;
  const order = await prisma.order.findFirst({ where: { id: orderId, eventId: event.id }, select: { id: true } });
  if (!order) return;
  await prisma.pickupSlotAssignment.upsert({
    where: { orderId },
    create: { orderId, eventId: event.id, slotStart, source: "manual" },
    update: { slotStart, source: "manual" },
  });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "pickup_slot_moved",
    entityType: "Order",
    entityId: orderId,
    metadata: { slotStart: slotStart.toISOString() },
  });
  revalidatePath("/tijdslots");
}

/** Automatische toewijzingen weggooien en opnieuw verdelen; met de hand verplaatste blijven staan. */
export async function redistributeAction(formData: FormData): Promise<void> {
  const { actor, event } = await loadEvent(String(formData.get("eventId") ?? ""));
  if (!event) return;
  const removed = await prisma.pickupSlotAssignment.deleteMany({ where: { eventId: event.id, source: "auto" } });
  await ensurePickupSlots(event);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "pickup_slots_redistributed",
    entityType: "Event",
    entityId: event.id,
    metadata: { removedAuto: removed.count },
  });
  revalidatePath("/tijdslots");
}
