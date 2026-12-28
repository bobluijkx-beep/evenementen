import "server-only";
import { randomUUID, randomBytes } from "node:crypto";
import { Client } from "@upstash/qstash";
import { Prisma } from "@lions/db";
import { prisma } from "../db";
import { logAudit } from "../audit/log";
import type { AppUser } from "../auth/session";
import { eventSender, sendEmail } from "./resend";
import { renderWithLayout } from "./layout";
import { getEmailLayoutHtml } from "./get-layout";
import { buildUnsubscribeHeaders, buildUnsubscribeLinkHtml } from "./unsubscribe";
import { buildShareLinks } from "./share-links";
import { trackOwnSiteLinks } from "./track-links";
import { getWhatsappShareMessageTemplate } from "../settings/settings";
import { getEventBaseUrl, getWebBaseUrl } from "../utils/base-url";
import { isServiceSegment, serviceSegmentKind, type CampaignSegment, type SegmentRecipient } from "./segment";

const BATCH_SIZE = 20;
/** Kleine buffer tussen vervolgbatches, als marge voor Resend's ratelimit. De eerste
 * batch wordt zonder delay gepland — de campagne + recipients staan dan al in de DB. */
const BATCH_DELAY = "3s";

const SHORT_CODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

/** Puur alfanumeriek (geen base64url-tekens als "-"/"_") — een "_" in de link brak WhatsApp's
 * eigen opmaakherkenning (die _tekst_ als cursief interpreteert): kwam die tweemaal in de code
 * voor (bv. "AB1K__D6"), dan sloeg WhatsApp's voorvertoning-ophaler daarover struikelen en bleef
 * de link zelf wel klikbaar maar zonder plaatje/omschrijving. Lichte modulo-bias bij het
 * verdelen van bytes over 62 tekens is hier verwaarloosbaar — dit is een leesbare linkcode,
 * geen cryptografische sleutel. */
