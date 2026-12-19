import "server-only";
import { prisma } from "../db";
import { decryptSettingValue, encryptSettingValue } from "./encryption";

export async function getSetting(organizationId: string, key: string): Promise<string | null> {
  const row = await prisma.setting.findUnique({ where: { organizationId_key: { organizationId, key } } });
  if (!row) return null;
  return decryptSettingValue(row.valueEncrypted);
}

export async function setSetting(
  organizationId: string,
  key: string,
  value: string,
  options: { isSecret?: boolean } = {},
): Promise<void> {
  const valueEncrypted = encryptSettingValue(value);
  await prisma.setting.upsert({
    where: { organizationId_key: { organizationId, key } },
    create: { organizationId, key, valueEncrypted, isSecret: options.isSecret ?? false },
    update: { valueEncrypted, isSecret: options.isSecret ?? false },
  });
}

export type MollieMode = "test" | "live";

const MOLLIE_MODE_SETTING = "mollie_mode";
const MOLLIE_TEST_KEY_SETTING = "mollie_test_api_key";
const MOLLIE_LIVE_KEY_SETTING = "mollie_live_api_key";

function settingKeyForMode(mode: MollieMode): string {
  return mode === "live" ? MOLLIE_LIVE_KEY_SETTING : MOLLIE_TEST_KEY_SETTING;
}

export async function getMollieMode(organizationId: string): Promise<MollieMode> {
  const stored = await getSetting(organizationId, MOLLIE_MODE_SETTING);
  return stored === "live" ? "live" : "test";
}

export async function setMollieMode(organizationId: string, mode: MollieMode): Promise<void> {
  await setSetting(organizationId, MOLLIE_MODE_SETTING, mode);
}

/** Fase 1/2: valt in test-modus terug op MOLLIE_TEST_API_KEY uit env zolang er nog geen
 * key via het instellingenscherm is opgeslagen (lokale ontwikkeling zonder UI-stap). */
export async function getMollieApiKey(organizationId: string): Promise<string> {
  const mode = await getMollieMode(organizationId);
  const stored = await getSetting(organizationId, settingKeyForMode(mode));
  if (stored) return stored;

  if (mode === "test") {
    const fallback = process.env.MOLLIE_TEST_API_KEY;
    if (fallback) return fallback;
  }

  throw new Error(
    `Geen Mollie-${mode}-API-key gevonden: zet 'm via het instellingenscherm` +
      (mode === "test" ? " of MOLLIE_TEST_API_KEY in .env voor lokale ontwikkeling." : "."),
  );
}

export async function setMollieApiKey(organizationId: string, mode: MollieMode, apiKey: string): Promise<void> {
  await setSetting(organizationId, settingKeyForMode(mode), apiKey, { isSecret: true });
}

/** Voor de instellingenpagina: laat zien of er al een key is opgeslagen, zonder de
 * waarde zelf terug te geven aan de browser. */
export async function hasMollieApiKey(organizationId: string, mode: MollieMode): Promise<boolean> {
  const stored = await getSetting(organizationId, settingKeyForMode(mode));
  return stored !== null;
}

const CONTACT_FORM_RECIPIENTS_SETTING = "contact_form_recipients";

/** Extra ontvangers (naast RESEND_FROM_EMAIL) voor het contactformulier, door het bestuur
 * zelf te beheren via /settings — geen geheime waarde, dus isSecret blijft op false. */
export async function getContactFormRecipients(organizationId: string): Promise<string[]> {
  const stored = await getSetting(organizationId, CONTACT_FORM_RECIPIENTS_SETTING);
  if (!stored) return [];
  return stored
    .split(",")
    .map((email) => email.trim())
    .filter(Boolean);
}

export async function setContactFormRecipients(organizationId: string, emails: string[]): Promise<void> {
  await setSetting(organizationId, CONTACT_FORM_RECIPIENTS_SETTING, emails.join(","));
}

const CART_REMINDER_SETTING = "cart_only_tickets_reminder";

export const DEFAULT_CART_REMINDER_TEXT =
  "Je hebt alleen tickets in jouw winkelwagen — vergeet je de feestartikelen niet? Denk aan een petje of waaier voor erbij.";

/** Tekst van de melding op de winkelwagenpagina wanneer de koper alleen tickets heeft en
 * het event ook feestartikelen verkoopt (cart-page-client.tsx) — door het bestuur zelf te
 * beheren via /settings, met de oorspronkelijke hardgecodeerde tekst als standaardwaarde
 * zolang er nog niets is opgeslagen. */
export async function getCartReminderText(organizationId: string): Promise<string> {
  const stored = await getSetting(organizationId, CART_REMINDER_SETTING);
  return stored ?? DEFAULT_CART_REMINDER_TEXT;
}

