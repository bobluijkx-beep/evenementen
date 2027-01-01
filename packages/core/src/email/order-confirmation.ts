import "server-only";
import type { EmailTemplateType } from "@lions/db";
import { prisma } from "../db";
import { eventSender, sendEmail } from "./resend";
import { type RenderableTemplate } from "./template-engine";
import { renderWithLayout } from "./layout";
import { eventBrandingVars } from "./event-branding";
import { getCustomPlaceholderVars } from "./custom-placeholders";
import { getSystemPlaceholderTemplates, renderSystemPlaceholder } from "./system-placeholder-overrides";
import { buildUnsubscribeLinkHtml } from "./unsubscribe";
import { getEventBaseUrl } from "../utils/base-url";
import { buildSongRequestUrl } from "../song-requests/token";
import { getEmailLayoutHtml } from "./get-layout";
import { getDefaultEmailTemplate } from "./default-templates";
import { generateTicketPdf } from "../tickets/pdf";
import { generateIcsInvite, generatePickupIcs } from "../tickets/ics";
import { readEventThemeAssets } from "../utils/event-theme";
import { readEventSite } from "../utils/event-site";
import { generatePickupPdf, shortOrderNumber } from "../orders/pickup";
import { summarizeOrderLines } from "../orders/line-summary";
import { formatAddressLines } from "../utils/address";
import { pickupSlotForOrder, loadPickupSlotConfig } from "../pickup-slots/service";
import { slotLabel } from "../pickup-slots/slots";
import { POWDERED_SUGAR_LABEL } from "../checkout/powdered-sugar";
import { formatPhone } from "../utils/customer-format";

export type OrderWithRelations = {
  id: string;
  buyerName: string;
  buyerEmail: string;
  buyerPhone: string | null;
  createdAt: Date;
  isDelivery: boolean;
  deliveryStreet: string | null;
  deliveryHouseNumber: string | null;
  deliveryHouseNumberAddition: string | null;
  deliveryPostcode: string | null;
  deliveryCity: string | null;
  deliveryFeeCents: number;
  powderedSugarBags: number;
  powderedSugarCents: number;
  eventId: string;
  totalCents: number;
  event: {
    organizationId: string;
    name: string;
    venue: string | null;
    startsAt: Date;
    theme: unknown;
    domain: string | null;
    senderName: string | null;
    senderEmail: string | null;
    replyToEmail: string | null;
    site: unknown;
  };
  tickets: { qrToken: string }[];
  items: {
    productId: string;
    quantity: number;
    unitPriceCents: number;
    bundleId?: string | null;
    product: {
      name: string;
      kind: string;
      imageUrl: string | null;
      priceCents?: number;
      priceTierGroupId?: string | null;
      priceTierGroup?: { name: string } | null;
    };
  }[];
};

function merchandiseLines(order: OrderWithRelations): string[] {
  const lines: string[] = [];
  // Een staffelprijs (pricing/tiers.ts) kan één product over twee OrderItem-regels splitsen (een
  // paar stuks één cent duurder, zodat het totaal exact klopt) — voor de klant tellen we die
  // weer samen tot één regel per product.
  const merchQuantityByProduct = new Map<string, { name: string; quantity: number }>();
  for (const item of order.items) {
    if (item.product.kind === "DONATION") {
      lines.push(`${item.product.name} — €${((item.unitPriceCents * item.quantity) / 100).toFixed(2)}`);
    } else if (item.product.kind === "MERCHANDISE") {
      const entry = merchQuantityByProduct.get(item.productId) ?? { name: item.product.name, quantity: 0 };
      entry.quantity += item.quantity;
      merchQuantityByProduct.set(item.productId, entry);
    }
  }
  const merch = [...merchQuantityByProduct.values()].map((e) => `${e.quantity}x ${e.name}`);
  return [...merch, ...lines];
}

/** Alle bestelde artikelen (tickets, producten en donaties), één regel per product — voor
 * {{bestelling}}. Gesplitste staffelregels worden weer samengeteld. */
const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** {{bestelling}}: alle bestelde producten als e-mailveilige tabel (inline styles, geen CSS-klassen),
 * per product een mini-foto (48 px), "3x Oliebol met krenten" en het regelbedrag. Producten zonder
 * foto krijgen een leeg vakje zodat de kolommen netjes onder elkaar blijven. Donaties: naam en bedrag. */
