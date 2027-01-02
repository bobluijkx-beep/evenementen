"use server";

import { revalidatePath } from "next/cache";
import {
  setMollieMode,
  setMollieApiKey,
  setContactFormRecipients,
  setCartReminderText,
  setWhatsappShareMessageTemplate,
  setDashboardCostSettings,
  setEventFixedCosts,
  prisma,
  logAudit,
  setWorkingYear,
  prepareNextYear,
  loadEventYearInfo,
  savePowderedSugarConfig,
  saveInvoiceSettings,
  readInvoiceSettings,
  type MollieMode,
} from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface SettingsFormState {
  error?: string;
  success?: boolean;
}

export async function updateMollieSettings(
  _prevState: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);

  const mode = String(formData.get("mode") ?? "test") as MollieMode;
  if (mode !== "test" && mode !== "live") {
    return { error: "Ongeldige modus." };
  }

  const testKey = String(formData.get("testKey") ?? "").trim();
  const liveKey = String(formData.get("liveKey") ?? "").trim();

  if (testKey && !testKey.startsWith("test_")) {
    return { error: "Test-API-key moet beginnen met 'test_'." };
  }
  if (liveKey && !liveKey.startsWith("live_")) {
    return { error: "Live-API-key moet beginnen met 'live_'." };
  }

  await setMollieMode(actor.organizationId, mode);
  if (testKey) await setMollieApiKey(actor.organizationId, "test", testKey);
  if (liveKey) await setMollieApiKey(actor.organizationId, "live", liveKey);

  // Nooit de sleutel zelf loggen — alleen dát er iets gewijzigd is.
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "mollie_settings_updated",
    entityType: "settings",
    entityId: actor.organizationId,
    metadata: { mode, testKeyChanged: Boolean(testKey), liveKeyChanged: Boolean(liveKey) },
  });

  revalidatePath("/settings");
  return { success: true };
}

export async function updateCartReminderText(
  _prevState: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);

  const text = String(formData.get("text") ?? "").trim();
  if (!text) {
    return { error: "Vul een tekst in." };
  }

  await setCartReminderText(actor.organizationId, text);

  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "cart_reminder_text_updated",
    entityType: "settings",
    entityId: actor.organizationId,
    metadata: {},
  });

  revalidatePath("/settings");
  return { success: true };
}

export async function updateWhatsappShareMessage(
  _prevState: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);

  const text = String(formData.get("text") ?? "").trim();
  if (!text) {
    return { error: "Vul een tekst in." };
  }

  await setWhatsappShareMessageTemplate(actor.organizationId, text);

  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "whatsapp_share_message_updated",
    entityType: "settings",
    entityId: actor.organizationId,
    metadata: {},
  });

  revalidatePath("/settings");
  return { success: true };
}

export async function updateContactFormRecipients(
  _prevState: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);

  const emails = String(formData.get("recipients") ?? "")
    .split(/[\n,]/)
    .map((email) => email.trim())
    .filter(Boolean);

  const invalid = emails.find((email) => !EMAIL_PATTERN.test(email));
  if (invalid) {
    return { error: `Ongeldig e-mailadres: ${invalid}` };
  }

  await setContactFormRecipients(actor.organizationId, emails);

  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "contact_form_recipients_updated",
    entityType: "settings",
    entityId: actor.organizationId,
    metadata: { count: emails.length },
  });

  revalidatePath("/settings");
  return { success: true };
}

/** "1,25" / "1.25" / "€ 1,25" → 125 (centen); leeg = 0; ongeldig = null. */
function parseEuroCents(raw: FormDataEntryValue | null): number | null {
  const text = String(raw ?? "")
    .replace(/[€\s]/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "")
    .replace(",", ".");
  if (!text) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  return Math.round(Number(text) * 100);
}

/** "1,8" → 180 (honderdsten van een procent); leeg = 0; ongeldig of boven 20% = null. */
function parsePercentBasisPoints(raw: FormDataEntryValue | null): number | null {
  const text = String(raw ?? "")
    .replace(/[%\s]/g, "")
    .replace(",", ".");
  if (!text) return 0;
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const bp = Math.round(Number(text) * 100);
  return bp > 2000 ? null : bp;
}

