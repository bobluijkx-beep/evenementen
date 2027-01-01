"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import {
  prisma,
  importContacts,
  syncOrderContactsIntoAddressBook,
  logAudit,
  lookupDutchAddress,
  normalizeHouseNumber,
  normalizeHouseNumberAddition,
  normalizePhone,
  formatDutchName,
  isValidEmail,
  normalizeEmail,
  normalizePostcode,
} from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";

export interface ContactActionState {
  error?: string;
  message?: string;
}

export async function importContactsAction(
  _prevState: ContactActionState,
  formData: FormData,
): Promise<ContactActionState> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const rawText = String(formData.get("rows") ?? "");
  if (!rawText.trim()) return { error: "Plak eerst een of meer regels." };

  const result = await importContacts(actor.organizationId, rawText);

  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "contacts_imported",
    entityType: "contact",
    entityId: actor.organizationId,
    metadata: { ...result },
  });

  revalidatePath("/contacts");

  const parts = [`${result.imported} contact${result.imported === 1 ? "" : "en"} geïmporteerd.`];
  if (result.skippedOptOut > 0) parts.push(`${result.skippedOptOut} overgeslagen (afgemeld).`);
  if (result.skippedInvalid > 0) parts.push(`${result.skippedInvalid} regel(s) overgeslagen (ongeldig).`);
  return { message: parts.join(" ") };
}

export async function syncOrderContactsAction(
  _prevState: ContactActionState,
  _formData: FormData,
): Promise<ContactActionState> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const result = await syncOrderContactsIntoAddressBook(actor.organizationId);

  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "contacts_synced_from_orders",
    entityType: "contact",
    entityId: actor.organizationId,
    metadata: { ...result },
  });

  revalidatePath("/contacts");
  return { message: `${result.added} opt-in koper${result.added === 1 ? "" : "s"} in het adresboek bijgewerkt.` };
}

/** Bewerkt naam/e-mailadres van één contact. E-mailadres wijzigen kan botsen met een ander
 * bestaand contact van dezelfde organisatie (uniek per organizationId+email) — dan een
 * duidelijke foutmelding i.p.v. een kale Prisma-crash. */
/** Straat en plaats bij postcode + huisnummer (adresblok in het contactformulier). */
export async function lookupContactAddress(
  postcode: string,
  houseNumber: string,
): Promise<
  { status: "found"; street: string; city: string; additions: string[] } | { status: "notfound" } | { status: "error" }
> {
  await requireStaffRole(["ADMIN", "EDITOR"]);
  try {
    const result = await lookupDutchAddress(String(postcode), String(houseNumber));
    return result
      ? { status: "found", street: result.street, city: result.city, additions: result.additions }
      : { status: "notfound" };
  } catch (err) {
    console.error("Adres opzoeken mislukt", err);
    return { status: "error" };
  }
}

export async function updateContact(_prevState: ContactActionState, formData: FormData): Promise<ContactActionState> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const id = String(formData.get("id") ?? "");
  const name = formatDutchName(String(formData.get("name") ?? "")).slice(0, 100);
  const email = normalizeEmail(String(formData.get("email") ?? ""));

  if (!name) return { error: "Vul een naam in." };
  if (!isValidEmail(email)) return { error: "Vul een geldig e-mailadres in, bijvoorbeeld naam@voorbeeld.nl." };

  // Telefoon en adres zijn optioneel; een adres is alles of niets.
  const phoneRaw = String(formData.get("phone") ?? "").trim();
  const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
  if (phoneRaw && !phone)
    return {
      error: "Telefoonnummer: 10 cijfers die beginnen met 0, bijvoorbeeld 0612345678 (buitenlands: met + en landcode).",
    };
  const postcodeRaw = String(formData.get("postcode") ?? "").trim();
  const houseNumberRaw = String(formData.get("houseNumber") ?? "").trim();
  const street = formatDutchName(String(formData.get("street") ?? "")).slice(0, 100);
  const city = formatDutchName(String(formData.get("city") ?? "")).slice(0, 80);
  const anyAddress = !!(postcodeRaw || houseNumberRaw || street || city);
  const postcode = postcodeRaw ? normalizePostcode(postcodeRaw) : null;
  const houseNumber = houseNumberRaw ? normalizeHouseNumber(houseNumberRaw) : null;
  if (anyAddress && (!postcode || !houseNumber || !street || !city)) {
    return { error: "Vul het adres volledig in (postcode, huisnummer, straat en plaats) of laat het helemaal leeg." };
  }
  const address = anyAddress
    ? {
        postcode,
        houseNumber,
        houseNumberAddition: normalizeHouseNumberAddition(String(formData.get("houseNumberAddition") ?? "")) || null,
        street,
        city,
      }
    : { postcode: null, houseNumber: null, houseNumberAddition: null, street: null, city: null };

  const existing = await prisma.contact.findUnique({ where: { id } });
  if (!existing || existing.organizationId !== actor.organizationId) return { error: "Contact niet gevonden." };

  const duplicate = await prisma.contact.findUnique({
    where: { organizationId_email: { organizationId: actor.organizationId, email } },
  });
  if (duplicate && duplicate.id !== id) {
    return { error: `Er bestaat al een contact met dit e-mailadres (${duplicate.name}).` };
  }

  await prisma.contact.update({ where: { id }, data: { name, email, phone, ...address } });

  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "contact_updated",
    entityType: "contact",
    entityId: id,
    metadata: { name, email },
  });

  redirect("/contacts");
}

/** Zelfde patroon als reactivateEmailSubscription in orders/actions.ts. */
export async function reactivateContact(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const email = String(formData.get("email") ?? "").trim();
  if (!email) return;

  await prisma.emailOptOut.deleteMany({ where: { email: { equals: email, mode: "insensitive" } } });

  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "email_optout_cleared",
    entityType: "email_opt_out",
    entityId: email,
  });

  revalidatePath("/contacts");
}
