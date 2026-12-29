"use server";

import { revalidatePath } from "next/cache";
import {
  MIX_MODES,
  loadPackingRules,
  logAudit,
  prisma,
  savePackingOptions,
  savePackingRules,
  scopeEventsForActor,
  type MixMode,
} from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { cleanPosterCause, savePosterCause } from "@/lib/poster-cause";

export interface PackingActionState {
  ok?: string;
  error?: string;
}

/** Dozenindeling opslaan: per product het maximum per doos en de groep. */
export async function savePackingAction(_prev: PackingActionState, formData: FormData): Promise<PackingActionState> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const eventId = String(formData.get("eventId") ?? "");
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) return { error: "Evenement niet gevonden." };

  const current = await loadPackingRules(event);
  const next = [];
  for (const r of current) {
    const max = Number(String(formData.get(`max_${r.productId}`) ?? "").trim());
    if (!Number.isInteger(max) || max < 1 || max > 500) {
      return { error: `${r.name}: vul bij "max per doos" een heel getal van 1 tot 500 in.` };
    }
    const group = String(formData.get(`group_${r.productId}`) ?? "").trim() || r.group;
    next.push({ productId: r.productId, maxPerBox: max, group });
  }
  const bagBelow = Number(String(formData.get("bagBelow") ?? "").trim());
  if (!Number.isInteger(bagBelow) || bagBelow < 0 || bagBelow > 500) {
    return { error: "Zak-grens: vul een heel getal van 0 tot 500 in." };
  }
  const mixRaw = String(formData.get("mix") ?? "");
  if (!MIX_MODES.some((m) => m.key === mixRaw)) return { error: "Kies of producten bij elkaar mogen." };
  const mix = mixRaw as MixMode;
  await savePackingRules(event, next);
  await savePackingOptions(event, { bagBelow, mix });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "print_packing_updated",
    entityType: "Event",
    entityId: event.id,
    metadata: {
      rules: next.map((r) => ({ productId: r.productId, maxPerBox: r.maxPerBox, group: r.group })),
      bagBelow,
      mix,
    },
  });
  revalidatePath("/afdrukken");
  return { ok: "Dozenindeling opgeslagen." };
}

/** Goed doel onderaan de prijsposters opslaan (naam, website voor de QR-code, logo). */
export async function savePosterCauseAction(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const eventId = String(formData.get("eventId") ?? "");
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) return;
  const cause = cleanPosterCause({
    name: String(formData.get("causeName") ?? ""),
    url: String(formData.get("causeUrl") ?? ""),
    logoUrl: String(formData.get("causeLogoUrl") ?? ""),
  });
  if (typeof cause === "string") throw new Error(cause);
  await savePosterCause(event, cause);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "poster_cause_updated",
    entityType: "event",
    entityId: event.id,
    metadata: { ...cause },
  });
  revalidatePath("/afdrukken");
}
