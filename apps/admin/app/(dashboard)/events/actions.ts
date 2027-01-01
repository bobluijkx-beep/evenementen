"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@lions/db";
import {
  prisma,
  logAudit,
  normalizeEventDomain,
  parseAmsterdamDatetimeLocal,
  parseEuroToCents,
  parsePostcodeRules,
  uploadEventHeroImage,
  uploadEventLogoImage,
} from "@lions/core";
import type { EventStatus } from "@lions/db";
import { BODY_FONTS, HEADING_FONTS } from "@lions/core/utils/event-site";
import { requireStaffRole } from "@/lib/require-role";

export interface EventActionState {
  error?: string;
  success?: boolean;
}

const VALID_STATUSES: EventStatus[] = ["DRAFT", "PUBLISHED", "ARCHIVED"];
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

interface ParsedEventForm {
  name: string;
  slug: string;
  domain: string | null;
  senderName: string | null;
  senderEmail: string | null;
  replyToEmail: string | null;
  description: string | null;
  venue: string | null;
  startsAt: Date;
  endsAt: Date | null;
  status: EventStatus;
  isVisible: boolean;
  repeatsYearly: boolean;
  deliveryEnabled: boolean;
  deliveryFeeCents: number;
  deliveryFreeFromCents: number | null;
  minOrderCents: number | null;
  deliveryPostcodes: string | null;
  onlineOrdersCloseAt: Date | null;
  onlineOrdersClosedMessage: string | null;
  showOrderCountdown: boolean;
  orderCountdownStartsAt: Date | null;
  theme: Prisma.InputJsonValue;
}