function randomAlphanumeric(length: number): string {
  const bytes = randomBytes(length);
  let result = "";
  for (let i = 0; i < length; i++) result += SHORT_CODE_ALPHABET[bytes[i] % SHORT_CODE_ALPHABET.length];
  return result;
}

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Ontbrekende environment variable: ${name}`);
  return value;
}

/** Zelfde QStash-client-patroon als scheduleOrderExpiry
 * (packages/core/src/checkout/qstash.ts). evenementen-admin heeft — anders dan evenementen (de website) —
 * geen eigen domein, dus Vercel's SSO-deploymentbeveiliging ("alles behalve custom
 * domains") staat ook op de productie-URL aan en blokkeert deze callback anders met een
 * onzichtbare 401: QStash krijgt de Vercel-inlogpagina terug i.p.v. onze route, de batch
 * wordt nooit verwerkt en de campagne blijft voor altijd op QUEUED staan. De header hieronder
 * is Vercel's eigen "Protection Bypass for Automation" — leeg/ontbrekend op een project
 * zónder die bescherming (bv. evenementen, de website) heeft geen effect. */
export async function scheduleBulkCampaignBatch(
  campaignId: string,
  callbackUrl: string,
  delay?: `${bigint}s`,
): Promise<void> {
  const client = new Client({ token: requireEnv("QSTASH_TOKEN"), baseUrl: process.env.QSTASH_URL });
  const bypassSecret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  await client.publishJSON({
    url: callbackUrl,
    body: { campaignId },
    delay,
    headers: bypassSecret ? { "x-vercel-protection-bypass": bypassSecret } : undefined,
  });
}

/** Legt de campagne + de meegegeven recipients (status PENDING) vast in één transactie, en
 * plant — pas ná het committen, om een race met een te-vroege QStash-callback te voorkomen
 * — de eerste verzendbatch. De aanroeper bepaalt de uiteindelijke ontvangerslijst (bv.
 * `buildSegmentRecipients(segment)`, eventueel door de admin handmatig versmald tot een
 * selectie + ad-hoc testadressen, zie apps/admin/(dashboard)/mailings/actions.ts) — `segment`
 * zelf wordt hier alleen nog als audit-snapshot van de gekozen filters opgeslagen. */
export async function createBulkCampaign(params: {
  actor: AppUser;
  eventId: string;
  segment: CampaignSegment;
  recipients: SegmentRecipient[];
  mailingTemplateId?: string | null;
  subject: string;
  bodyHtml: string;
  layoutId?: string | null;
  callbackUrl: string;
}): Promise<{ id: string; totalRecipients: number }> {
  const recipients = params.recipients;

  // Id + shortCode vooraf gegenereerd zodat de {{ticketlink}}-personalisatie hieronder al
  // naar de uiteindelijke campagne kan verwijzen — nodig vóórdat de EmailCampaign-rij zelf
  // bestaat. shortCode is bewust kort (8 alfanumerieke tekens) voor een leesbare link
  // (/tickets/<code>); de lange, interne `id` blijft uit de URL.
  const id = randomUUID();
  const shortCode = randomAlphanumeric(8);

  // {{whatsapp_share_link}}/{{facebook_share_link}}: kant-en-klare "deel dit met vrienden"-
  // links die de ontvanger's eigen WhatsApp/Facebook openen met dezelfde ticketlink erin —
  // een aankoop die daaruit volgt telt dus mee als resultaat van déze mailing, net als een
  // rechtstreekse klik. Geen Instagram-tegenhanger, zie share-links.ts. Het WhatsApp-bericht
  // zelf is door het bestuur aan te passen via /settings (getWhatsappShareMessageTemplate) —
  // Facebook's sharer.php staat geen vooraf ingevulde tekst toe, zie share-links.ts.
  const [event, whatsappMessageTemplate] = await Promise.all([
    prisma.event.findUniqueOrThrow({ where: { id: params.eventId }, select: { name: true, domain: true, slug: true } }),
    getWhatsappShareMessageTemplate(params.actor.organizationId),
  ]);
  // Op het eigen domein van het evenement (als dat er is), zodat de link er voor de ontvanger
  // uitziet als die van dit evenement.
  const ticketlink = `${getEventBaseUrl(event)}/tickets/${shortCode}`;
  const shareLinks = buildShareLinks({
    messageTemplate: whatsappMessageTemplate,
    eventName: event.name,
    url: ticketlink,
  });

  // {{whatsapp_icon_url}}/{{facebook_icon_url}}: vaste, niet-campagnespecifieke afbeeldings-
  // URL's voor de "WhatsApp-knop"/"Facebook-knop" in de HTML-editor (html-editor.tsx) — samen
  // met de share-link hierboven vormen ze een echt klikbaar icoon i.p.v. kale linktekst. Uit
  // apps/web/public/icons/ (statisch, geen Storage-upload nodig) — een e-mail heeft altijd een
  // absolute URL nodig, vandaar via getWebBaseUrl() i.p.v. een relatief pad.
  const whatsappIconUrl = `${getWebBaseUrl()}/icons/whatsapp.png`;
  const facebookIconUrl = `${getWebBaseUrl()}/icons/facebook.png`;

  // Gewone links naar de eigen website (bv. een knop naar https://www.oliebollenlions.nl/producten) ook
  // via de meetlink laten lopen, zodat een bestelling daarna altijd bij deze mailing telt.
  const bodyHtml = trackOwnSiteLinks(params.bodyHtml, {
    ticketlink,
    eventDomain: event.domain,
    webBaseUrl: getWebBaseUrl(),
    eventSlug: event.slug,
  });

  const campaign = await prisma.$transaction(async (tx) => {
    const created = await tx.emailCampaign.create({
      data: {
        id,
        shortCode,
        organizationId: params.actor.organizationId,
        eventId: params.eventId,
        createdByUserId: params.actor.id,
        mailingTemplateId: params.mailingTemplateId || null,
        subject: params.subject,
        bodyHtml,
        layoutId: params.layoutId || null,
        segment: params.segment as unknown as Prisma.InputJsonValue,
        totalRecipients: recipients.length,
      },
    });

    if (recipients.length > 0) {
      await tx.emailCampaignRecipient.createMany({
        data: recipients.map((r) => ({
          campaignId: created.id,
          email: r.email,
          personalization: {
            ...r.personalization,
            ticketlink,
            whatsapp_share_link: shareLinks.whatsapp,
            facebook_share_link: shareLinks.facebook,
            whatsapp_icon_url: whatsappIconUrl,
            facebook_icon_url: facebookIconUrl,
          } as Prisma.InputJsonValue,
        })),
      });
    }

    return created;
  });

  await logAudit({
    organizationId: params.actor.organizationId,
    actorUserId: params.actor.id,
    action: "mailing_campaign_created",
    entityType: "email_campaign",
    entityId: campaign.id,
    metadata: {
      subject: params.subject,
      eventId: params.eventId,
      totalRecipients: recipients.length,
      segment: params.segment,
    },
  });

  if (recipients.length > 0) {
    await scheduleBulkCampaignBatch(campaign.id, params.callbackUrl);
  } else {
    await prisma.emailCampaign.update({ where: { id: campaign.id }, data: { status: "DONE" } });
  }

  return { id: campaign.id, totalRecipients: recipients.length };
}

function unsubscribeFooter(email: string, baseUrl: string): string {
  return `<hr /><p style="font-size:12px;color:#888;">Wil je geen e-mails meer ontvangen? ${buildUnsubscribeLinkHtml(email, baseUrl)}.</p>`;
}

/** Voettekst van een servicebericht (annulering): geen "afmelden voor deze mail", want die gaat
 * over de eigen bestelling en wordt altijd verstuurd; wel duidelijk waarom afgemelden hem ook
 * krijgen. Wie niet is afgemeld krijgt nog wel de gewone afmeldlink voor wervende mailings. */
function serviceFooter(
  email: string,
  optedOut: boolean,
  baseUrl: string,
  kind: "pickup_slot" | "cancellation" | null,
): string {
  const note =
    kind === "pickup_slot"
      ? "Dit is een servicebericht over het afhalen van jouw bestelling. Je ontvangt het ook als je je hebt afgemeld voor wervende e-mails; die sturen we je niet meer."
      : "Dit is een servicebericht over jouw bestelling voor een evenement dat niet doorgaat. Je ontvangt het ook als je je hebt afgemeld voor wervende e-mails; die sturen we je niet meer.";
  const unsubscribe = optedOut
    ? ""
    : ` Wil je geen wervende e-mails meer ontvangen? ${buildUnsubscribeLinkHtml(email, baseUrl)}.`;
  return `<hr /><p style="font-size:12px;color:#888;">${note}${unsubscribe}</p>`;
}

/** Verwerkt tot BATCH_SIZE PENDING-recipients van een campagne en plant zichzelf opnieuw
 * (via dezelfde callbackUrl) als er daarna nog PENDING-recipients over zijn. Elke
 * recipient wordt direct na de send-poging op SENT/FAILED gezet (niet pas aan het eind
 * van de batch) — beperkt de impact van een QStash-retry op dezelfde batch tot maximaal
 * de recipients die nog niet verwerkt waren. */
export async function processCampaignBatch(campaignId: string, callbackUrl: string): Promise<void> {
  const campaign = await prisma.emailCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign || campaign.status === "DONE") return;

  const batch = await prisma.emailCampaignRecipient.findMany({
    where: { campaignId, status: "PENDING" },
    take: BATCH_SIZE,
    orderBy: { id: "asc" },
  });

  if (batch.length === 0) {
    await prisma.emailCampaign.update({ where: { id: campaignId }, data: { status: "DONE" } });
    return;
  }

  if (campaign.status === "QUEUED") {
    await prisma.emailCampaign.update({ where: { id: campaignId }, data: { status: "SENDING" } });
  }

  const optOuts = await prisma.emailOptOut.findMany({ select: { email: true } });
  const optedOut = new Set(optOuts.map((o) => o.email.toLowerCase()));

  // Zelfde lay-out voor de hele batch (één campagne = één gekozen/standaard-lay-out) —
  // één keer opgezocht i.p.v. per recipient.
  const layoutHtml = await getEmailLayoutHtml({
    organizationId: campaign.organizationId,
    layoutId: campaign.layoutId,
  });

  // Servicebericht (annulering, afhaal-tijdslot): ook afgemelde kopers krijgen het — zie isServiceSegment.
  const isService = isServiceSegment(campaign.segment);
  const serviceKind = serviceSegmentKind(campaign.segment);
  const campaignEvent = await prisma.event.findUnique({
    where: { id: campaign.eventId },
    select: { domain: true, senderName: true, senderEmail: true, replyToEmail: true },
  });
  const eventBaseUrl = getEventBaseUrl(campaignEvent);
  const from = campaignEvent ? eventSender(campaignEvent) : undefined;

  for (const recipient of batch) {
    const recipientOptedOut = optedOut.has(recipient.email.toLowerCase());
    if (recipientOptedOut && !isService) {
      await prisma.emailCampaignRecipient.update({ where: { id: recipient.id }, data: { status: "SKIPPED_OPTOUT" } });
      await prisma.emailCampaign.update({ where: { id: campaignId }, data: { skippedCount: { increment: 1 } } });
      continue;
    }

    const personalization = recipient.personalization as Record<string, string>;
    const rendered = renderWithLayout({
      layoutHtml,
      content: {
        subject: campaign.subject,
        bodyHtml:
          campaign.bodyHtml +
          (isService
            ? serviceFooter(recipient.email, recipientOptedOut, eventBaseUrl, serviceKind)
            : unsubscribeFooter(recipient.email, eventBaseUrl)),
      },
      vars: personalization,
    });

    // Afmeldkop alleen als de mail ook een afmeldlink heeft (niet bij een servicebericht aan iemand
    // die al is afgemeld).
    const headers =
      !isService || !recipientOptedOut ? buildUnsubscribeHeaders(recipient.email, eventBaseUrl) : undefined;
    const result = await sendEmail({
      to: recipient.email,
      subject: rendered.subject,
      html: rendered.bodyHtml,
      from,
      headers,
    });

    if (result.ok) {
      await prisma.emailCampaignRecipient.update({
        where: { id: recipient.id },
        data: { status: "SENT", sentAt: new Date() },
      });
      await prisma.emailCampaign.update({ where: { id: campaignId }, data: { sentCount: { increment: 1 } } });
    } else {
      await prisma.emailCampaignRecipient.update({
        where: { id: recipient.id },
        data: { status: "FAILED", error: result.error },
      });
      await prisma.emailCampaign.update({ where: { id: campaignId }, data: { failedCount: { increment: 1 } } });
    }
  }

  const remaining = await prisma.emailCampaignRecipient.count({ where: { campaignId, status: "PENDING" } });
  if (remaining > 0) {
    await scheduleBulkCampaignBatch(campaignId, callbackUrl, BATCH_DELAY);
  } else {
    await prisma.emailCampaign.update({ where: { id: campaignId }, data: { status: "DONE" } });
  }
}