function orderLinesTableHtml(order: OrderWithRelations): string {
  // Staffelkorting: per product aantal × normale prijs, de korting als aparte regel (zie orders/line-summary.ts).
  const summary = summarizeOrderLines(order.items);
  const euro = (cents: number) => `€${(cents / 100).toFixed(2).replace(".", ",")}`;
  const emptyCell = `<td style="padding:4px 12px 4px 0;vertical-align:middle;width:48px;"><div style="width:48px;height:1px;"></div></td>`;
  const rows = summary.rows
    .map((r) => ({
      name: r.name,
      quantity: r.quantity,
      cents: r.displayCents,
      donation: r.kind === "DONATION",
      imageUrl: r.imageUrl,
    }))
    .map((e) => {
      const image = e.imageUrl
        ? `<img src="${escapeHtml(e.imageUrl)}" width="48" height="48" alt="" style="display:block;width:48px;height:48px;object-fit:cover;border-radius:6px;border:0;" />`
        : `<div style="width:48px;height:48px;"></div>`;
      const label = e.donation ? `Donatie: ${escapeHtml(e.name)}` : `${e.quantity}x ${escapeHtml(e.name)}`;
      return (
        `<tr>` +
        `<td style="padding:4px 12px 4px 0;vertical-align:middle;width:48px;">${image}</td>` +
        `<td style="padding:4px 12px 4px 0;vertical-align:middle;">${label}</td>` +
        `<td style="padding:4px 0;vertical-align:middle;text-align:right;white-space:nowrap;">${euro(e.cents)}</td>` +
        `</tr>`
      );
    });
  for (const d of summary.discounts) {
    rows.push(
      `<tr>${emptyCell}` +
        `<td style="padding:4px 12px 4px 0;vertical-align:middle;">${escapeHtml(d.label)}</td>` +
        `<td style="padding:4px 0;vertical-align:middle;text-align:right;white-space:nowrap;">−${euro(d.cents)}</td>` +
        `</tr>`,
    );
  }
  if (order.powderedSugarBags > 0) {
    rows.push(
      `<tr>${emptyCell}` +
        `<td style="padding:4px 12px 4px 0;vertical-align:middle;">${order.powderedSugarBags}x ${POWDERED_SUGAR_LABEL}</td>` +
        `<td style="padding:4px 0;vertical-align:middle;text-align:right;white-space:nowrap;">${order.powderedSugarCents > 0 ? euro(order.powderedSugarCents) : "gratis"}</td>` +
        `</tr>`,
    );
  }
  if (order.isDelivery) {
    rows.push(
      `<tr>` +
        `<td style="padding:4px 12px 4px 0;vertical-align:middle;width:48px;"><div style="width:48px;height:1px;"></div></td>` +
        `<td style="padding:4px 12px 4px 0;vertical-align:middle;">Bezorgkosten</td>` +
        `<td style="padding:4px 0;vertical-align:middle;text-align:right;white-space:nowrap;">${order.deliveryFeeCents > 0 ? euro(order.deliveryFeeCents) : "gratis"}</td>` +
        `</tr>`,
    );
  }
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:4px 0 12px;">${rows.join("")}</table>`;
}

function deliveryLines(order: OrderWithRelations): string[] {
  return formatAddressLines({
    street: order.deliveryStreet,
    houseNumber: order.deliveryHouseNumber,
    houseNumberAddition: order.deliveryHouseNumberAddition,
    postcode: order.deliveryPostcode,
    city: order.deliveryCity,
  });
}

/** Rendert een order-mail vólledig verzendklaar: de per-type inhoud (DB-rij of
 * fallback-default) mét placeholders, omlijst met de gekozen (of standaard-)
 * EmailLayout van de organisatie. */
/** Ook los bruikbaar (bv. voorvertoning/tests): rendert zonder te versturen. */
/** "vrijdag 31 december, 10:00–10:30" voor een afhaalbestelling als de tijdslots aanstaan (wijst zo nodig nu een
 * slot toe); leeg bij bezorgen, zonder tijdslots of als het mislukt (best-effort: de bevestiging gaat dan zonder). */
async function pickupSlotTextFor(order: OrderWithRelations): Promise<string> {
  return (await pickupSlotFor(order))?.text ?? "";
}