function parseEventForm(formData: FormData): ParsedEventForm | { error: string } {
  const name = String(formData.get("name") ?? "").trim();
  const slug = String(formData.get("slug") ?? "").trim();
  const domainRaw = String(formData.get("domain") ?? "").trim();
  const domain = domainRaw ? normalizeEventDomain(domainRaw) : null;
  const senderName = String(formData.get("senderName") ?? "")
    .trim()
    .replace(/["<>]/g, "");
  const senderEmail = String(formData.get("senderEmail") ?? "")
    .trim()
    .toLowerCase();
  const replyToEmail = String(formData.get("replyToEmail") ?? "")
    .trim()
    .toLowerCase();
  const description = String(formData.get("description") ?? "").trim();
  const venue = String(formData.get("venue") ?? "").trim();
  const startsAtRaw = String(formData.get("startsAt") ?? "");
  const endsAtRaw = String(formData.get("endsAt") ?? "");
  const status = String(formData.get("status") ?? "DRAFT") as EventStatus;
  const isVisible = formData.get("isVisible") === "true";
  const repeatsYearly = formData.get("repeatsYearly") === "true";
  const deliveryEnabled = formData.get("deliveryEnabled") === "true";
  const deliveryFeeCents = parseEuroToCents(String(formData.get("deliveryFee") ?? ""));
  const deliveryFreeFromRaw = String(formData.get("deliveryFreeFrom") ?? "").trim();
  const deliveryFreeFromCents = deliveryFreeFromRaw ? parseEuroToCents(deliveryFreeFromRaw) : null;
  const minOrderRaw = String(formData.get("minOrder") ?? "").trim();
  const minOrderCents = minOrderRaw ? parseEuroToCents(minOrderRaw) : null;
  const deliveryPostcodes = String(formData.get("deliveryPostcodes") ?? "").trim();
  const postcodeRules = parsePostcodeRules(deliveryPostcodes);
  const onlineOrdersCloseAtRaw = String(formData.get("onlineOrdersCloseAt") ?? "").trim();
  const onlineOrdersClosedMessage = String(formData.get("onlineOrdersClosedMessage") ?? "")
    .trim()
    .slice(0, 500);
  const showOrderCountdown = formData.get("showOrderCountdown") === "true";
  const orderCountdownStartsAtRaw = String(formData.get("orderCountdownStartsAt") ?? "").trim();
  const primaryColor = String(formData.get("primaryColor") ?? "").trim();
  // Alleen meesturen als expliciet aangevinkt — zie de toelichting bij het checkbox-veld
  // in event-form-fields.tsx. Ongevinkt = geen override, de pagina valt terug op de
  // standaardachtergrond (of die van .dark bij een donker thema).
  const useBackgroundColor = formData.get("useBackgroundColor") === "true";
  const backgroundColor = useBackgroundColor ? String(formData.get("backgroundColor") ?? "").trim() : "";
  const accentColor = String(formData.get("accentColor") ?? "").trim();
  const donationColorRaw =
    formData.get("useDonationColor") === "true" ? String(formData.get("donationColor") ?? "").trim() : "";
  const donationColor = /^#[0-9a-f]{6}$/i.test(donationColorRaw) ? donationColorRaw : "";
  const dark = formData.get("dark") === "true" ? "true" : "";
  // Kant-en-klaar thema (zie apps/web/lib/event-theme-style.ts); leeg = de eigen kleuren hieronder.
  const preset = ["oud-en-nieuw"].includes(String(formData.get("preset") ?? "")) ? String(formData.get("preset")) : "";
  const fontHeadingRaw = String(formData.get("fontHeading") ?? "");
  const fontBodyRaw = String(formData.get("fontBody") ?? "");
  const fontHeading = HEADING_FONTS.some((f) => f.key === fontHeadingRaw) ? fontHeadingRaw : "";
  const fontBody = BODY_FONTS.some((f) => f.key === fontBodyRaw) ? fontBodyRaw : "";

  if (!name) return { error: "Vul een naam in." };
  if (!SLUG_PATTERN.test(slug)) {
    return { error: "Slug mag alleen kleine letters, cijfers en koppeltekens bevatten (bv. 'oliebollen-2026')." };
  }
  if (domainRaw && !domain) return { error: "Ongeldig domein — vul alleen de naam in, bv. 'www.oliebollenlions.nl'." };
  if (senderEmail && !/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/.test(senderEmail)) {
    return { error: "Ongeldig afzenderadres." };
  }
  if (replyToEmail && !/^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/.test(replyToEmail)) {
    return { error: "Ongeldig antwoordadres." };
  }
  if (!startsAtRaw) return { error: "Vul een startdatum/-tijd in." };
  if (deliveryFeeCents === null) return { error: "Ongeldige bezorgkosten — vul een bedrag in, bv. 2,50." };
  if (minOrderRaw && minOrderCents === null) {
    return { error: "Ongeldig minimaal bestelbedrag — vul een bedrag in, bv. 5,00, of laat het leeg." };
  }
  if (deliveryFreeFromRaw && deliveryFreeFromCents === null) {
    return { error: "Ongeldig bedrag bij 'Gratis bezorgen vanaf' — vul een bedrag in, bv. 25,00, of laat het leeg." };
  }
  if (postcodeRules.invalid.length > 0) {
    return { error: `Onbekende postcode(s) bij bezorgen: ${postcodeRules.invalid.join(", ")}.` };
  }
  if (!VALID_STATUSES.includes(status)) return { error: "Ongeldige status." };

  return {
    name,
    slug,
    domain,
    senderName: senderName || null,
    senderEmail: senderEmail || null,
    replyToEmail: replyToEmail || null,
    description: description || null,
    venue: venue || null,
    startsAt: parseAmsterdamDatetimeLocal(startsAtRaw),
    endsAt: endsAtRaw ? parseAmsterdamDatetimeLocal(endsAtRaw) : null,
    status,
    isVisible,
    repeatsYearly,
    deliveryEnabled,
    deliveryFeeCents,
    deliveryFreeFromCents,
    minOrderCents: minOrderCents || null,
    deliveryPostcodes: deliveryPostcodes || null,
    onlineOrdersCloseAt: onlineOrdersCloseAtRaw ? parseAmsterdamDatetimeLocal(onlineOrdersCloseAtRaw) : null,
    onlineOrdersClosedMessage: onlineOrdersClosedMessage || null,
    showOrderCountdown,
    orderCountdownStartsAt: orderCountdownStartsAtRaw ? parseAmsterdamDatetimeLocal(orderCountdownStartsAtRaw) : null,
    theme: { primaryColor, backgroundColor, accentColor, donationColor, dark, preset, fontHeading, fontBody },
  };
}

function getFile(formData: FormData, field: string): File | null {
  const file = formData.get(field);
  return file instanceof File && file.size > 0 ? file : null;
}

export async function createEvent(_prevState: EventActionState, formData: FormData): Promise<EventActionState> {
  const actor = await requireStaffRole(["ADMIN"]);

  const parsed = parseEventForm(formData);
  if ("error" in parsed) return { error: parsed.error };

  try {
    const created = await prisma.event.create({
      data: { organizationId: actor.organizationId, ...parsed },
    });

    // Het bestandspad in Storage is gebaseerd op het event-id, dat pas na het aanmaken
    // bekend is — daarom hier een tweede stap i.p.v. de afbeeldingen al bij het aanmaken
    // zelf meesturen (zelfde patroon als de productfoto-upload).
    const heroImage = getFile(formData, "heroImage");
    const logo = getFile(formData, "logo");
    if (heroImage || logo) {
      const themeUpdate: Record<string, unknown> = { ...(parsed.theme as Record<string, unknown>) };
      if (heroImage) themeUpdate.heroImageUrl = await uploadEventHeroImage(created.id, heroImage);
      if (logo) themeUpdate.logoUrl = await uploadEventLogoImage(created.id, logo);
      await prisma.event.update({
        where: { id: created.id },
        data: { theme: themeUpdate as Prisma.InputJsonValue },
      });
    }

    await logAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: "event_created",
      entityType: "event",
      entityId: created.id,
      metadata: { name: parsed.name, slug: parsed.slug, status: parsed.status },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: `Er bestaat al een event met slug '${parsed.slug}' of domein '${parsed.domain ?? ""}'.` };
    }
    throw err;
  }

  revalidatePath("/events");
  revalidatePath("/", "layout"); // menu-items hangen af van welke events zichtbaar zijn
  return { success: true };
}

