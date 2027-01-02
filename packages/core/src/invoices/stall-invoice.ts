import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import QRCode from "qrcode";
import type { StallInvoice } from "@lions/db";
import { prisma } from "../db";
import { getSetting, setSetting } from "../settings/settings";
import { drawBrandBand, embedClubLogo } from "../brand/pdf-brand-band";
import { CLUB_LOGO_PNG_BASE64 } from "../brand/club-logo-png";
import { CLUB_LOGO_HEIGHT, CLUB_LOGO_WIDTH } from "../brand/club-logo";
import { getWebBaseUrl } from "../utils/base-url";
import { eventSender, sendEmail } from "../email/resend";
import { renderWithLayout } from "../email/layout";
import { getEmailLayoutHtml } from "../email/get-layout";
import { eventBrandingVars } from "../email/event-branding";
import {
  formatInvoiceNumber,
  invoiceLinesFromSale,
  invoiceSettingsComplete,
  invoiceTotals,
  readInvoiceSettings,
  type InvoiceLine,
  type InvoiceSettings,
} from "./invoice-core";

/* Facturen bij kraamverkopen: opslaan (doorlopend genummerd), pdf maken, mailen en een ondertekende
 * downloadlink (QR-code in de kraam-app) die zonder inloggen werkt: apps/web/app/factuur/[token]. */

const SETTINGS_KEY = "stall_invoice_details";

export async function loadInvoiceSettings(organizationId: string): Promise<InvoiceSettings> {
  return readInvoiceSettings(await getSetting(organizationId, SETTINGS_KEY));
}

export async function saveInvoiceSettings(organizationId: string, settings: InvoiceSettings): Promise<void> {
  await setSetting(organizationId, SETTINGS_KEY, JSON.stringify(settings));
}

/* ------------------------------------------------------------------------------------------------ */
/* Downloadlink                                                                                       */

function getSecret(): string {
  const secret = process.env.TICKET_QR_SECRET;
  if (!secret) throw new Error("TICKET_QR_SECRET ontbreekt.");
  return secret;
}

// "invoice:"-voorvoegsel: gescheiden van ticket- en afhaalcodes (zelfde sleutel).
function sign(invoiceId: string): string {
  return createHmac("sha256", getSecret()).update(`invoice:${invoiceId}`).digest("base64url");
}

export function signInvoiceToken(invoiceId: string): string {
  return `${invoiceId}.${sign(invoiceId)}`;
}

export function verifyInvoiceToken(token: string): { invoiceId: string } | null {
  const dot = token.lastIndexOf(".");
  if (dot === -1) return null;
  const invoiceId = token.slice(0, dot);
  const a = Buffer.from(token.slice(dot + 1));
  const b = Buffer.from(sign(invoiceId));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { invoiceId };
}

/** Hoofddomein van de website (zie de aliassen van het Vercel-project "evenementen"). */
const MAIN_WEB_ORIGIN = "https://www.lionsfeest.nl";

/** Adres van de website voor de factuurlink en het logo: het eigen domein van het evenement (bv.
 * https://www.oliebollenlions.nl) als dat er is, anders het hoofddomein. /factuur/... en /brand/... werken op
 * elk domein. Bewust niet NEXT_PUBLIC_WEB_URL: die kan per Vercel-project verschillen (in de kraam-app stond
 * nog een oud adres). Lokaal (development) wel NEXT_PUBLIC_WEB_URL, anders springt een test naar live. */
export function invoiceWebOrigin(event: { domain: string | null } | null | undefined): string {
  if (process.env.NODE_ENV !== "production") return getWebBaseUrl().replace(/\/$/, "");
  return event?.domain ? `https://${event.domain}` : MAIN_WEB_ORIGIN;
}

/** Publieke link naar de pdf (werkt zonder inloggen). */
export function stallInvoiceUrl(invoiceId: string, event?: { domain: string | null } | null): string {
  return `${invoiceWebOrigin(event)}/factuur/${signInvoiceToken(invoiceId)}`;
}

/** QR-code met de downloadlink, als data-URL voor een <img>. */
export function stallInvoiceQrDataUrl(invoiceId: string, event?: { domain: string | null } | null): Promise<string> {
  return QRCode.toDataURL(stallInvoiceUrl(invoiceId, event), { margin: 1, width: 480 });
}

