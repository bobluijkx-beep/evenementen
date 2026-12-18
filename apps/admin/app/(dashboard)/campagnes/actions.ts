"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import {
  prisma,
  logAudit,
  scopeEventsForActor,
  CAMPAIGN_CHANNELS,
  isValidCampaignCode,
  normalizeCampaignCode,
  resetCampaignClicks,
  verifyUserPassword,
  type AppUser,
  type CampaignChannelKey,
} from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";

export interface CampaignLinkActionState {
  error?: string;
  success?: string;
}

async function editableEvent(actor: AppUser, eventId: string) {
  const event = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  if (!event) return null;
  const [scoped] = await scopeEventsForActor(actor, [event]);
  return scoped ?? null;
}

async function linkOfActor(actor: AppUser, linkId: string) {
  const link = await prisma.campaignLink.findUnique({ where: { id: linkId }, include: { event: true } });
  if (!link || link.event.organizationId !== actor.organizationId) return null;
  const [scoped] = await scopeEventsForActor(actor, [link.event]);
  return scoped ? link : null;
}

/** Kanaal, naam, datum en bestemming uit het formulier, gecontroleerd. */
async function readFields(formData: FormData, eventId: string) {
  const channel = String(formData.get("channel") ?? "") as CampaignChannelKey;
  if (!CAMPAIGN_CHANNELS.includes(channel)) return { error: "Kies een kanaal." } as const;
  const name = String(formData.get("name") ?? "")
    .trim()
    .slice(0, 120);
  if (!name) return { error: "Vul een naam voor het bericht in, bv. Instagram-story 15 december." } as const;
  const postedOnRaw = String(formData.get("postedOn") ?? "").trim();
  const postedOn = /^\d{4}-\d{2}-\d{2}$/.test(postedOnRaw) ? new Date(`${postedOnRaw}T00:00:00Z`) : null;
  const destination = String(formData.get("destination") ?? "/producten");
  if (destination !== "/" && destination !== "/producten") {
    const productId = destination.match(/^\/producten\/([a-z0-9]+)$/)?.[1];
    const product = productId
      ? await prisma.product.findFirst({ where: { id: productId, eventId }, select: { id: true } })
      : null;
    if (!product) return { error: "Kies een geldige pagina waar de link naartoe gaat." } as const;
  }
  return { channel, name, postedOn, destination } as const;
}

/** Leesbare code uit de naam (bv. "instagram-story-15-december"); bij een dubbele code een stukje erachter. */
async function uniqueCode(name: string): Promise<string> {
  const base = normalizeCampaignCode(name).slice(0, 30).replace(/-+$/, "");
  const free = async (code: string) =>
    isValidCampaignCode(code) && !(await prisma.campaignLink.findUnique({ where: { code }, select: { id: true } }));
  if (await free(base)) return base;
  for (let i = 0; i < 10; i++) {
    const candidate = `${base ? `${base}-` : ""}${randomBytes(2).toString("hex")}`;
    if (await free(candidate)) return candidate;
  }
  return randomBytes(6).toString("hex");
}

export async function createCampaignLink(
  _prev: CampaignLinkActionState,
  formData: FormData,
): Promise<CampaignLinkActionState> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const eventId = String(formData.get("eventId") ?? "");
  if (!(await editableEvent(actor, eventId))) return { error: "Evenement niet gevonden." };

  const fields = await readFields(formData, eventId);
  if ("error" in fields) return { error: fields.error };

  const codeRaw = String(formData.get("code") ?? "").trim();
  let code: string;
  if (codeRaw) {
    code = normalizeCampaignCode(codeRaw);
    if (!isValidCampaignCode(code)) {
      return { error: "De korte code moet 3–40 tekens zijn: letters, cijfers en streepjes." };
    }
    if (await prisma.campaignLink.findUnique({ where: { code }, select: { id: true } })) {
      return { error: `De code "${code}" is al in gebruik; kies een andere.` };
    }
  } else {
    code = await uniqueCode(fields.name);
  }

  const link = await prisma.campaignLink.create({ data: { eventId, code, ...fields } });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "campaign_link_created",
    entityType: "campaign_link",
    entityId: link.id,
    metadata: { eventId, code, channel: fields.channel, name: fields.name },
  });
  revalidatePath("/campagnes");
  return { success: `Link aangemaakt: /k/${code}` };
}