/** Het afhaal-tijdslot van een bestelling (begin, lengte en tekst), of null (zie pickupSlotTextFor). */
async function pickupSlotFor(
  order: OrderWithRelations,
): Promise<{ start: Date; minutes: number; text: string } | null> {
  if (order.isDelivery) return null;
  const slotEvent = { id: order.eventId, organizationId: order.event.organizationId };
  try {
    const config = await loadPickupSlotConfig(slotEvent);
    const start = config.enabled ? await pickupSlotForOrder(slotEvent, order.id) : null;
    if (!start) return null;
    const day = start.toLocaleDateString("nl-NL", {
      timeZone: "Europe/Amsterdam",
      weekday: "long",
      day: "numeric",
      month: "long",
    });
    return { start, minutes: config.minutes, text: `${day}, ${slotLabel(start, config.minutes)}` };
  } catch (err) {
    console.error("Afhaal-tijdslot voor de bevestiging mislukt", err);
    return null;
  }
}

export async function renderOrderEmail(
  order: OrderWithRelations,
  type: EmailTemplateType,
): Promise<RenderableTemplate> {
  const templateRow = await prisma.emailTemplate.findUnique({
    where: { eventId_type_language: { eventId: order.eventId, type, language: "nl" } },
  });
  // Een bestelling zonder tickets (productverkoop) krijgt standaard de productversie van de tekst.
  const hasTickets = order.items.some((item) => item.product.kind === "TICKET");
  const template = templateRow ?? getDefaultEmailTemplate(type, { hasTickets });

  const lines = merchandiseLines(order);

  const [layoutHtml, brandingVars, customVars, systemTemplates] = await Promise.all([
    getEmailLayoutHtml({
      organizationId: order.event.organizationId,
      layoutId: templateRow?.layoutId,
    }),
    eventBrandingVars(order.event.theme),
    getCustomPlaceholderVars(order.event.organizationId),
    getSystemPlaceholderTemplates(order.event.organizationId),
  ]);

  // locatie/tickets_sectie/merchandise: de bewoording komt uit systemTemplates (door het
  // bestuur aan te passen, zie system-placeholder-overrides.ts), maar òf en mét welke
  // waarde ze getoond worden blijft hier bepaald — data-afhankelijke logica die niet in de
  // vrije tekst thuishoort.
  const ticketsSection = order.tickets.length > 0 ? systemTemplates.tickets_sectie : "";
  // Elk artikel op zijn eigen regel (<br> i.p.v. ", "), zelfde opsomming als op het
  // ticket-PDF (packages/core/src/tickets/pdf.ts) i.p.v. alles achter elkaar op één regel.
  const merchandiseSection =
    lines.length > 0 ? renderSystemPlaceholder(systemTemplates.merchandise, lines.join("<br>")) : "";
  const locatie = renderSystemPlaceholder(systemTemplates.locatie, order.event.venue ?? "");
  // Alleen bij een echte orderbevestiging met tickets — een muziekverzoek voor een feest
  // waar je (nog) geen toegang voor hebt (mislukte/geannuleerde betaling) slaat nergens op.
  const songRequestSection =
    type === "ORDER_CONFIRMATION" && order.tickets.length > 0
      ? renderSystemPlaceholder(systemTemplates.songverzoek, buildSongRequestUrl(order.id))
      : "";

  // Speciaal bedankje bij een donatie (alleen in de bevestiging van een geslaagde bestelling). Templates
  // zonder {{donatie_bedankje}} (van vóór deze placeholder) krijgen het direct onder het overzicht.
  const donationCents = order.items
    .filter((item) => item.product.kind === "DONATION")
    .reduce((sum, item) => sum + item.quantity * item.unitPriceCents, 0);
  const donationThanks =
    type === "ORDER_CONFIRMATION" && donationCents > 0
      ? renderSystemPlaceholder(
          systemTemplates.donatie_bedankje,
          `€${(donationCents / 100).toFixed(2).replace(".", ",")}`,
        )
      : "";
  const templateHasThanks = `${template.subject}${template.bodyHtml}`.includes("{{donatie_bedankje}}");
  // Alleen een donatie: niets op te halen of te bezorgen.
  const donationOnly = order.items.length > 0 && order.items.every((item) => item.product.kind === "DONATION");

  // Afhaal-tijdslot (admin → Tijdslots afhalen): wijst zo nodig nu een slot toe. Best-effort: lukt het
  // niet, dan gaat de bevestiging gewoon zonder tijdslot.
  let pickupSlotSection = "";
  if (type === "ORDER_CONFIRMATION" && !donationOnly) {
    const pickupSlotText = await pickupSlotTextFor(order);
    if (pickupSlotText) {
      // Zonder omringende <p>: de tekst staat in het template al binnen een alinea.
      pickupSlotSection = renderSystemPlaceholder(systemTemplates.afhaal_tijdslot, pickupSlotText)
        .trim()
        .replace(/^<p[^>]*>([\s\S]*)<\/p>$/i, "$1");
    }
  }
  const templateHasSlot = `${template.subject}${template.bodyHtml}`.includes("{{afhaal_tijdslot}}");

  return renderWithLayout({
    layoutHtml,
    content: template,
    vars: {
      ...customVars,
      ...brandingVars,
      voornaam: order.buyerName.split(" ")[0] ?? order.buyerName,
      event_naam: order.event.name,
      // Alle bestelde artikelen (incl. donaties) elk op een eigen regel, en het totaal.
      bestelling: orderLinesTableHtml(order) + (templateHasThanks ? "" : donationThanks),
      donatie_bedankje: donationThanks,
      // Gedoneerd bedrag (bv. "€25,00"), vooral voor de bedankmail bij alleen een donatie.
      donatie_bedrag: `€${(donationCents / 100).toFixed(2).replace(".", ",")}`,
      bestelnummer: shortOrderNumber(order.id),
      // "28 december om 11:03": wanneer de bestelling geplaatst is (o.a. in de mail "betaling niet gelukt").
      besteltijd: `${order.createdAt.toLocaleDateString("nl-NL", { timeZone: "Europe/Amsterdam", day: "numeric", month: "long" })} om ${order.createdAt.toLocaleTimeString("nl-NL", { timeZone: "Europe/Amsterdam", hour: "2-digit", minute: "2-digit" })}`,
      // Bij bezorgen staat hier het bezorgadres i.p.v. de afhaalinformatie, zodat bestaande templates
      // met {{afhaalinfo}} vanzelf kloppen. Witregel tussen de kop en het adres.
      afhaalinfo: donationOnly
        ? "Je hoeft niets op te halen: jouw donatie gaat rechtstreeks naar de goede doelen."
        : order.isDelivery
          ? `<strong>Wij bezorgen jouw bestelling op:</strong><br><br>${deliveryLines(order).map(escapeHtml).join("<br>")}`
          : pickupSlotSection && !templateHasSlot
            ? // Met een tijdslot vervangt de tijdslottekst de algemene afhaalinformatie (die zegt grotendeels hetzelfde).
              pickupSlotSection
            : escapeHtml(readEventSite(order.event.site).pickupInfo).split("\n").join("<br>"),
      bezorgadres: order.isDelivery ? deliveryLines(order).map(escapeHtml).join("<br>") : "",
      // Titel en instructie van het afhaal-/bezorgblok: vanzelf de juiste variant per bestelling.
      afhaal_titel: donationOnly ? "Jouw donatie" : order.isDelivery ? "Bezorgen" : "Afhalen",
      afhaal_instructie: donationOnly
        ? ""
        : order.isDelivery
          ? systemTemplates.bezorg_instructie
          : systemTemplates.afhaal_instructie,
      afhaal_tijdslot: pickupSlotSection,
      telefoon: escapeHtml(formatPhone(order.buyerPhone)),
      totaalbedrag: `€${(order.totalCents / 100).toFixed(2).replace(".", ",")}`,
      aantal_tickets: String(order.tickets.length),
      ticketcode: order.tickets.map((t) => t.qrToken).join(", "),
      datum: order.event.startsAt.toLocaleDateString("nl-NL", { dateStyle: "long", timeZone: "Europe/Amsterdam" }),
      locatie,
      tickets_sectie: ticketsSection,
      merchandise: merchandiseSection,
      songverzoek: songRequestSection,
      afmeldlink: buildUnsubscribeLinkHtml(order.buyerEmail, getEventBaseUrl(order.event)),
    },
  });
}

