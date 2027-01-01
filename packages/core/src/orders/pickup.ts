import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage } from "pdf-lib";
import QRCode from "qrcode";
import { BRAND_BAND_HEIGHT, drawBrandBand, embedClubLogo } from "../brand/pdf-brand-band";

/* Afhaalbewijs voor een productverkoop (bv. oliebollen): een pdf bij de orderbevestiging met een
 * ondertekende QR-code. De scanner-app (apps/scanner/app/api/checkin) herkent de code, toont wat er
 * meegegeven moet worden en zet de bestelling op "afgehaald" (Order.pickedUpAt). */

const PREFIX = "P.";

function getSecret(): string {
  const secret = process.env.TICKET_QR_SECRET;
  if (!secret) throw new Error("TICKET_QR_SECRET ontbreekt.");
  return secret;
}

// "pickup:"-voorvoegsel in de ondertekende inhoud: een ticket-QR is nooit een geldige afhaalcode
// en andersom (zelfde sleutel als tickets/qr.ts en unsubscribe.ts, gescheiden domein).
function sign(orderId: string): string {
  return createHmac("sha256", getSecret()).update(`pickup:${orderId}`).digest("base64url");
}

export function signPickupToken(orderId: string): string {
  return `${PREFIX}${orderId}.${sign(orderId)}`;
}

export function isPickupToken(token: string): boolean {
  return token.startsWith(PREFIX);
}

export function verifyPickupToken(token: string): { orderId: string } | null {
  if (!isPickupToken(token)) return null;
  const body = token.slice(PREFIX.length);
  const dot = body.lastIndexOf(".");
  if (dot === -1) return null;
  const orderId = body.slice(0, dot);
  const a = Buffer.from(body.slice(dot + 1));
  const b = Buffer.from(sign(orderId));
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { orderId };
}

/** Kort, leesbaar bestelnummer voor op het bewijs en in de admin (laatste 8 tekens van het id). */
export function shortOrderNumber(orderId: string): string {
  return orderId.slice(-8).toUpperCase();
}

/* ------------------------------------------------------------------------------------------------ */

const PAGE_WIDTH = 420;
const MARGIN = 32;
const TEXT = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.42, 0.44, 0.48);
const LINE = rgb(0.86, 0.87, 0.9);
const PAID = rgb(0.09, 0.5, 0.24);

/** Helvetica (WinAnsi) kent geen emoji/pijlen e.d.; die tekens weglaten i.p.v. de pdf te laten mislukken. */
function safe(text: string): string {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7E -ÿ€\n]/g, "");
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
      } else {
        line = next;
      }
    }
    out.push(line);
  }
  return out;
}

async function embedImage(pdf: PDFDocument, url: string | undefined): Promise<PDFImage | null> {
  if (!url) return null;
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const type = res.headers.get("content-type") ?? "";
    if (type.includes("png") || url.endsWith(".png")) return await pdf.embedPng(bytes);
    if (type.includes("jpeg") || type.includes("jpg") || /\.jpe?g$/i.test(url)) return await pdf.embedJpg(bytes);
    return null;
  } catch {
    return null;
  }
}

const euro = (cents: number) => `€ ${(cents / 100).toFixed(2).replace(".", ",")}`;

