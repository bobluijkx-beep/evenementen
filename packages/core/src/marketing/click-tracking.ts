import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { prisma } from "../db";
import { getSetting, setSetting } from "../settings/settings";

/* Klikken op campagnelinks (/k/<code>) en mailing-meetlinks (/tickets/<code>), voor admin → Campagnelinks:
 * - elke klik telt in de teller (clickCount);
 * - "uniek": zelfde apparaat (willekeurige cookie-id) óf zelfde internetadres telt één keer;
 * - eigen apparaten/internetadressen (testen) kunnen worden uitgesloten (TrackingExclusion).
 * Het internetadres wordt nooit zelf bewaard, alleen een hash met een geheime sleutel. */

/** Cookie met de willekeurige apparaat-id (op het domein van de website). */
export const VISITOR_COOKIE = "lions_vid";
export const VISITOR_COOKIE_MAX_AGE_SECONDS = 2 * 365 * 24 * 60 * 60;

function secret(): string {
  return process.env.TICKET_QR_SECRET ?? "lions-click-tracking";
}

export function newVisitorId(): string {
  return randomBytes(16).toString("base64url");
}

export function isValidVisitorId(value: string | undefined): value is string {
  return !!value && /^[A-Za-z0-9_-]{16,64}$/.test(value);
}

/** Niet terug te rekenen hash van een internetadres. */
export function hashIp(ip: string): string {
  return createHash("sha256").update(`${secret()}:ip:${ip.trim()}`).digest("hex").slice(0, 32);
}

const EXCLUSION_KEY_SETTING = "tracking_exclusion_key";

/** Sleutel in de link naar de uitsluitpagina (/meten?sleutel=...), zodat alleen de admin-link werkt. Willekeurig,
 * bewaard in de instellingen (admin en website delen de database; zo hoeven hun geheimen niet gelijk te zijn). */
export async function getTrackingExclusionKey(organizationId: string): Promise<string> {
  const existing = await getSetting(organizationId, EXCLUSION_KEY_SETTING);
  if (existing) return existing;
  const key = randomBytes(18).toString("base64url");
  await setSetting(organizationId, EXCLUSION_KEY_SETTING, key, { isSecret: true });
  return key;
}

export async function isValidTrackingExclusionKey(key: string | null | undefined): Promise<boolean> {
  if (!key || key.length > 100) return false;
  const rows = await prisma.setting.findMany({
    where: { key: EXCLUSION_KEY_SETTING },
    select: { organizationId: true },
  });
  for (const row of rows) {
    const stored = await getSetting(row.organizationId, EXCLUSION_KEY_SETTING);
    if (stored && stored.length === key.length && timingSafeEqual(Buffer.from(stored), Buffer.from(key))) return true;
  }
  return false;
}

type ClickTarget =
  { campaignLinkId: string; emailCampaignId?: never } | { emailCampaignId: string; campaignLinkId?: never };

/** Registreert een klik, behalve van uitgesloten apparaten/internetadressen. True = geteld. */
export async function recordCampaignClick(
  input: ClickTarget & { eventId: string; visitorId: string; ipHash: string },
): Promise<boolean> {
  const excluded = await prisma.trackingExclusion.findFirst({
    where: { value: { in: [input.visitorId, input.ipHash] } },
    select: { id: true },
  });
  if (excluded) return false;
  await prisma.$transaction([
    prisma.campaignClick.create({
      data: {
        eventId: input.eventId,
        campaignLinkId: input.campaignLinkId ?? null,
        emailCampaignId: input.emailCampaignId ?? null,
        visitorId: input.visitorId,
        ipHash: input.ipHash,
      },
    }),
    input.campaignLinkId
      ? prisma.campaignLink.update({ where: { id: input.campaignLinkId }, data: { clickCount: { increment: 1 } } })
      : prisma.emailCampaign.update({ where: { id: input.emailCampaignId! }, data: { clickCount: { increment: 1 } } }),
  ]);
  return true;
}