async function logEmailAttempt(
  organizationId: string,
  orderId: string,
  action: string,
  result: Awaited<ReturnType<typeof sendEmail>>,
): Promise<void> {
  await prisma.auditLog.create({
    data: {
      organizationId,
      action: result.ok ? `${action}_sent` : `${action}_failed`,
      entityType: "order",
      entityId: orderId,
      metadata: result.ok ? { messageId: result.messageId } : { error: result.error },
    },
  });
}

/** sendEmail() gooit zelf nooit — een mislukte verzending (Resend niet geconfigureerd,
 * API-fout, …) kwam voorheen alleen in de audit log terecht, terwijl de aanroeper (zowel
 * de webhook als de handmatige "e-mail opnieuw versturen"-knop in de admin, actions.ts)
 * gewoon normaal doorliep en dus ten onrechte "gelukt" leek. Vandaar hier alsnog een
 * throw, ná het loggen: de webhook-route (apps/web/app/api/mollie/webhook) vangt 'm al op
 * en geeft Mollie een 500 (idempotent, dus een eventuele retry is onschadelijk — de
 * order zelf staat dan al op PAID), en de admin-actie laat de fout nu wél zien i.p.v.
 * stilzwijgend "verzonden" te melden. */
function assertSent(result: Awaited<ReturnType<typeof sendEmail>>): void {
  if (!result.ok) throw new Error(result.error);
}