export async function updateDashboardCosts(
  _prevState: SettingsFormState,
  formData: FormData,
): Promise<SettingsFormState> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const onlineFixed = parseEuroCents(formData.get("onlineFixed"));
  const onlinePercent = parsePercentBasisPoints(formData.get("onlinePercent"));
  const stallFixed = parseEuroCents(formData.get("stallFixed"));
  const stallPercent = parsePercentBasisPoints(formData.get("stallPercent"));
  if (onlineFixed === null || stallFixed === null) return { error: "Vul een bedrag in als 0,29." };
  if (onlinePercent === null || stallPercent === null) return { error: "Vul een percentage in als 1,8 (max. 20)." };

  const events = await prisma.event.findMany({
    where: { organizationId: actor.organizationId },
    select: { id: true },
  });
  const fixedCosts: { eventId: string; cents: number }[] = [];
  for (const event of events) {
    if (!formData.has(`fixed_${event.id}`)) continue;
    const cents = parseEuroCents(formData.get(`fixed_${event.id}`));
    if (cents === null) return { error: "Vaste kosten: vul een bedrag in als 250 of 250,00." };
    fixedCosts.push({ eventId: event.id, cents });
  }

  await setDashboardCostSettings(actor.organizationId, {
    online: { fixedCents: onlineFixed, percentBasisPoints: onlinePercent },
    stallCard: { fixedCents: stallFixed, percentBasisPoints: stallPercent },
  });
  for (const f of fixedCosts) await setEventFixedCosts(actor.organizationId, f.eventId, f.cents);

  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "dashboard_costs_updated",
    entityType: "settings",
    entityId: actor.organizationId,
    metadata: { onlineFixed, onlinePercent, stallFixed, stallPercent, fixedCosts },
  });
  revalidatePath("/settings");
  revalidatePath("/");
  return { success: true };
}

/** Werkjaar kiezen: de evenementen van dat jaar actief in de admin, de andere jaren archief. */
export async function changeWorkingYear(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const actor = await requireStaffRole(["ADMIN"]);
  const year = Number(formData.get("year"));
  if (!Number.isInteger(year)) return { error: "Kies een jaar." };
  try {
    await setWorkingYear(actor.organizationId, year, actor.id);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Wisselen van werkjaar mislukt." };
  }
  revalidatePath("/", "layout");
  return { success: true };
}

/** "Zet <jaar> klaar": de jaarlijkse evenementen naar volgend jaar kopiëren; dat jaar wordt het werkjaar. */
export async function prepareNextYearAction(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const actor = await requireStaffRole(["ADMIN"]);
  const info = await loadEventYearInfo(actor.organizationId);
  if (String(info.nextYear) !== String(formData.get("year"))) {
    return { error: "De pagina is verouderd; laad hem opnieuw." };
  }
  try {
    await prepareNextYear(actor.organizationId, actor.id);
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Klaarzetten mislukt." };
  }
  revalidatePath("/", "layout");
  return { success: true };
}

/** Poedersuiker bij online bestellingen, per evenement: aan/uit, 1 zakje per x oliebollen, prijs (0 = gratis). */
export async function updatePowderedSugar(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const event = await prisma.event.findFirst({
    where: { id: String(formData.get("eventId") ?? ""), organizationId: actor.organizationId },
    select: { id: true, organizationId: true, products: { select: { id: true } } },
  });
  if (!event) return { error: "Evenement niet gevonden." };
  const perUnits = Number(formData.get("perUnits"));
  if (!Number.isInteger(perUnits) || perUnits < 1 || perUnits > 1000) {
    return { error: "Aantal oliebollen per zakje: een heel getal van 1 tot 1000." };
  }
  const priceCents = parseEuroCents(formData.get("price"));
  if (priceCents === null || priceCents > 10_000) return { error: "Vul een prijs in als 0,00 of 0,50." };
  const own = new Set(event.products.map((p) => p.id));
  const productIds = formData
    .getAll("productIds")
    .map(String)
    .filter((id) => own.has(id));
  const enabled = formData.get("enabled") === "on";
  if (enabled && productIds.length === 0) return { error: "Kies minstens één product dat meetelt." };

  const config = { enabled, perUnits, priceCents, productIds };
  await savePowderedSugarConfig(event, config);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "powdered_sugar_updated",
    entityType: "event",
    entityId: event.id,
    metadata: config,
  });
  revalidatePath("/settings");
  return { success: true };
}

/** Gegevens van de club op facturen bij kraamverkopen (kraam-app → Factuur kraambetaling). */
export async function updateInvoiceSettings(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const get = (k: string) => String(formData.get(k) ?? "");
  const settings = readInvoiceSettings(
    JSON.stringify({
      name: get("name"),
      address: get("address").replace(/\r\n/g, "\n"),
      email: get("email").toLowerCase(),
      kvk: get("kvk").replace(/\s/g, ""),
      vatNumber: get("vatNumber").replace(/\s/g, "").toUpperCase(),
      iban: get("iban").toUpperCase(),
      prefix: get("prefix"),
      vatMode: get("vatMode"),
      vatRatePercent: Number(get("vatRatePercent")),
      vatNote: get("vatNote"),
      footer: get("footer"),
      requireCustomerDetails: formData.get("requireCustomerDetails") === "on",
    }),
  );
  if (!settings.address) return { error: "Vul het adres van de club in: dat is verplicht op een factuur." };
  if (settings.kvk && !/^\d{8}$/.test(settings.kvk)) return { error: "KvK-nummer: 8 cijfers." };
  if (settings.vatMode === "included" && !settings.vatNumber) {
    return { error: "Met btw op de factuur is ook het btw-nummer van de club nodig." };
  }
  await saveInvoiceSettings(actor.organizationId, settings);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "stall_invoice_settings_updated",
    entityType: "settings",
    entityId: actor.organizationId,
    metadata: { ...settings },
  });
  revalidatePath("/settings");
  return { success: true };
}