export async function generatePickupPdf(params: {
  eventName: string;
  logoUrl?: string;
  orderId: string;
  buyerName: string;
  orderedAt: Date;
  /** `free`: "gratis" i.p.v. €0,00 (bv. gratis poedersuiker). */
  lines: { name: string; quantity: number; cents: number; free?: boolean }[];
  /** Staffelkorting als aparte regels (positief bedrag, getoond als −€…). */
  discountLines?: { label: string; cents: number }[];
  totalCents: number;
  pickupInfo?: string;
  /** Afhaal-tijdslot, bv. "vrijdag 31 december, 10:00–10:30" (admin → Tijdslots); leeg = geen. */
  pickupSlot?: string;
  /** Bezorgen aan huis: het adres staat dan op het bewijs i.p.v. de afhaalinformatie. */
  deliveryAddressLines?: string[];
  /** Bezorgkosten (alleen bij bezorgen; 0 = gratis). */
  deliveryFeeCents?: number;
}): Promise<Uint8Array> {
  const isDelivery = !!params.deliveryAddressLines?.length;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${isDelivery ? "Bezorgbewijs" : "Afhaalbewijs"} ${params.eventName}`);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  // Eigen eventlogo als dat is ingesteld, anders het Lions-logo (zelfde keuze als in de e-mail).
  const logo = (await embedImage(pdf, params.logoUrl)) ?? (await embedClubLogo(pdf));
  const qrPng = await QRCode.toBuffer(signPickupToken(params.orderId), { margin: 1, width: 600 });
  const qr = await pdf.embedPng(qrPng);

  const contentWidth = PAGE_WIDTH - 2 * MARGIN;
  const pickupLines = isDelivery
    ? params.deliveryAddressLines!.flatMap((l) => wrap(l, font, 11, contentWidth))
    : params.pickupInfo
      ? wrap(params.pickupInfo, font, 11, contentWidth)
      : [];
  const QR_SIZE = 190;
  const height =
    BRAND_BAND_HEIGHT +
    MARGIN +
    110 + // titel, status, gegevens
    (params.lines.length + (params.discountLines?.length ?? 0) + (isDelivery ? 1 : 0)) * 20 +
    60 + // totaal
    (pickupLines.length > 0 ? 30 + pickupLines.length * 15 : 0) +
    QR_SIZE +
    60 +
    MARGIN;
  const page = pdf.addPage([PAGE_WIDTH, Math.max(560, height)]);
  // Bovenaan dezelfde zwarte merkbalk als in de e-mail: logo en "LIONSCLUB VOORSCHOTEN".
  const bandBottom = drawBrandBand(page, { top: page.getHeight(), width: PAGE_WIDTH, logo, boldFont: bold });
  let y = bandBottom - MARGIN;

  page.drawText(safe(params.eventName), { x: MARGIN, y: y - 18, size: 18, font: bold, color: TEXT });
  y -= 40;
  page.drawText(isDelivery ? "BEZORGBEWIJS" : "AFHAALBEWIJS", { x: MARGIN, y, size: 10, font: bold, color: MUTED });
  const paidLabel = "BETAALD";
  const paidWidth = bold.widthOfTextAtSize(paidLabel, 10) + 16;
  page.drawRectangle({ x: PAGE_WIDTH - MARGIN - paidWidth, y: y - 5, width: paidWidth, height: 18, color: PAID });
  page.drawText(paidLabel, { x: PAGE_WIDTH - MARGIN - paidWidth + 8, y, size: 10, font: bold, color: rgb(1, 1, 1) });
  y -= 26;

  const meta: [string, string][] = [
    ["Bestelnummer", shortOrderNumber(params.orderId)],
    ["Naam", params.buyerName],
    [
      "Besteld op",
      params.orderedAt.toLocaleString("nl-NL", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Amsterdam" }),
    ],
  ];
  for (const [label, value] of meta) {
    page.drawText(label, { x: MARGIN, y, size: 10, font, color: MUTED });
    page.drawText(safe(value), { x: MARGIN + 100, y, size: 10, font: bold, color: TEXT });
    y -= 16;
  }
  y -= 8;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE_WIDTH - MARGIN, y }, thickness: 1, color: LINE });
  y -= 20;

  for (const line of params.lines) {
    const left = safe(`${line.quantity}x  ${line.name}`);
    page.drawText(left, { x: MARGIN, y, size: 11, font, color: TEXT, maxWidth: contentWidth - 80 });
    const amount = line.free ? "gratis" : euro(line.cents);
    page.drawText(amount, {
      x: PAGE_WIDTH - MARGIN - font.widthOfTextAtSize(amount, 11),
      y,
      size: 11,
      font,
      color: TEXT,
    });
    y -= 20;
  }
  for (const d of params.discountLines ?? []) {
    page.drawText(safe(d.label), { x: MARGIN, y, size: 11, font, color: TEXT, maxWidth: contentWidth - 80 });
    const amount = `- ${euro(d.cents)}`;
    page.drawText(amount, {
      x: PAGE_WIDTH - MARGIN - font.widthOfTextAtSize(amount, 11),
      y,
      size: 11,
      font,
      color: TEXT,
    });
    y -= 20;
  }
  if (isDelivery) {
    page.drawText("Bezorgkosten", { x: MARGIN, y, size: 11, font, color: TEXT });
    const fee = params.deliveryFeeCents ? euro(params.deliveryFeeCents) : "gratis";
    page.drawText(fee, { x: PAGE_WIDTH - MARGIN - font.widthOfTextAtSize(fee, 11), y, size: 11, font, color: TEXT });
    y -= 20;
  }
  y -= 2;
  page.drawLine({
    start: { x: MARGIN, y: y + 8 },
    end: { x: PAGE_WIDTH - MARGIN, y: y + 8 },
    thickness: 1,
    color: LINE,
  });
  y -= 10;
  const total = euro(params.totalCents);
  page.drawText("Totaal betaald", { x: MARGIN, y, size: 12, font: bold, color: TEXT });
  page.drawText(total, {
    x: PAGE_WIDTH - MARGIN - bold.widthOfTextAtSize(total, 12),
    y,
    size: 12,
    font: bold,
    color: TEXT,
  });
  y -= 34;

  const slotText = !isDelivery && params.pickupSlot ? safe(`Afhaaltijd: ${params.pickupSlot}`) : "";
  if (pickupLines.length > 0 || slotText) {
    page.drawText(isDelivery ? "Bezorgadres" : "Afhalen", { x: MARGIN, y, size: 11, font: bold, color: TEXT });
    y -= 16;
    if (slotText) {
      // Het tijdslot opvallend, boven de algemene afhaalinformatie.
      page.drawText(slotText, { x: MARGIN, y: y - 2, size: 13, font: bold, color: TEXT, maxWidth: contentWidth });
      y -= 22;
    }
    for (const l of pickupLines) {
      page.drawText(l, { x: MARGIN, y, size: 11, font, color: TEXT });
      y -= 15;
    }
    y -= 14;
  }

  const qrX = (PAGE_WIDTH - QR_SIZE) / 2;
  page.drawImage(qr, { x: qrX, y: y - QR_SIZE, width: QR_SIZE, height: QR_SIZE });
  y -= QR_SIZE + 18;
  const hint = isDelivery
    ? "Bewaar dit bewijs; de bezorger kan de code scannen."
    : "Laat deze code zien bij het afhalen.";
  page.drawText(hint, { x: (PAGE_WIDTH - font.widthOfTextAtSize(hint, 10)) / 2, y, size: 10, font, color: MUTED });

  return pdf.save();
}