export async function updateEvent(_prevState: EventActionState, formData: FormData): Promise<EventActionState> {
  const actor = await requireStaffRole(["ADMIN"]);

  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Ontbrekend id." };

  const parsed = parseEventForm(formData);
  if ("error" in parsed) return { error: parsed.error };

  try {
    const heroImage = getFile(formData, "heroImage");
    const logo = getFile(formData, "logo");

    const existing = await prisma.event.findUnique({ where: { id }, select: { theme: true } });
    const existingTheme = (existing?.theme as Record<string, unknown> | null) ?? {};

    // Nieuw bestand gaat voor; anders "Verwijderen" aangevinkt (leeg), anders het bestaande houden.
    const heroImageUrl = heroImage
      ? await uploadEventHeroImage(id, heroImage)
      : formData.get("heroImageRemove") === "on"
        ? undefined
        : typeof existingTheme.heroImageUrl === "string"
          ? existingTheme.heroImageUrl
          : undefined;
    const logoUrl = logo
      ? await uploadEventLogoImage(id, logo)
      : formData.get("logoRemove") === "on"
        ? undefined
        : typeof existingTheme.logoUrl === "string"
          ? existingTheme.logoUrl
          : undefined;

    await prisma.event.update({
      where: { id },
      data: { ...parsed, theme: { ...(parsed.theme as Record<string, unknown>), heroImageUrl, logoUrl } },
    });

    await logAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: "event_updated",
      entityType: "event",
      entityId: id,
      metadata: { name: parsed.name, slug: parsed.slug, status: parsed.status },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { error: `Er bestaat al een event met slug '${parsed.slug}' of domein '${parsed.domain ?? ""}'.` };
    }
    throw err;
  }

  revalidatePath("/events");
  revalidatePath("/", "layout"); // menu-items hangen af van welke events zichtbaar zijn
  return { success: true };
}
