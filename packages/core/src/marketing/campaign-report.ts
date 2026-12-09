import "server-only";
import { prisma } from "../db";
import { CAMPAIGN_CHANNELS, CAMPAIGN_CHANNEL_LABELS, referrerLabel } from "../utils/campaign";
import { getUniqueClickCounts } from "./click-tracking";

/* Overzicht "waar komen de bestellingen vandaan" (admin → Campagnelinks). Alleen betaalde, actieve
 * bestellingen tellen. Per bestelling één herkomst, in deze volgorde: campagnelink (laatste klik) →
 * mailing ({{ticketlink}}) → website waar de koper vandaan kwam → rechtstreeks. */

export interface CampaignReportRow {
  key: string;
  label: string;
  /** Bv. de datum van het bericht of de mailing. */
  detail?: string;
  /** Campagnelink (voor bewerken/QR); ontbreekt bij mailings, herkomst en kraam. */
  linkId?: string;
  /** Klikken op de link of mailing; null = niet gemeten (herkomst, kraam). */
  clicks: number | null;
  /** Unieke klikken (zelfde apparaat of internetadres telt één keer); null = niet gemeten. */
  uniqueClicks: number | null;
  orders: number;
  totalCents: number;
  donationCents: number;
  /** Aantal stuks per product-id. */
  quantities: Record<string, number>;
}

export interface CampaignReportGroup {
  key: string;
  label: string;
  rows: CampaignReportRow[];
  total: CampaignReportRow;
}

export interface CampaignReport {
  /** Producten met verkopen (kolommen), in de volgorde van de webshop. */
  products: { id: string; name: string }[];
  groups: CampaignReportGroup[];
  onlineTotal: CampaignReportRow;
  stall: CampaignReportRow;
  grandTotal: CampaignReportRow;
}

function emptyRow(
  key: string,
  label: string,
  clicks: number | null = null,
  uniqueClicks: number | null = null,
): CampaignReportRow {
  return { key, label, clicks, uniqueClicks, orders: 0, totalCents: 0, donationCents: 0, quantities: {} };
}

function addInto(target: CampaignReportRow, source: CampaignReportRow) {
  if (source.clicks !== null) target.clicks = (target.clicks ?? 0) + source.clicks;
  if (source.uniqueClicks !== null) target.uniqueClicks = (target.uniqueClicks ?? 0) + source.uniqueClicks;
  target.orders += source.orders;
  target.totalCents += source.totalCents;
  target.donationCents += source.donationCents;
  for (const [id, qty] of Object.entries(source.quantities)) target.quantities[id] = (target.quantities[id] ?? 0) + qty;
}

function sumRows(key: string, label: string, rows: CampaignReportRow[]): CampaignReportRow {
  const total = emptyRow(
    key,
    label,
    rows.some((r) => r.clicks !== null) ? 0 : null,
    rows.some((r) => r.uniqueClicks !== null) ? 0 : null,
  );
  for (const row of rows) addInto(total, row);
  return total;
}