/* ------------------------------------------------------------------------------------------------ */
/* Maken                                                                                              */

export interface StallInvoiceCustomer {
  customerName: string;
  contactName?: string | null;
  customerAddress?: string | null;
  vatNumber?: string | null;
  reference?: string | null;
  email?: string | null;
}

export class InvoiceSettingsIncompleteError extends Error {
  constructor() {
    super("Factuurgegevens van de club ontbreken (admin → Instellingen → Facturen kraamverkoop).");
  }
}

/** Zet naam/bedrijf van de koper op een factuur die nog zonder klantgegevens is gemaakt (instelling "gegevens koper
 * verplicht" uit). Kan maar één keer: daarna staat de factuur vast. Nummer en bedragen veranderen niet. */
export async function addStallInvoiceCustomer(invoiceId: string, customer: StallInvoiceCustomer): Promise<boolean> {
  const clean = (v: string | null | undefined, max: number) => (v ?? "").trim().slice(0, max) || null;
  const name = customer.customerName.trim().slice(0, 150);
  if (!name) return false;
  const result = await prisma.stallInvoice.updateMany({
    where: { id: invoiceId, customerName: "" },
    data: {
      customerName: name,
      contactName: clean(customer.contactName, 150),
      customerAddress: clean(customer.customerAddress, 300),
      vatNumber: clean(customer.vatNumber, 30),
      reference: clean(customer.reference, 100),
    },
  });
  return result.count === 1;
}

/** Maakt de factuur bij een kraamverkoop, of geeft de bestaande terug (één factuur per verkoop). Nummering per
 * organisatie en jaar, onder een transactie-slot zodat twee kramen tegelijk nooit hetzelfde nummer krijgen. */
