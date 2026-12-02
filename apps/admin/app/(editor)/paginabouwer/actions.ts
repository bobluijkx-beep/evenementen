"use server";

import { prisma, logAudit, scopeEventsForActor, uploadEventPageImage, type AppUser } from "@lions/core";
import { Prisma } from "@lions/db";
import { requireStaffRole } from "@/lib/require-role";

export interface PageActionResult {
  ok: boolean;
  error?: string;
  publishedAt?: string;
}

const MAX_PAGE_BYTES = 1_500_000;

/** Evenement van de eigen organisatie waar deze gebruiker bij mag (zelfde scope als de rest van de
 * admin), of null. */
async function findEditableEvent(actor: AppUser, eventId: string) {
  const event = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  if (!event) return null;
  const [scoped] = await scopeEventsForActor(actor, [event]);
  return scoped ?? null;
}

/** Controleert of `data` een Puck-pagina is ({ root, content: [...] }) van redelijke omvang. */
function parsePageData(data: unknown): Prisma.InputJsonValue | null {
  if (typeof data !== "object" || data === null) return null;
  const content = (data as { content?: unknown }).content;
  if (!Array.isArray(content)) return null;
  const json = JSON.stringify(data);
  if (json.length > MAX_PAGE_BYTES) return null;
  return JSON.parse(json) as Prisma.InputJsonValue;
}

export async function savePageDraft(eventId: string, data: unknown): Promise<PageActionResult> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const event = await findEditableEvent(actor, eventId);
  if (!event) return { ok: false, error: "Evenement niet gevonden." };
  const page = parsePageData(data);
  if (!page) return { ok: false, error: "De pagina kon niet worden opgeslagen (ongeldige of te grote inhoud)." };

  await prisma.eventPage.upsert({
    where: { eventId_path: { eventId, path: "" } },
    create: { eventId, path: "", draftData: page },
    update: { draftData: page },
  });
  return { ok: true };
}

export async function publishPage(eventId: string, data: unknown): Promise<PageActionResult> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const event = await findEditableEvent(actor, eventId);
  if (!event) return { ok: false, error: "Evenement niet gevonden." };
  const page = parsePageData(data);
  if (!page) return { ok: false, error: "De pagina kon niet worden gepubliceerd (ongeldige of te grote inhoud)." };

  const publishedAt = new Date();
  await prisma.eventPage.upsert({
    where: { eventId_path: { eventId, path: "" } },
    create: { eventId, path: "", draftData: page, publishedData: page, publishedAt },
    update: { draftData: page, publishedData: page, publishedAt },
  });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "event_page_published",
    entityType: "event",
    entityId: eventId,
    metadata: { sections: (page as { content: unknown[] }).content.length },
  });
  return { ok: true, publishedAt: publishedAt.toISOString() };
}

/** Haalt de gebouwde pagina offline: de site toont dan weer de oude startpagina (PageBlocks). Het
 * concept blijft bewaard. */
export async function unpublishPage(eventId: string): Promise<PageActionResult> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const event = await findEditableEvent(actor, eventId);
  if (!event) return { ok: false, error: "Evenement niet gevonden." };
  await prisma.eventPage.updateMany({
    where: { eventId, path: "" },
    data: { publishedData: Prisma.JsonNull, publishedAt: null },
  });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "event_page_unpublished",
    entityType: "event",
    entityId: eventId,
    metadata: {},
  });
  return { ok: true };
}

/** Foto voor een sectie; de browser heeft hem al verkleind (lib/image-input.tsx). */
export async function uploadPageImage(formData: FormData): Promise<{ url?: string; error?: string }> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const eventId = String(formData.get("eventId") ?? "");
  const event = await findEditableEvent(actor, eventId);
  if (!event) return { error: "Evenement niet gevonden." };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Geen foto ontvangen." };
  if (!file.type.startsWith("image/")) return { error: "Alleen afbeeldingen zijn toegestaan." };
  try {
    return { url: await uploadEventPageImage(eventId, file) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Uploaden mislukt." };
  }
}