const dateLabel = (d: Date) =>
  d.toLocaleDateString("nl-NL", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Amsterdam" });

export async function getCampaignReport(eventId: string): Promise<CampaignReport> {
  const [links, mailings, orders, stallSales, products, unique] = await Promise.all([
    prisma.campaignLink.findMany({
      where: { eventId },
      orderBy: [{ postedOn: "asc" }, { createdAt: "asc" }],
    }),
    prisma.emailCampaign.findMany({
      where: { eventId },
      select: { id: true, subject: true, createdAt: true, sentCount: true, clickCount: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.order.findMany({
      where: { eventId, status: "PAID", isVisible: true },
      select: {
        totalCents: true,
        campaignLinkId: true,
        mailingCampaignId: true,
        referrerHost: true,
        items: {
          select: { productId: true, quantity: true, unitPriceCents: true, product: { select: { kind: true } } },
        },
      },
    }),
    prisma.stallSale.findMany({
      where: { eventId, voidedAt: null, isVisible: true },
      select: {
        totalCents: true,
        items: { select: { productId: true, quantity: true, lineCents: true, product: { select: { kind: true } } } },
      },
    }),
    prisma.product.findMany({
      where: { eventId, kind: { not: "DONATION" } },
      orderBy: [{ kind: "asc" }, { priceCents: "asc" }],
      select: { id: true, name: true },
    }),
    getUniqueClickCounts(eventId),
  ]);

  const linkRows = new Map(
    links.map((l) => [
      l.id,
      {
        ...emptyRow(`link-${l.id}`, l.name, l.clickCount, unique.get(`link:${l.id}`) ?? 0),
        detail: l.postedOn ? dateLabel(l.postedOn) : undefined,
        linkId: l.id,
      } as CampaignReportRow,
    ]),
  );
  const mailingRows = new Map(
    mailings.map((m) => [
      m.id,
      {
        ...emptyRow(`mailing-${m.id}`, `Mailing: ${m.subject}`, m.clickCount, unique.get(`mailing:${m.id}`) ?? 0),
        detail: dateLabel(m.createdAt),
      } as CampaignReportRow,
    ]),
  );
  const referrerRows = new Map<string, CampaignReportRow>();

  for (const order of orders) {
    let row = order.campaignLinkId ? linkRows.get(order.campaignLinkId) : undefined;
    if (!row && order.mailingCampaignId) row = mailingRows.get(order.mailingCampaignId);
    if (!row) {
      const label = referrerLabel(order.referrerHost);
      row = referrerRows.get(label);
      if (!row) {
        row = emptyRow(`ref-${label}`, label);
        referrerRows.set(label, row);
      }
    }
    row.orders += 1;
    row.totalCents += order.totalCents;
    for (const item of order.items) {
      if (item.product.kind === "DONATION") row.donationCents += item.unitPriceCents * item.quantity;
      else row.quantities[item.productId] = (row.quantities[item.productId] ?? 0) + item.quantity;
    }
  }

  const groups: CampaignReportGroup[] = [];
  for (const channel of CAMPAIGN_CHANNELS) {
    const rows = links.filter((l) => l.channel === channel).map((l) => linkRows.get(l.id)!);
    if (channel === "NEWSLETTER") {
      // Mailings uit de eigen nieuwsbrieffunctie: verstuurd of met bestellingen.
      rows.push(
        ...mailings.map((m) => mailingRows.get(m.id)!).filter((r, i) => mailings[i].sentCount > 0 || r.orders > 0),
      );
    }
    if (rows.length === 0) continue;
    const label = CAMPAIGN_CHANNEL_LABELS[channel];
    groups.push({ key: channel, label, rows, total: sumRows(`total-${channel}`, `Totaal ${label}`, rows) });
  }
  const direct = [...referrerRows.values()].sort((a, b) => b.orders - a.orders);
  if (direct.length > 0) {
    groups.push({
      key: "DIRECT",
      label: "Zonder campagnelink",
      rows: direct,
      total: sumRows("total-direct", "Totaal zonder campagnelink", direct),
    });
  }

  const onlineTotal = sumRows(
    "online",
    "Totaal online",
    groups.map((g) => g.total),
  );

  const stall = emptyRow("stall", "Kraam (verkoop ter plekke)");
  for (const sale of stallSales) {
    stall.orders += 1;
    stall.totalCents += sale.totalCents;
    for (const item of sale.items) {
      if (item.product.kind === "DONATION") stall.donationCents += item.lineCents;
      else stall.quantities[item.productId] = (stall.quantities[item.productId] ?? 0) + item.quantity;
    }
  }
  const grandTotal = sumRows("grand", "Totaal (online + kraam)", [onlineTotal, stall]);

  return {
    products: products.filter((p) => (grandTotal.quantities[p.id] ?? 0) > 0),
    groups,
    onlineTotal,
    stall,
    grandTotal,
  };
}

/** Het overzicht als CSV (puntkomma's en komma als decimaalteken, zodat Excel NL het goed opent). */
export function campaignReportCsv(report: CampaignReport): string {
  const euro = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
  const cell = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const header = [
    "Kanaal",
    "Bericht / herkomst",
    "Datum",
    "Klikken",
    "Unieke klikken",
    "Bestellingen",
    "Omzet (€)",
    "Waarvan donaties (€)",
    "Omzet per unieke klik (€)",
    ...report.products.map((p) => p.name),
  ];
  const line = (group: string, row: CampaignReportRow) =>
    [
      group,
      row.label,
      row.detail ?? "",
      row.clicks === null ? "" : String(row.clicks),
      row.uniqueClicks === null ? "" : String(row.uniqueClicks),
      String(row.orders),
      euro(row.totalCents),
      euro(row.donationCents),
      row.uniqueClicks ? euro(Math.round(row.totalCents / row.uniqueClicks)) : "",
      ...report.products.map((p) => String(row.quantities[p.id] ?? 0)),
    ]
      .map(cell)
      .join(";");
  const lines = [header.map(cell).join(";")];
  for (const group of report.groups) {
    for (const row of group.rows) lines.push(line(group.label, row));
    lines.push(line(group.label, group.total));
  }
  lines.push(line("", report.onlineTotal), line("Kraam", report.stall), line("", report.grandTotal));
  return `﻿${lines.join("\r\n")}\r\n`;
}