export async function createStallInvoice(params: {
  saleId: string;
  customer: StallInvoiceCustomer;
  createdBy: string;
}): Promise<StallInvoice> {
  const sale = await prisma.stallSale.findUniqueOrThrow({
    where: { id: params.saleId },
    include: {
      event: { select: { id: true, organizationId: true } },
      items: { include: { product: { select: { name: true, kind: true } } } },
      invoice: true,
    },
  });
  if (sale.invoice) return sale.invoice;
  if (sale.voidedAt) throw new Error("Deze verkoop is ongedaan gemaakt.");
  const organizationId = sale.event.organizationId;
  const settings = await loadInvoiceSettings(organizationId);
  if (!invoiceSettingsComplete(settings)) throw new InvoiceSettingsIncompleteError();

  const lines = invoiceLinesFromSale(
    sale.items.map((i) => ({
      productId: i.productId,
      name: i.product.name,
      kind: i.product.kind,
      quantity: i.quantity,
      lineCents: i.lineCents,
    })),
    settings,
  );
  const totals = invoiceTotals(lines);
  const year = Number(new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" }).slice(0, 4));
  const c = params.customer;
  const clean = (v: string | null | undefined, max: number) => (v ?? "").trim().slice(0, max) || null;

  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`stall-invoice:${organizationId}`}))`;
    const again = await tx.stallInvoice.findUnique({ where: { saleId: sale.id } });
    if (again) return again;
    const last = await tx.stallInvoice.aggregate({ where: { organizationId, year }, _max: { seq: true } });
    const seq = (last._max.seq ?? 0) + 1;
    return tx.stallInvoice.create({
      data: {
        organizationId,
        eventId: sale.eventId,
        saleId: sale.id,
        number: formatInvoiceNumber(settings.prefix, year, seq),
        year,
        seq,
        customerName: c.customerName.trim().slice(0, 150),
        contactName: clean(c.contactName, 150),
        customerAddress: clean(c.customerAddress, 300),
        vatNumber: clean(c.vatNumber, 30),
        reference: clean(c.reference, 100),
        email: clean(c.email, 200),
        lines: lines as unknown as object,
        totalCents: totals.totalCents,
        vatCents: totals.vatCents,
        seller: settings as unknown as object,
        createdBy: params.createdBy.slice(0, 100),
      },
    });
  });
}

/* ------------------------------------------------------------------------------------------------ */
/* Pdf                                                                                                */

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 48;
const TEXT = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.44, 0.48);
const LINE = rgb(0.86, 0.87, 0.9);
const PAID = rgb(0.09, 0.5, 0.24);

function safe(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7E\xA0-\xFF€\n]/g, "");
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const out: string[] = [];
  for (const paragraph of safe(text).split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) > maxWidth && line) {
        out.push(line);
        line = word;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

const euro = (cents: number) => `€ ${(cents / 100).toFixed(2).replace(".", ",")}`;
const dateNl = (d: Date, time = false) =>
  d.toLocaleString("nl-NL", {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(time ? { hour: "2-digit", minute: "2-digit" } : {}),
    timeZone: "Europe/Amsterdam",
  });

export type StallInvoiceWithSale = StallInvoice & {
  sale: { soldAt: Date; paymentMethod: "CASH" | "CARD" };
  event: { name: string; domain: string | null };
};

export async function loadStallInvoice(invoiceId: string): Promise<StallInvoiceWithSale | null> {
  return prisma.stallInvoice.findUnique({
    where: { id: invoiceId },
    include: {
      sale: { select: { soldAt: true, paymentMethod: true } },
      event: { select: { name: true, domain: true } },
    },
  });
}

export async function generateStallInvoicePdf(invoice: StallInvoiceWithSale): Promise<Uint8Array> {
  const seller = readInvoiceSettings(JSON.stringify(invoice.seller));
  const lines = invoice.lines as unknown as InvoiceLine[];
  const totals = invoiceTotals(lines);
  const [W, H] = A4;
  const right = W - MARGIN;
  const contentWidth = W - 2 * MARGIN;

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Factuur ${invoice.number}`);
  pdf.setAuthor(seller.name);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await embedClubLogo(pdf);
  const page = pdf.addPage(A4);
  const bandBottom = drawBrandBand(page, { top: H, width: W, logo, boldFont: bold });
  let y = bandBottom - 40;

  // Titel links, gegevens van de club rechts.
  page.drawText("FACTUUR", { x: MARGIN, y: y - 20, size: 24, font: bold, color: TEXT });
  const sellerLines = [
    seller.name,
    ...seller.address.split("\n"),
    seller.email,
    seller.kvk ? `KvK ${seller.kvk}` : "",
    seller.vatNumber ? `Btw-nr. ${seller.vatNumber}` : "",
    seller.iban ? `IBAN ${seller.iban}` : "",
  ]
    .map((l) => safe(l.trim()))
    .filter(Boolean);
  let sy = y;
  sellerLines.forEach((l, i) => {
    const f = i === 0 ? bold : font;
    page.drawText(l, {
      x: right - f.widthOfTextAtSize(l, 10),
      y: sy,
      size: 10,
      font: f,
      color: i === 0 ? TEXT : MUTED,
    });
    sy -= 14;
  });
  y -= 60;

  // Klant (alleen als er gegevens zijn ingevuld)
  const customerLines = [
    invoice.customerName,
    invoice.contactName ? `t.a.v. ${invoice.contactName}` : "",
    ...(invoice.customerAddress ?? "").split("\n"),
    invoice.vatNumber ? `Btw-nr. ${invoice.vatNumber}` : "",
  ].filter((l) => l.trim());
  if (customerLines.length > 0) {
    page.drawText("Aan", { x: MARGIN, y, size: 9, font: bold, color: MUTED });
    y -= 15;
  }
  customerLines.forEach((l, i) => {
    for (const w of wrap(l, i === 0 ? bold : font, 11, contentWidth / 2)) {
      page.drawText(w, { x: MARGIN, y, size: 11, font: i === 0 ? bold : font, color: TEXT });
      y -= 15;
    }
  });
  y = Math.min(y, sy) - 20;

  // Factuurgegevens
  const meta: [string, string][] = [
    ["Factuurnummer", invoice.number],
    ["Factuurdatum", dateNl(invoice.issuedAt)],
    ["Verkoopdatum", dateNl(invoice.sale.soldAt, true)],
    ["Evenement", invoice.event.name],
    ...(invoice.reference ? ([["Uw referentie", invoice.reference]] as [string, string][]) : []),
  ];
  for (const [label, value] of meta) {
    page.drawText(label, { x: MARGIN, y, size: 10, font, color: MUTED });
    page.drawText(safe(value), { x: MARGIN + 110, y, size: 10, font: bold, color: TEXT, maxWidth: contentWidth - 110 });
    y -= 15;
  }
  y -= 18;

  // Regels
  const colQty = MARGIN + contentWidth * 0.58;
  const colPrice = MARGIN + contentWidth * 0.78;
  const header = (text: string, x: number, alignRight = false) =>
    page.drawText(text, {
      x: alignRight ? x - bold.widthOfTextAtSize(text, 9) : x,
      y,
      size: 9,
      font: bold,
      color: MUTED,
    });
  header("OMSCHRIJVING", MARGIN);
  header("AANTAL", colQty, true);
  header("PRIJS", colPrice, true);
  header("BEDRAG", right, true);
  y -= 8;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: right, y }, thickness: 1, color: LINE });
  y -= 18;
  const showVatCol = seller.vatMode === "included";
  for (const l of lines) {
    const label = l.donation
      ? "Donatie (buiten de btw)"
      : showVatCol
        ? `${l.label} (${l.vatRatePercent}% btw)`
        : l.label;
    page.drawText(safe(label), { x: MARGIN, y, size: 11, font, color: TEXT, maxWidth: colQty - MARGIN - 50 });
    if (!l.donation) {
      const qty = String(l.quantity);
      page.drawText(qty, { x: colQty - font.widthOfTextAtSize(qty, 11), y, size: 11, font, color: TEXT });
      // Prijs per stuk alleen als die exact is (bij een staffelprijs kan het op een halve cent uitkomen).
      if (l.quantity > 0 && l.lineCents % l.quantity === 0) {
        const unit = euro(l.lineCents / l.quantity);
        page.drawText(unit, { x: colPrice - font.widthOfTextAtSize(unit, 11), y, size: 11, font, color: TEXT });
      }
    }
    const amount = euro(l.lineCents);
    page.drawText(amount, { x: right - font.widthOfTextAtSize(amount, 11), y, size: 11, font, color: TEXT });
    y -= 20;
  }
  page.drawLine({ start: { x: MARGIN, y: y + 6 }, end: { x: right, y: y + 6 }, thickness: 1, color: LINE });
  y -= 14;

  const totalRow = (label: string, value: string, strong = false) => {
    const f = strong ? bold : font;
    const size = strong ? 13 : 11;
    page.drawText(label, { x: colQty - 60, y, size, font: f, color: TEXT });
    page.drawText(value, { x: right - f.widthOfTextAtSize(value, size), y, size, font: f, color: TEXT });
    y -= strong ? 22 : 17;
  };
  if (showVatCol && totals.byRate.length > 0) {
    totalRow("Totaal excl. btw", euro(totals.totalCents - totals.vatCents));
    for (const r of totals.byRate) totalRow(`Btw ${r.ratePercent}%`, euro(r.vatCents));
    totalRow("Totaal incl. btw", euro(totals.totalCents), true);
  } else {
    totalRow("Totaal", euro(totals.totalCents), true);
  }

  // Betaald
  y -= 10;
  const paidLabel = "BETAALD";
  const paidWidth = bold.widthOfTextAtSize(paidLabel, 10) + 16;
  page.drawRectangle({ x: MARGIN, y: y - 5, width: paidWidth, height: 18, color: PAID });
  page.drawText(paidLabel, { x: MARGIN + 8, y, size: 10, font: bold, color: rgb(1, 1, 1) });
  page.drawText(
    safe(
      `Voldaan op ${dateNl(invoice.sale.soldAt, true)} (${invoice.sale.paymentMethod === "CASH" ? "contant" : "pin"}) bij de kraam.`,
    ),
    { x: MARGIN + paidWidth + 10, y, size: 10, font, color: TEXT },
  );
  y -= 30;

  const notes = [
    seller.vatMode === "none" ? seller.vatNote : "",
    showVatCol && lines.some((l) => l.donation) ? "Een donatie valt buiten de btw." : "",
    seller.footer,
  ].filter((n) => n.trim());
  for (const n of notes) {
    for (const w of wrap(n, font, 10, contentWidth)) {
      page.drawText(w, { x: MARGIN, y, size: 10, font, color: MUTED });
      y -= 14;
    }
    y -= 4;
  }

  const foot = safe(`${seller.name} · factuur ${invoice.number}`);
  page.drawText(foot, { x: (W - font.widthOfTextAtSize(foot, 8)) / 2, y: 28, size: 8, font, color: MUTED });
  return pdf.save();
}

