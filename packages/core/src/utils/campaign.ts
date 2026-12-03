/* Campagnelinks (admin → Campagnelinks): kanalen, cookies en de herkomst van bezoekers. Zonder imports
 * en zonder "server-only": ook de webshop (client) en de adminformulieren gebruiken dit. */

export const CAMPAIGN_CHANNELS = [
  "INSTAGRAM",
  "FACEBOOK",
  "WHATSAPP",
  "NEWSLETTER",
  "EMAIL",
  "FLYER",
  "OTHER",
] as const;
export type CampaignChannelKey = (typeof CAMPAIGN_CHANNELS)[number];

export const CAMPAIGN_CHANNEL_LABELS: Record<CampaignChannelKey, string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  WHATSAPP: "WhatsApp",
  NEWSLETTER: "Nieuwsbrief (eigen mailings)",
  EMAIL: "E-mail / nieuwsbrief van anderen",
  FLYER: "Flyer / poster",
  OTHER: "Overig",
};

/** Kanalen om een link voor aan te maken. NEWSLETTER niet: mailings uit de eigen nieuwsbrieffunctie
 * (admin → Mailings) worden al via {{ticketlink}} gemeten en staan vanzelf in die groep van het overzicht. */
export const CAMPAIGN_LINK_CHANNELS = CAMPAIGN_CHANNELS.filter((c) => c !== "NEWSLETTER");

/** Cookie met de id van de laatst aangeklikte campagnelink (gezet door /k/<code>). */
export const CAMPAIGN_LINK_COOKIE = "lions_link";
/** Cookie met de id van de laatst aangeklikte mailing ({{ticketlink}}, /tickets/<code>). */
export const MAILING_REF_COOKIE = "feest_ref";
/** Cookie met de website waar een bezoeker zonder campagnelink vandaan kwam (document.referrer). */
export const REFERRER_COOKIE = "lions_src";
export const ATTRIBUTION_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** Korte code voor /k/<code>: kleine letters, cijfers en streepjes, 3–40 tekens. */
export function normalizeCampaignCode(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function isValidCampaignCode(code: string): boolean {
  return /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(code);
}

/** Herkomst die niets zegt over marketing: betaalpagina's (terugkomst na iDEAL) en eigen previews. */
const IGNORED_REFERRER =
  /(^|\.)(mollie\.com|ideal\.nl|ing\.nl|rabobank\.nl|abnamro\.nl|snsbank\.nl|asnbank\.nl|regiobank\.nl|bunq\.com|knab\.nl|triodos\.nl|revolut\.com|vercel\.app|localhost)$/i;

/** Hostnaam uit document.referrer die het bewaren waard is; anders null. */
export function usableReferrerHost(referrer: string, ownHost: string): string | null {
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (!host || host === ownHost.toLowerCase() || IGNORED_REFERRER.test(host)) return null;
  return /^[a-z0-9.-]{1,100}$/.test(host) ? host : null;
}

const REFERRER_GROUPS: { pattern: RegExp; label: string }[] = [
  { pattern: /(^|\.)google\./, label: "Google (zoeken)" },
  { pattern: /(^|\.)(bing\.com|duckduckgo\.com|ecosia\.org|yahoo\.com|startpage\.com)$/, label: "Andere zoekmachine" },
  { pattern: /(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/, label: "Facebook (zonder campagnelink)" },
  { pattern: /(^|\.)instagram\.com$/, label: "Instagram (zonder campagnelink)" },
  { pattern: /(^|\.)(whatsapp\.com|wa\.me)$/, label: "WhatsApp (zonder campagnelink)" },
  { pattern: /(^|\.)(linkedin\.com|lnkd\.in)$/, label: "LinkedIn" },
  { pattern: /(^|\.)(x\.com|twitter\.com|t\.co)$/, label: "X / Twitter" },
  { pattern: /(^|\.)(tiktok\.com|youtube\.com)$/, label: "TikTok / YouTube" },
];

/** Leesbare herkomst voor het overzicht; null/leeg = rechtstreeks (adres getypt, bladwijzer, app zonder
 * herkomst, ander apparaat ...). */
export function referrerLabel(host: string | null | undefined): string {
  if (!host) return "Rechtstreeks / onbekend";
  const group = REFERRER_GROUPS.find((g) => g.pattern.test(host));
  return group ? group.label : `Andere website: ${host.replace(/^www\./, "")}`;
}