/** Klikken (registraties) weghalen en de tellers evenveel verlagen. */
async function deleteClicks(where: { visitorId?: string; ipHash?: string; eventId?: string; campaignLinkId?: string }) {
  const clicks = await prisma.campaignClick.findMany({
    where,
    select: { id: true, campaignLinkId: true, emailCampaignId: true },
  });
  if (clicks.length === 0) return 0;
  const perLink = new Map<string, number>();
  const perMailing = new Map<string, number>();
  for (const c of clicks) {
    if (c.campaignLinkId) perLink.set(c.campaignLinkId, (perLink.get(c.campaignLinkId) ?? 0) + 1);
    if (c.emailCampaignId) perMailing.set(c.emailCampaignId, (perMailing.get(c.emailCampaignId) ?? 0) + 1);
  }
  await prisma.$transaction([
    prisma.campaignClick.deleteMany({ where: { id: { in: clicks.map((c) => c.id) } } }),
    ...[...perLink].map(([id, n]) =>
      prisma.campaignLink.updateMany({ where: { id }, data: { clickCount: { decrement: n } } }),
    ),
    ...[...perMailing].map(([id, n]) =>
      prisma.emailCampaign.updateMany({ where: { id }, data: { clickCount: { decrement: n } } }),
    ),
  ]);
  // Nooit onder nul (oude klikken van vóór de losse registratie zitten wel in de teller, niet in de tabel).
  await prisma.campaignLink.updateMany({ where: { clickCount: { lt: 0 } }, data: { clickCount: 0 } });
  await prisma.emailCampaign.updateMany({ where: { clickCount: { lt: 0 } }, data: { clickCount: 0 } });
  return clicks.length;
}

/** Eigen apparaat (en eventueel internetadres) uitsluiten; eerdere klikken daarvan worden verwijderd. */
export async function excludeFromTracking(input: {
  visitorId: string;
  ipHash?: string;
  label: string;
}): Promise<{ removedClicks: number }> {
  const label = input.label.slice(0, 100);
  await prisma.trackingExclusion.upsert({
    where: { value: input.visitorId },
    create: { kind: "DEVICE", value: input.visitorId, label },
    update: { label },
  });
  let removedClicks = await deleteClicks({ visitorId: input.visitorId });
  if (input.ipHash) {
    await prisma.trackingExclusion.upsert({
      where: { value: input.ipHash },
      create: { kind: "IP", value: input.ipHash, label },
      update: { label },
    });
    removedClicks += await deleteClicks({ ipHash: input.ipHash });
  }
  return { removedClicks };
}

/** Alle klikken van één campagnelink, of van alle links en mailings van een evenement, op nul. */
export async function resetCampaignClicks(input: { eventId: string; campaignLinkId?: string }): Promise<void> {
  if (input.campaignLinkId) {
    await prisma.campaignClick.deleteMany({ where: { campaignLinkId: input.campaignLinkId } });
    await prisma.campaignLink.update({ where: { id: input.campaignLinkId }, data: { clickCount: 0 } });
    return;
  }
  await prisma.$transaction([
    prisma.campaignClick.deleteMany({ where: { eventId: input.eventId } }),
    prisma.campaignLink.updateMany({ where: { eventId: input.eventId }, data: { clickCount: 0 } }),
    prisma.emailCampaign.updateMany({ where: { eventId: input.eventId }, data: { clickCount: 0 } }),
  ]);
}

/** Unieke klikken per campagnelink ("link:<id>") en mailing ("mailing:<id>"): een klik telt alleen als
 * dat apparaat én dat internetadres nog niet eerder op dezelfde link klikten. */
export async function getUniqueClickCounts(eventId: string): Promise<Map<string, number>> {
  const clicks = await prisma.campaignClick.findMany({
    where: { eventId },
    orderBy: { createdAt: "asc" },
    select: { campaignLinkId: true, emailCampaignId: true, visitorId: true, ipHash: true },
  });
  const seen = new Map<string, Set<string>>();
  const counts = new Map<string, number>();
  for (const c of clicks) {
    const key = c.campaignLinkId ? `link:${c.campaignLinkId}` : `mailing:${c.emailCampaignId}`;
    let set = seen.get(key);
    if (!set) seen.set(key, (set = new Set()));
    const isNew = !set.has(`v:${c.visitorId}`) && !set.has(`i:${c.ipHash}`);
    set.add(`v:${c.visitorId}`);
    set.add(`i:${c.ipHash}`);
    if (isNew) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}