export function stallInvoiceFilename(invoice: Pick<StallInvoice, "number">): string {
  return `factuur-${invoice.number}.pdf`;
}

/* ------------------------------------------------------------------------------------------------ */
/* Mailen                                                                                             */

const escapeHtml = (text: string) =>
  text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const INVOICE_LOGO_CID = "lions-logo";

/** Mailt de factuur als pdf-bijlage naar het opgegeven adres en legt vast naar wie en wanneer. */
export async function sendStallInvoiceEmail(invoiceId: string, to: string): Promise<{ ok: boolean; error?: string }> {
  const invoice = await loadStallInvoice(invoiceId);
  if (!invoice) return { ok: false, error: "Factuur niet gevonden." };
  const event = await prisma.event.findUniqueOrThrow({
    where: { id: invoice.eventId },
    select: { senderName: true, senderEmail: true, replyToEmail: true, theme: true, domain: true },
  });
  // Zelfde opmaak als de bestelbevestiging: standaardlay-out van de organisatie met het logo in de kop.
  const [layoutHtml, brandingVars] = await Promise.all([
    getEmailLayoutHtml({ organizationId: invoice.organizationId, layoutId: null }),
    eventBrandingVars(event.theme, { logoBaseUrl: invoiceWebOrigin(event) }),
  ]);
  const seller = readInvoiceSettings(JSON.stringify(invoice.seller));
  const pdfBytes = await generateStallInvoicePdf(invoice);
  // Zonder eigen eventlogo: het Lions-logo ín de mail meesturen (cid), zodat het ook zichtbaar is in
  // mailclients die afbeeldingen van internet blokkeren.
  const hasEventLogo = !brandingVars.event_logo_html.includes("/brand/lions-voorschoten.png");
  const logoHeight = 64;
  const logoWidth = Math.round((CLUB_LOGO_WIDTH / CLUB_LOGO_HEIGHT) * logoHeight);
  const logoVars: { event_logo_html?: string } = hasEventLogo
    ? {}
    : {
        event_logo_html: `<img src="cid:${INVOICE_LOGO_CID}" alt="Lionsclub Voorschoten" width="${logoWidth}" height="${logoHeight}" style="display:block;width:${logoWidth}px;height:${logoHeight}px;margin:0 auto 14px auto;border:0;" />`,
      };
  const subject = `Factuur ${invoice.number} - ${seller.name}`;
  const greeting = invoice.contactName || invoice.customerName || "klant";
  const bodyHtml = `<p>Beste ${escapeHtml(greeting)},</p>
<p>In de bijlage vind je de factuur <strong>${escapeHtml(invoice.number)}</strong> voor je aankoop bij onze kraam
(${escapeHtml(invoice.event.name)}) op ${escapeHtml(dateNl(invoice.sale.soldAt, true))}. Het bedrag van
<strong>${escapeHtml(euro(invoice.totalCents))}</strong> is al voldaan.</p>
<p>Hartelijk dank voor je steun!</p>
<p>Met vriendelijke groet,<br>${escapeHtml(seller.name)}</p>`;
  const result = await sendEmail({
    to,
    subject,
    html: renderWithLayout({ layoutHtml, content: { subject, bodyHtml }, vars: { ...brandingVars, ...logoVars } })
      .bodyHtml,
    attachments: [
      { filename: stallInvoiceFilename(invoice), content: Buffer.from(pdfBytes).toString("base64") },
      ...(logoVars.event_logo_html
        ? [{ filename: "lions-voorschoten.png", content: CLUB_LOGO_PNG_BASE64, contentId: INVOICE_LOGO_CID }]
        : []),
    ],
    from: eventSender(event),
    ...(seller.email ? { replyTo: seller.email } : {}),
  });
  if (!result.ok) return { ok: false, error: "Versturen lukte niet. Probeer het later opnieuw." };
  await prisma.stallInvoice.update({ where: { id: invoice.id }, data: { emailedTo: to, emailedAt: new Date() } });
  return { ok: true };
}
