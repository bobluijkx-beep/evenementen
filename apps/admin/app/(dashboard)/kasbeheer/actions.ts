"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clearCashEntries, logAudit, prisma, scopeEventsForActor } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";

/** Testgegevens van het kasboek wissen: één dag (formulierveld "day") of het hele evenement. Definitief;
 * de kraamverkopen zelf blijven staan (die zet je op inactief bij Kraamverkopen). */
export async function clearCashAction(formData: FormData) {
  const actor = await requireStaffRole(["ADMIN"]);
  const eventId = String(formData.get("eventId") ?? "");
  const dayRaw = String(formData.get("day") ?? "");
  const day = /^\d{4}-\d{2}-\d{2}$/.test(dayRaw) ? dayRaw : null;
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) redirect("/kasbeheer");

  const count = await clearCashEntries(event.id, day);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "cash_entries_cleared",
    entityType: "event",
    entityId: event.id,
    metadata: { day: day ?? "alle dagen", deleted: count },
  });
  revalidatePath("/kasbeheer");
  redirect(`/kasbeheer?eventId=${event.id}&gewist=${count}`);
}
