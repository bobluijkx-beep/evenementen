"use server";

import { revalidatePath } from "next/cache";
import {
  prisma,
  logAudit,
  scopeEventsForActor,
  readEventSite,
  uploadEventPartnerImage,
  uploadEventShareImage,
} from "@lions/core";
import type { Prisma } from "@lions/db";
import { requireStaffRole } from "@/lib/require-role";

export interface SiteActionState {
  error?: string;
  success?: boolean;
}

function readLinks(formData: FormData, prefix: string) {
  const labels = formData.getAll(`${prefix}Label`).map((v) => String(v).trim());
  const urls = formData.getAll(`${prefix}Link`).map((v) => String(v).trim());
  return labels.map((label, i) => ({ label, link: urls[i] ?? "" })).filter((l) => l.label && l.link);
}

const PARTNER_IMAGE_TYPES = ["image/png", "image/svg+xml", "image/webp", "image/jpeg"];
const MAX_PARTNER_IMAGE_BYTES = 2 * 1024 * 1024;

function getFile(formData: FormData, field: string): File | null {
  const file = formData.get(field);
  return file instanceof File && file.size > 0 ? file : null;
}

/** Kopbalk, voettekst en voordelen van één evenement opslaan (Event.site). */
export async function saveSite(_prev: SiteActionState, formData: FormData): Promise<SiteActionState> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const eventId = String(formData.get("eventId") ?? "");
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) return { error: "Evenement niet gevonden." };

  // Partnerlogo's: nieuw bestand uploaden, "verwijderen" aangevinkt, of het bestaande houden.
  const current = readEventSite(event.site).partner;
  const wordmarkFile = getFile(formData, "partnerWordmark");
  const badgeFile = getFile(formData, "partnerBadge");
  for (const file of [wordmarkFile, badgeFile]) {
    if (!file) continue;
    if (!PARTNER_IMAGE_TYPES.includes(file.type)) {
      return {
        error: "Partnerlogo: kies een PNG, SVG, WebP of JPG (bij voorkeur PNG of SVG met transparante achtergrond).",
      };
    }
    if (file.size > MAX_PARTNER_IMAGE_BYTES) return { error: "Partnerlogo: het bestand is groter dan 2 MB." };
  }
  const partnerImage = async (file: File | null, removeField: string, existing: string) =>
    file ? uploadEventPartnerImage(eventId, file) : formData.get(removeField) === "on" ? "" : existing;
  let wordmarkUrl: string;
  let badgeUrl: string;
  try {
    wordmarkUrl = await partnerImage(wordmarkFile, "partnerWordmarkRemove", current?.wordmarkUrl ?? "");
    badgeUrl = await partnerImage(badgeFile, "partnerBadgeRemove", current?.badgeUrl ?? "");
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Uploaden van partnerlogo mislukt." };
  }

  // Deelafbeelding (Vindbaarheid in Google): zelfde aanpak als de partnerlogo's.
  const shareFile = getFile(formData, "seoImage");
  if (shareFile && !["image/png", "image/webp", "image/jpeg"].includes(shareFile.type)) {
    return { error: "Deelafbeelding: kies een JPG, PNG of WebP." };
  }
  if (shareFile && shareFile.size > 4 * 1024 * 1024)
    return { error: "Deelafbeelding: het bestand is groter dan 4 MB." };
  let seoImageUrl: string;
  try {
    seoImageUrl = shareFile
      ? await uploadEventShareImage(eventId, shareFile)
      : formData.get("seoImageRemove") === "on"
        ? ""
        : readEventSite(event.site).seoImageUrl;
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Uploaden van deelafbeelding mislukt." };
  }

  // Door readEventSite heen: dezelfde opschoning (lege regels weg) als bij het lezen.
  const site = readEventSite({
    menu: readLinks(formData, "menu"),
    phone: formData.get("phone"),
    ctaLabel: formData.get("ctaLabel"),
    ctaLink: formData.get("ctaLink"),
    footerText: formData.get("footerText"),
    footerLinks: readLinks(formData, "footer"),
    usps: formData.getAll("usp"),
    pickupInfo: formData.get("pickupInfo"),
    seoTitle: formData.get("seoTitle"),
    seoDescription: formData.get("seoDescription"),
    shareDescription: formData.get("shareDescription"),
    seoImageUrl,
    // Rustmodus heeft een eigen formulier (saveOffSeason): hier ongewijzigd laten.
    offSeason: readEventSite(event.site).offSeason,
    partner: {
      name: formData.get("partnerName"),
      wordmarkUrl,
      badgeUrl,
      logoColor: formData.get("partnerLogoColor"),
      productText: formData.get("partnerProductText"),
      footerText: formData.get("partnerFooterText"),
    },
  });
  if (!site.partner && (wordmarkUrl || badgeUrl)) {
    return { error: "Vul bij Partner ook de naam in (of verwijder de logo's)." };
  }
  if (site.menu.length > 8) return { error: "Maximaal 8 menu-items." };
  if ((site.ctaLabel && !site.ctaLink) || (!site.ctaLabel && site.ctaLink)) {
    return { error: "Vul bij de knop in de kopbalk zowel de tekst als de link in (of laat beide leeg)." };
  }

  await prisma.event.update({ where: { id: eventId }, data: { site: site as unknown as Prisma.InputJsonValue } });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "event_site_updated",
    entityType: "event",
    entityId: eventId,
    metadata: { menu: site.menu.length, usps: site.usps.length, partner: site.partner?.name ?? null },
  });
  revalidatePath("/website");
  return { success: true };
}

/** Rustmodus (buiten het seizoen) aan/uit en de mededeling op de startpagina. */
export async function saveOffSeason(_prev: SiteActionState, formData: FormData): Promise<SiteActionState> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const eventId = String(formData.get("eventId") ?? "");
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) return { error: "Evenement niet gevonden." };
  const current = readEventSite(event.site);
  const raw = {
    enabled: formData.get("offSeasonEnabled") === "on",
    title: formData.get("offSeasonTitle"),
    text: formData.get("offSeasonText"),
    linkLabel: formData.get("offSeasonLinkLabel"),
    linkUrl: formData.get("offSeasonLinkUrl"),
  };
  const site = readEventSite({ ...(event.site as object | null), offSeason: raw });
  const linkUrl = String(raw.linkUrl ?? "").trim();
  if (linkUrl && !site.offSeason.linkUrl) return { error: "De link moet met https:// beginnen." };
  if (site.offSeason.linkLabel && !site.offSeason.linkUrl) return { error: "Vul bij de knop ook een link in." };
  if (site.offSeason.enabled && !site.offSeason.text) return { error: "Vul een mededeling in voor de startpagina." };

  await prisma.event.update({
    where: { id: eventId },
    data: { site: { ...(event.site as object | null), offSeason: site.offSeason } as unknown as Prisma.InputJsonValue },
  });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "event_off_season_updated",
    entityType: "event",
    entityId: eventId,
    metadata: { enabled: site.offSeason.enabled, was: current.offSeason.enabled },
  });
  revalidatePath("/website");
  return { success: true };
}