export async function updateCampaignLink(
  _prev: CampaignLinkActionState,
  formData: FormData,
): Promise<CampaignLinkActionState> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const link = await linkOfActor(actor, String(formData.get("linkId") ?? ""));
  if (!link) return { error: "Link niet gevonden." };

  const fields = await readFields(formData, link.eventId);
  if ("error" in fields) return { error: fields.error };

  await prisma.campaignLink.update({ where: { id: link.id }, data: fields });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "campaign_link_updated",
    entityType: "campaign_link",
    entityId: link.id,
    metadata: { channel: fields.channel, name: fields.name, destination: fields.destination },
  });
  revalidatePath("/campagnes");
  return { success: "Opgeslagen." };
}

/** Het WhatsApp-bericht van een campagnelink bewaren (voor de knop "Open in WhatsApp"). */
export async function saveLinkWhatsappMessage(
  _prev: CampaignLinkActionState,
  formData: FormData,
): Promise<CampaignLinkActionState> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const link = await linkOfActor(actor, String(formData.get("linkId") ?? ""));
  if (!link) return { error: "Link niet gevonden." };
  const message = String(formData.get("message") ?? "").trim();
  if (message.length > 1500) return { error: "Het bericht is te lang (max. 1500 tekens)." };
  await prisma.campaignLink.update({ where: { id: link.id }, data: { whatsappMessage: message } });
  revalidatePath("/campagnes");
  return { success: "Bericht bewaard." };
}

/** Alleen een link zonder bestellingen kan weg (anders zou de herkomst van die bestellingen verdwijnen). */
export async function deleteCampaignLink(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const link = await linkOfActor(actor, String(formData.get("linkId") ?? ""));
  if (!link) return;
  if ((await prisma.order.count({ where: { campaignLinkId: link.id } })) > 0) return;
  await prisma.campaignClick.deleteMany({ where: { campaignLinkId: link.id } });
  await prisma.campaignLink.delete({ where: { id: link.id } });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "campaign_link_deleted",
    entityType: "campaign_link",
    entityId: link.id,
    metadata: { code: link.code, name: link.name },
  });
  revalidatePath("/campagnes");
}

/** Klikken van één link op nul (bv. na het testen): teller en losse registraties. */
export async function resetLinkClicks(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const link = await linkOfActor(actor, String(formData.get("linkId") ?? ""));
  if (!link) return;
  await resetCampaignClicks({ eventId: link.eventId, campaignLinkId: link.id });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "campaign_link_clicks_reset",
    entityType: "campaign_link",
    entityId: link.id,
    metadata: { code: link.code, name: link.name, clicks: link.clickCount },
  });
  revalidatePath("/campagnes");
}

/** Alle klikken van alle links en mailings van het evenement op nul (vóór de lancering, na het testen). */
export async function resetEventClicks(
  _prev: CampaignLinkActionState,
  formData: FormData,
): Promise<CampaignLinkActionState> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const event = await editableEvent(actor, String(formData.get("eventId") ?? ""));
  if (!event) return { error: "Evenement niet gevonden." };
  // Beveiliging tegen per ongeluk wissen: eerst het eigen wachtwoord.
  if (!(await verifyUserPassword(actor.email, String(formData.get("password") ?? "")))) {
    return { error: "Wachtwoord onjuist. Er is niets gewist." };
  }
  await resetCampaignClicks({ eventId: event.id });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "campaign_clicks_reset",
    entityType: "event",
    entityId: event.id,
    metadata: {},
  });
  revalidatePath("/campagnes");
  return { success: "Alle klikken staan op nul." };
}

/** Uitgesloten apparaat/internetadres weer laten meetellen (eerder verwijderde klikken komen niet terug). */
export async function removeTrackingExclusion(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const id = String(formData.get("exclusionId") ?? "");
  const exclusion = await prisma.trackingExclusion.findUnique({ where: { id } });
  if (!exclusion) return;
  await prisma.trackingExclusion.delete({ where: { id } });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "tracking_exclusion_removed",
    entityType: "tracking_exclusion",
    entityId: id,
    metadata: { kind: exclusion.kind, label: exclusion.label },
  });
  revalidatePath("/campagnes");
}
