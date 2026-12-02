"use server";

import { revalidatePath } from "next/cache";
import { prisma, logAudit, scopeEventsForActor, readEventSite } from "@lions/core";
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

/** Kopbalk, voettekst en voordelen van één evenement opslaan (Event.site). */
export async function saveSite(_prev: SiteActionState, formData: FormData): Promise<SiteActionState> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const eventId = String(formData.get("eventId") ?? "");
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) return { error: "Evenement niet gevonden." };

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
  });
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
    metadata: { menu: site.menu.length, usps: site.usps.length },
  });
  revalidatePath("/website");
  return { success: true };
}