export async function setCartReminderText(organizationId: string, text: string): Promise<void> {
  await setSetting(organizationId, CART_REMINDER_SETTING, text);
}

const WHATSAPP_SHARE_MESSAGE_SETTING = "whatsapp_share_message";

export const DEFAULT_WHATSAPP_SHARE_MESSAGE_TEMPLATE =
  "Ik ga naar {{event_naam}}! Ga jij ook mee? Koop hier jouw kaartjes: {{ticketlink}}";

/** Sjabloon voor het bericht dat wa.me vooraf invult zodra iemand de "WhatsApp-knop" in een
 * mailing aanklikt (share-links.ts/bulk-campaign.ts) — door het bestuur zelf te beheren via
 * /settings, met {{event_naam}}/{{ticketlink}} als invulbare plekken. Facebook's sharer.php
 * heeft bewust geen tegenhanger: dat platform laat geen vooraf ingevulde tekst toe en pakt
 * zijn eigen voorbeeldkaart altijd van de Open Graph-tags van de gedeelde pagina (dus i.p.v.
 * hiervandaan is dat te sturen via de event-naam/-omschrijving zelf, zie [eventSlug]/layout.tsx). */
export async function getWhatsappShareMessageTemplate(organizationId: string): Promise<string> {
  const stored = await getSetting(organizationId, WHATSAPP_SHARE_MESSAGE_SETTING);
  return stored ?? DEFAULT_WHATSAPP_SHARE_MESSAGE_TEMPLATE;
}

export async function setWhatsappShareMessageTemplate(organizationId: string, text: string): Promise<void> {
  await setSetting(organizationId, WHATSAPP_SHARE_MESSAGE_SETTING, text);
}

/** Transactiekosten van Mollie per betaling: een vast bedrag plus een percentage van het bedrag. */
export interface TransactionFee {
  fixedCents: number;
  /** Percentage in honderdsten van een procent (1,8% = 180). */
  percentBasisPoints: number;
}

export interface DashboardCostSettings {
  /** Webshop (online betalingen via Mollie, bv. iDEAL). */
  online: TransactionFee;
  /** Kraam: kaartbetalingen met Tap to Pay. Contant kost niets. */
  stallCard: TransactionFee;
}

const DASHBOARD_COSTS_SETTING = "dashboard_costs";
const FIXED_COSTS_SETTING_PREFIX = "fixed_costs:";
const EMPTY_FEE: TransactionFee = { fixedCents: 0, percentBasisPoints: 0 };

function readFee(raw: unknown): TransactionFee {
  const r = (raw ?? {}) as Record<string, unknown>;
  const int = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
  return { fixedCents: int(r.fixedCents), percentBasisPoints: int(r.percentBasisPoints) };
}

/** Kosten voor het resultaat op het dashboard (admin → Instellingen → Kosten voor het dashboard). */
export async function getDashboardCostSettings(organizationId: string): Promise<DashboardCostSettings> {
  const stored = await getSetting(organizationId, DASHBOARD_COSTS_SETTING);
  if (!stored) return { online: EMPTY_FEE, stallCard: EMPTY_FEE };
  try {
    const raw = JSON.parse(stored) as Record<string, unknown>;
    return { online: readFee(raw.online), stallCard: readFee(raw.stallCard) };
  } catch {
    return { online: EMPTY_FEE, stallCard: EMPTY_FEE };
  }
}

export async function setDashboardCostSettings(organizationId: string, value: DashboardCostSettings): Promise<void> {
  await setSetting(organizationId, DASHBOARD_COSTS_SETTING, JSON.stringify(value));
}

/** Kosten van één betaling: vast bedrag + percentage (afgerond op centen). Gratis bestellingen kosten niets. */
export function transactionFeeCents(fee: TransactionFee, amountCents: number): number {
  if (amountCents <= 0) return 0;
  return fee.fixedCents + Math.round((amountCents * fee.percentBasisPoints) / 10000);
}

/** Totale vaste kosten van een evenement (kraamhuur, vergunning, drukwerk, ...), in centen. */
export async function getEventFixedCosts(organizationId: string, eventId: string): Promise<number> {
  const stored = await getSetting(organizationId, `${FIXED_COSTS_SETTING_PREFIX}${eventId}`);
  const n = Number(stored);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

export async function setEventFixedCosts(organizationId: string, eventId: string, cents: number): Promise<void> {
  await setSetting(organizationId, `${FIXED_COSTS_SETTING_PREFIX}${eventId}`, String(Math.max(0, Math.round(cents))));
}