/** Stuurt de orderbevestiging voor een betaalde order. Bevat ticket-PDF's (+ ICS-
 * agenda-item) alleen als de order ook echt kind=TICKET-regels bevat — een pure
 * merchandise-order (bv. een oliebollenverkoop) krijgt gewoon een orderbevestiging zonder
 * bijlagen. Merchandise-regels worden, als ze aanwezig zijn, altijd vermeld — zowel in de
 * mail als op elk ticket-PDF. Zelfstandig herbruikbaar vanuit de webhook-handler of een
 * queue. */
export async function sendOrderConfirmationEmail(orderId: string): Promise<void> {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      event: true,
      tickets: { include: { order: false } },
      items: { include: { product: { include: { priceTierGroup: { select: { name: true } } } } } },
    },
  });

  // Alleen een donatie (geen producten of tickets): een eigen bedankmail i.p.v. de orderbevestiging.
  const donationOnly = order.items.length > 0 && order.items.every((item) => item.product.kind === "DONATION");
  const { subject, bodyHtml } = await renderOrderEmail(
    order,
    donationOnly ? "DONATION_CONFIRMATION" : "ORDER_CONFIRMATION",
  );
  const lines = merchandiseLines(order);

  const productNameById = new Map(order.items.map((item) => [item.productId, item.product.name]));
  const { logoUrl, heroImageUrl } = readEventThemeAssets(order.event.theme);

  const attachments: { filename: string; content: string }[] = [];

  if (order.tickets.length > 0) {
    const ticketAttachments = await Promise.all(
      order.tickets.map(async (ticket, index) => {
        const pdfBytes = await generateTicketPdf({
          eventName: order.event.name,
          venue: order.event.venue,
          startsAt: order.event.startsAt,
          buyerName: order.buyerName,
          ticketTypeName: productNameById.get(ticket.productId) ?? "Ticket",
          qrToken: ticket.qrToken,
          // Alleen op het eerste ticket vermelden: bij meerdere toegangskaarten in één
          // bestelling stond dit voorheen op élk ticket, met als risico dat de
          // deurbemanning een artikel dat maar één keer besteld is meerdere keren
          // meegeeft (één keer per ticket i.p.v. één keer per bestelling).
          merchandiseLines: index === 0 ? lines : undefined,
          logoUrl,
          heroImageUrl,
        });
        return {
          filename: `ticket-${index + 1}.pdf`,
          content: Buffer.from(pdfBytes).toString("base64"),
        };
      }),
    );
    attachments.push(...ticketAttachments);

    const icsContent = generateIcsInvite({
      eventName: order.event.name,
      venue: order.event.venue,
      startsAt: order.event.startsAt,
      endsAt: order.event.endsAt,
    });
    attachments.push({ filename: "evenement.ics", content: Buffer.from(icsContent).toString("base64") });
  }

  // Productverkoop zonder tickets (bv. oliebollen): afhaalbewijs met QR-code, te scannen bij het
  // ophalen (apps/scanner). Best-effort: lukt de pdf niet, dan gaat de bevestiging gewoon zonder.
  const merchandiseItems = order.items.filter((item) => item.product.kind === "MERCHANDISE");
  const pickupSlot = order.tickets.length === 0 && merchandiseItems.length > 0 ? await pickupSlotFor(order) : null;
  if (order.tickets.length === 0 && merchandiseItems.length > 0) {
    try {
      // Zelfde weergave als in de mail: normale prijs per regel, staffelkorting apart.
      const summary = summarizeOrderLines(order.items);
      const pdfBytes = await generatePickupPdf({
        eventName: order.event.name,
        logoUrl,
        orderId: order.id,
        buyerName: order.buyerName,
        orderedAt: order.createdAt,
        lines: [
          ...summary.rows
            .filter((r) => r.kind !== "DONATION")
            .map((r) => ({ name: r.name, quantity: r.quantity, cents: r.displayCents })),
          ...(order.powderedSugarBags > 0
            ? [
                {
                  name: POWDERED_SUGAR_LABEL,
                  quantity: order.powderedSugarBags,
                  cents: order.powderedSugarCents,
                  free: order.powderedSugarCents === 0,
                },
              ]
            : []),
        ],
        discountLines: summary.discounts,
        totalCents: order.totalCents,
        pickupInfo: readEventSite(order.event.site).pickupInfo,
        pickupSlot: pickupSlot?.text,
        deliveryAddressLines: order.isDelivery ? deliveryLines(order) : undefined,
        deliveryFeeCents: order.isDelivery ? order.deliveryFeeCents : undefined,
      });
      attachments.push({
        filename: `${order.isDelivery ? "bezorgbewijs" : "afhaalbewijs"}-${shortOrderNumber(order.id)}.pdf`,
        content: Buffer.from(pdfBytes).toString("base64"),
      });
    } catch (err) {
      console.error("Afhaalbewijs maken mislukt", err);
    }
  }

  // Afhalen met een tijdslot: agenda-afspraak erbij, zodat de koper het tijdslot met één tik in de agenda zet.
  // Best-effort, net als het afhaalbewijs.
  if (pickupSlot) {
    try {
      const site = readEventSite(order.event.site);
      const number = shortOrderNumber(order.id);
      const description = [
        `Bestelnummer ${number} (op naam van ${order.buyerName}).`,
        lines.some((l) => /^\d+x /.test(l)) ? `Op te halen: ${lines.filter((l) => /^\d+x /.test(l)).join(", ")}.` : "",
        order.powderedSugarBags > 0 ? `Met ${order.powderedSugarBags}x ${POWDERED_SUGAR_LABEL.toLowerCase()}.` : "",
        "Neem het afhaalbewijs (pdf in de bevestigingsmail) mee, op je telefoon of geprint.",
        site.pickupInfo ?? "",
      ]
        .filter(Boolean)
        .join("\n\n");
      const ics = generatePickupIcs({
        uid: `afhalen-${order.id}@lions-evenementen`,
        title: `${order.event.name}: bestelling ${number} afhalen`,
        location: order.event.venue,
        description,
        start: pickupSlot.start,
        minutes: pickupSlot.minutes,
      });
      attachments.push({ filename: "afhaalafspraak.ics", content: Buffer.from(ics).toString("base64") });
    } catch (err) {
      console.error("Agenda-afspraak voor het afhalen maken mislukt", err);
    }
  }

  const result = await sendEmail({
    to: order.buyerEmail,
    subject,
    html: bodyHtml,
    attachments,
    from: eventSender(order.event),
  });

  await logEmailAttempt(order.event.organizationId, order.id, "email_confirmation", result);
  assertSent(result);
}

