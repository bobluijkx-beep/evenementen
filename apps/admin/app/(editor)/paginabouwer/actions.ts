"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  prisma,
  logAudit,
  scopeEventsForActor,
  uploadEventPageImage,
  isFixedPagePath,
  isValidPagePath,
  normalizePagePath,
  type AppUser,
} from "@lions/core";
import { Prisma } from "@lions/db";
import { requireStaffRole } from "@/lib/require-role";

export interface PageActionResult {
  ok: boolean;
  error?: string;
  publishedAt?: string;
}

const MAX_PAGE_BYTES = 1_500_000;

/** Evenement van de eigen organisatie waar deze gebruiker bij mag, of null. */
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

export async function savePageDraft(eventId: string, path: string, data: unknown): Promise<PageActionResult> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const event = await findEditableEvent(actor, eventId);
  if (!event) return { ok: false, error: "Evenement niet gevonden." };
  if (!isValidPagePath(path)) return { ok: false, error: "Ongeldige pagina." };
  const page = parsePageData(data);
  if (!page) return { ok: false, error: "De pagina kon niet worden opgeslagen (ongeldige of te grote inhoud)." };

  await prisma.eventPage.upsert({
    where: { eventId_path: { eventId, path } },
    create: { eventId, path, draftData: page },
    update: { draftData: page },
  });
  return { ok: true };
}

export async function publishPage(eventId: string, path: string, data: unknown): Promise<PageActionResult> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const event = await findEditableEvent(actor, eventId);
  if (!event) return { ok: false, error: "Evenement niet gevonden." };
  if (!isValidPagePath(path)) return { ok: false, error: "Ongeldige pagina." };
  const page = parsePageData(data);
  if (!page) return { ok: false, error: "De pagina kon niet worden gepubliceerd (ongeldige of te grote inhoud)." };

  const publishedAt = new Date();
  await prisma.eventPage.upsert({
    where: { eventId_path: { eventId, path } },
    create: { eventId, path, draftData: page, publishedData: page, publishedAt },
    update: { draftData: page, publishedData: page, publishedAt },
  });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "event_page_published",
    entityType: "event",
    entityId: eventId,
    metadata: { path, sections: (page as { content: unknown[] }).content.length },
  });
  return { ok: true, publishedAt: publishedAt.toISOString() };
}

/** Haalt een pagina offline (concept blijft bewaard). Bij de startpagina toont de site dan weer de
 * oude blokken, bij contact de standaardpagina, bij een eigen pagina een 404. */
export async function unpublishPage(eventId: string, path: string): Promise<PageActionResult> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const event = await findEditableEvent(actor, eventId);
  if (!event) return { ok: false, error: "Evenement niet gevonden." };
  await prisma.eventPage.updateMany({
    where: { eventId, path },
    data: { publishedData: Prisma.JsonNull, publishedAt: null },
  });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "event_page_unpublished",
    entityType: "event",
    entityId: eventId,
    metadata: { path },
  });
  return { ok: true };
}

/** Nieuwe eigen pagina (titel + adres) en meteen door naar de editor. */
export async function createCustomPage(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const eventId = String(formData.get("eventId") ?? "");
  const event = await findEditableEvent(actor, eventId);
  if (!event) redirect("/paginabouwer");
  const title = String(formData.get("title") ?? "")
    .trim()
    .slice(0, 80);
  const path = normalizePagePath(String(formData.get("path") ?? "") || title);
  if (!title || !path) redirect(`/paginabouwer/${eventId}?fout=adres`);
  const exists = await prisma.eventPage.findUnique({ where: { eventId_path: { eventId, path } } });
  if (exists) redirect(`/paginabouwer/${eventId}?fout=bestaat`);

  await prisma.eventPage.create({
    data: { eventId, path, title, draftData: { root: { props: {} }, content: [] } },
  });
  redirect(`/paginabouwer/${eventId}/bewerken?pad=${encodeURIComponent(path)}`);
}

/** Eigen pagina definitief verwijderen (vaste pagina's kunnen alleen offline). */
export async function deleteCustomPage(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const eventId = String(formData.get("eventId") ?? "");
  const path = String(formData.get("path") ?? "");
  const event = await findEditableEvent(actor, eventId);
  if (!event || isFixedPagePath(path)) redirect(`/paginabouwer/${eventId}`);
  await prisma.eventPage.deleteMany({ where: { eventId, path } });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "event_page_deleted",
    entityType: "event",
    entityId: eventId,
    metadata: { path },
  });
  revalidatePath(`/paginabouwer/${eventId}`);
  redirect(`/paginabouwer/${eventId}`);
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
