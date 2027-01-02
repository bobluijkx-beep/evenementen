"use server";

import { redirect } from "next/navigation";
import {
  prisma,
  createStallInvoice,
  addStallInvoiceCustomer,
  sendStallInvoiceEmail,
  InvoiceSettingsIncompleteError,
  isValidEmail,
  normalizeEmail,
} from "@lions/core";
import { getScannerActor } from "@/lib/actor";

export interface InvoiceFormState {
  error?: string;
  sent?: string;
}

async function requireStaff() {
  const actor = await getScannerActor();
  if (!actor || actor.kind !== "staff") throw new Error("Alleen voor verkopers.");
  return actor.staff;
}

/** Maakt de factuur bij een kraamverkoop (en mailt hem meteen als er een e-mailadres is ingevuld). */
export async function createInvoiceAction(_prev: InvoiceFormState, formData: FormData): Promise<InvoiceFormState> {
  const staff = await requireStaff();
  const clientId = String(formData.get("clientId") ?? "");
  const sale = await prisma.stallSale.findUnique({ where: { clientId }, select: { id: true, eventId: true } });
  if (!sale || sale.eventId !== staff.eventId) return { error: "Verkoop niet gevonden." };

  const customerName = String(formData.get("customerName") ?? "").trim();
  if (!customerName) return { error: "Vul de naam van het bedrijf of de koper in." };
  const emailRaw = normalizeEmail(String(formData.get("email") ?? ""));
  if (emailRaw && !isValidEmail(emailRaw)) return { error: "Vul een geldig e-mailadres in, of laat het leeg." };

  let invoiceId: string;
  try {
    const invoice = await createStallInvoice({
      saleId: sale.id,
      createdBy: staff.name,
      customer: {
        customerName,
        contactName: String(formData.get("contactName") ?? ""),
        customerAddress: String(formData.get("customerAddress") ?? "").replace(/\r\n/g, "\n"),
        vatNumber: String(formData.get("vatNumber") ?? "")
          .replace(/\s/g, "")
          .toUpperCase(),
        reference: String(formData.get("reference") ?? ""),
        email: emailRaw || null,
      },
    });
    invoiceId = invoice.id;
  } catch (err) {
    if (err instanceof InvoiceSettingsIncompleteError) return { error: err.message };
    console.error("Factuur maken mislukt", err);
    return { error: err instanceof Error ? err.message : "Factuur maken lukte niet." };
  }

  let mailed = "";
  if (emailRaw) {
    const result = await sendStallInvoiceEmail(invoiceId, emailRaw).catch(() => ({ ok: false }));
    mailed = result.ok ? "?gemaild=1" : "?gemaild=0";
  }
  redirect(`/kassa/factuur/${invoiceId}${mailed}`);
}

/** Zet naam/bedrijf van de koper op een factuur die zonder klantgegevens is gemaakt (kan één keer). */
export async function addCustomerAction(_prev: InvoiceFormState, formData: FormData): Promise<InvoiceFormState> {
  const staff = await requireStaff();
  const invoiceId = String(formData.get("invoiceId") ?? "");
  const invoice = await prisma.stallInvoice.findUnique({ where: { id: invoiceId }, select: { eventId: true } });
  if (!invoice || invoice.eventId !== staff.eventId) return { error: "Factuur niet gevonden." };
  const customerName = String(formData.get("customerName") ?? "").trim();
  if (!customerName) return { error: "Vul de naam van het bedrijf of de koper in." };
  const ok = await addStallInvoiceCustomer(invoiceId, {
    customerName,
    contactName: String(formData.get("contactName") ?? ""),
    customerAddress: String(formData.get("customerAddress") ?? "").replace(/\r\n/g, "\n"),
    vatNumber: String(formData.get("vatNumber") ?? "")
      .replace(/\s/g, "")
      .toUpperCase(),
    reference: String(formData.get("reference") ?? ""),
  });
  if (!ok) return { error: "Op deze factuur staan al gegevens van de koper." };
  redirect(`/kassa/factuur/${invoiceId}?gegevens=1`);
}

/** Mailt een bestaande factuur (naar het ingevulde adres). */
export async function emailInvoiceAction(_prev: InvoiceFormState, formData: FormData): Promise<InvoiceFormState> {
  const staff = await requireStaff();
  const invoiceId = String(formData.get("invoiceId") ?? "");
  const invoice = await prisma.stallInvoice.findUnique({ where: { id: invoiceId }, select: { eventId: true } });
  if (!invoice || invoice.eventId !== staff.eventId) return { error: "Factuur niet gevonden." };
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  if (!isValidEmail(email)) return { error: "Vul een geldig e-mailadres in, bijvoorbeeld naam@bedrijf.nl." };
  const result = await sendStallInvoiceEmail(invoiceId, email);
  if (!result.ok) return { error: result.error ?? "Versturen lukte niet." };
  return { sent: email };
}
