import "server-only";
import { prisma } from "../db";
import { formatDutchName, isValidEmail, normalizeCustomerPhone, normalizeEmail } from "../utils/customer-format";

/** Haalt alle e-mailadressen op die zich hebben afgemeld — nooit als contact in het
 * adresboek, ongeacht bron (zie ook segment.ts, dat dezelfde tabel nogmaals checkt vlak
 * vóór verzending voor het geval iemand zich ná import/sync afmeldt). */
async function getOptedOutEmails(): Promise<Set<string>> {
  const optOuts = await prisma.emailOptOut.findMany({ select: { email: true } });
  return new Set(optOuts.map((o) => o.email.toLowerCase()));
}

export interface ImportContactsResult {
  imported: number;
  skippedInvalid: number;
  skippedOptOut: number;
}

/** Verwerkt geplakte CSV-regels ("Naam,e-mailadres" per regel) tot Contact-rijen met
 * bron IMPORT. Ongeldige regels (geen komma, geen geldig e-mailadres) en afgemelde
 * adressen worden overgeslagen i.p.v. de hele import te laten falen — bij een import uit
 * een externe database is een paar rommelige regels eerder regel dan uitzondering. */
export async function importContacts(organizationId: string, rawText: string): Promise<ImportContactsResult> {
  const optedOut = await getOptedOutEmails();

  const rows = new Map<string, string>(); // email -> naam, laatste regel wint bij duplicaten in dezelfde import
  let skippedInvalid = 0;
  let skippedOptOut = 0;

  for (const line of rawText.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const commaIndex = trimmed.indexOf(",");
    if (commaIndex === -1) {
      skippedInvalid++;
      continue;
    }
    const name = formatDutchName(trimmed.slice(0, commaIndex));
    const email = normalizeEmail(trimmed.slice(commaIndex + 1));
    if (!name || !isValidEmail(email)) {
      skippedInvalid++;
      continue;
    }
    if (optedOut.has(email)) {
      skippedOptOut++;
      continue;
    }
    rows.set(email, name);
  }

  for (const [email, name] of rows) {
    await prisma.contact.upsert({
      where: { organizationId_email: { organizationId, email } },
      create: { organizationId, email, name, source: "IMPORT" },
      update: { name },
    });
  }

  return { imported: rows.size, skippedInvalid, skippedOptOut };
}

/** Vult het adresboek aan met iedereen die ooit een betaalde bestelling heeft geplaatst
 * (over alle events van deze organisatie heen, niet alleen het huidige) en zich niet heeft
 * afgemeld — bron ORDER. Bestaat een e-mailadres al (uit een eerdere import of sync), dan
 * wordt alleen de naam bijgewerkt; de oorspronkelijke bron blijft staan (puur informatief,
 * geen gedrag hangt ervan af). */
export async function syncOrderContactsIntoAddressBook(organizationId: string): Promise<{ added: number }> {
  const [orders, optedOut] = await Promise.all([
    prisma.order.findMany({
      where: { status: "PAID", event: { organizationId } },
      select: {
        buyerName: true,
        buyerEmail: true,
        buyerPhone: true,
        isDelivery: true,
        deliveryStreet: true,
        deliveryHouseNumber: true,
        deliveryHouseNumberAddition: true,
        deliveryPostcode: true,
        deliveryCity: true,
      },
      orderBy: { createdAt: "asc" },
    }),
    getOptedOutEmails(),
  ]);

  // Oplopend gesorteerd, dus de laatste bestelling wint. Telefoon en adres alleen overnemen uit een
  // bestelling waarin ze echt zijn ingevuld (een latere afhaalbestelling wist een bekend adres niet).
  type Row = {
    name: string;
    phone?: string;
    address?: {
      street: string;
      houseNumber: string;
      houseNumberAddition: string | null;
      postcode: string;
      city: string;
    };
  };
  const byEmail = new Map<string, Row>();
  for (const order of orders) {
    const email = normalizeEmail(order.buyerEmail);
    if (!isValidEmail(email) || optedOut.has(email)) continue;
    const name = formatDutchName(order.buyerName);
    const row: Row = byEmail.get(email) ?? { name };
    row.name = name;
    if (order.buyerPhone) row.phone = normalizeCustomerPhone(order.buyerPhone) ?? order.buyerPhone;
    if (
      order.isDelivery &&
      order.deliveryStreet &&
      order.deliveryHouseNumber &&
      order.deliveryPostcode &&
      order.deliveryCity
    ) {
      row.address = {
        street: order.deliveryStreet,
        houseNumber: order.deliveryHouseNumber,
        houseNumberAddition: order.deliveryHouseNumberAddition,
        postcode: order.deliveryPostcode,
        city: order.deliveryCity,
      };
    }
    byEmail.set(email, row);
  }

  for (const [email, row] of byEmail) {
    const extra = { ...(row.phone ? { phone: row.phone } : {}), ...(row.address ?? {}) };
    await prisma.contact.upsert({
      where: { organizationId_email: { organizationId, email } },
      create: { organizationId, email, name: row.name, source: "ORDER", ...extra },
      update: { name: row.name, ...extra },
    });
  }

  return { added: byEmail.size };
}

export async function getContactStats(
  organizationId: string,
): Promise<{ total: number; fromOrders: number; fromImport: number }> {
  const [total, fromOrders, fromImport] = await Promise.all([
    prisma.contact.count({ where: { organizationId } }),
    prisma.contact.count({ where: { organizationId, source: "ORDER" } }),
    prisma.contact.count({ where: { organizationId, source: "IMPORT" } }),
  ]);
  return { total, fromOrders, fromImport };
}

const CONTACT_LIST_LIMIT = 500;

export interface ContactListItem {
  id: string;
  name: string;
  email: string;
  source: "ORDER" | "IMPORT";
  phone: string | null;
  city: string | null;
  optedOut: boolean;
}

export async function listContacts(
  organizationId: string,
): Promise<{ contacts: ContactListItem[]; truncated: boolean }> {
  const [rows, optedOut] = await Promise.all([
    prisma.contact.findMany({
      where: { organizationId },
      orderBy: { name: "asc" },
      take: CONTACT_LIST_LIMIT + 1,
      select: { id: true, name: true, email: true, source: true, phone: true, city: true },
    }),
    getOptedOutEmails(),
  ]);

  const contacts = rows
    .slice(0, CONTACT_LIST_LIMIT)
    .map((c) => ({ ...c, optedOut: optedOut.has(c.email.toLowerCase()) }));
  return { contacts, truncated: rows.length > CONTACT_LIST_LIMIT };
}