/** Stuurt een korte melding wanneer een order een terminale faalstatus bereikt
 * (FAILED/CANCELLED/EXPIRED) — geen bijlagen, er zijn nog geen tickets. */
export async function sendPaymentFailedEmail(orderId: string): Promise<void> {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      event: true,
      tickets: true,
      items: { include: { product: { include: { priceTierGroup: { select: { name: true } } } } } },
    },
  });

  const { subject, bodyHtml } = await renderOrderEmail(order, "PAYMENT_FAILED");
  const result = await sendEmail({ to: order.buyerEmail, subject, html: bodyHtml, from: eventSender(order.event) });

  await logEmailAttempt(order.event.organizationId, order.id, "email_payment_failed", result);
  assertSent(result);
}

/** Stuurt de annuleringsmelding — een losse, handmatige actie in de admin (los van
 * "op inactief zetten", dat is puur een zichtbaarheids-toggle zonder mail of
 * status-/ticketwijziging). Bedoeld voor als een board member een koper apart wil laten
 * weten dat een bestelling is geannuleerd, bijvoorbeeld na een terugbetaling. Geen
 * bijlagen. */
export async function sendCancelledEmail(orderId: string): Promise<void> {
  const order = await prisma.order.findUniqueOrThrow({
    where: { id: orderId },
    include: {
      event: true,
      tickets: true,
      items: { include: { product: { include: { priceTierGroup: { select: { name: true } } } } } },
    },
  });

  const { subject, bodyHtml } = await renderOrderEmail(order, "CANCELLED");
  const result = await sendEmail({ to: order.buyerEmail, subject, html: bodyHtml, from: eventSender(order.event) });

  await logEmailAttempt(order.event.organizationId, order.id, "email_cancelled", result);
  assertSent(result);
}
