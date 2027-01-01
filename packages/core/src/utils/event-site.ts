/* Website-instellingen per evenement (Event.site, vrije JSON) en de lettertypekeuze per evenement
 * (Event.theme.fontHeading / fontBody). Zonder imports en zonder "server-only": ook de admin-
 * formulieren (client) gebruiken de lijsten. */

export interface SiteLink {
  label: string;
  link: string;
}

/** Hoe het partnerlogo wordt getoond: in de themakleur, in de tekstkleur of in de originele kleuren
 * (zelfde waarden als PartnerLogoColor in @lions/ui). */
export type EventPartnerLogoColor = "primary" | "text" | "original";

/** Partner van het evenement (bv. de bakker): logo's in het openingsblok (paginabouwer), op de
 * productpagina's en in de voettekst. */
export interface EventPartner {
  name: string;
  /** Breed woordlogo (openingsblok, voettekst). */
  wordmarkUrl: string;
  /** Rond/vierkant embleem (productpagina's). */
  badgeUrl: string;
  logoColor: EventPartnerLogoColor;
  /** Regel naast het embleem op de productpagina's, bv. "Vers gebakken door Bakkerij Verhoog, sinds 1924". */
  productText: string;
  /** Na "Een actie van Lionsclub Voorschoten · " in de voettekst, bv. "in samenwerking met Bakkerij Verhoog". */
  footerText: string;
}

/** Rustmodus (buiten het seizoen): de site toont alleen een startpagina met een mededeling; alle andere pagina's
 * (producten, winkelwagen, contact, eigen pagina's) gaan naar die startpagina en online bestellen kan niet. */
export interface EventOffSeason {
  enabled: boolean;
  title: string;
  /** Lopende tekst; een lege regel begint een nieuwe alinea. */
  text: string;
  linkLabel: string;
  linkUrl: string;
}

export const DEFAULT_OFF_SEASON: EventOffSeason = {
  enabled: false,
  title: "Tot december!",
  text: "",
  linkLabel: "",
  linkUrl: "",
};

export interface EventSite {
  /** Menu in de kopbalk; leeg = standaard (Producten, Contact). De winkelwagen staat er altijd. */
  menu: SiteLink[];
  phone: string;
  ctaLabel: string;
  ctaLink: string;
  footerText: string;
  footerLinks: SiteLink[];
  /** Korte voordelen onder de bestelknop op elke productpagina (bv. "Vers gebakken"). */
  usps: string[];
  /** Waar en wanneer ophalen — op het afhaalbewijs (pdf) en als {{afhaalinfo}} in e-mails. */
  pickupInfo: string;
  /** Partner (bv. de bakker); null = geen. */
  partner: EventPartner | null;
  /** Titel in Google en bij gedeelde links; leeg = "<evenementnaam> | Lionsclub Voorschoten". */
  seoTitle: string;
  /** Omschrijving in Google en bij gedeelde links; leeg = de omschrijving van het evenement. */
  seoDescription: string;
  /** Korte tekst onder de foto bij een gedeelde link (WhatsApp/Facebook); leeg = de omschrijving hierboven. */
  shareDescription: string;
  /** Afbeelding bij gedeelde links en in Google (los van de sfeerfoto in e-mails/PDF's); leeg = sfeerfoto/logo. */
  seoImageUrl: string;
  offSeason: EventOffSeason;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function links(value: unknown): SiteLink[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter(isRecord)
    .map((l) => ({ label: str(l.label), link: str(l.link) }))
    .filter((l) => l.label && l.link);
}

const LOGO_COLORS: EventPartnerLogoColor[] = ["primary", "text", "original"];

function readPartner(value: unknown): EventPartner | null {
  if (!isRecord(value)) return null;
  const name = str(value.name);
  if (!name) return null;
  return {
    name,
    wordmarkUrl: str(value.wordmarkUrl),
    badgeUrl: str(value.badgeUrl),
    logoColor: LOGO_COLORS.find((c) => c === value.logoColor) ?? "primary",
    productText: str(value.productText),
    footerText: str(value.footerText),
  };
}

function readOffSeason(value: unknown): EventOffSeason {
  if (!isRecord(value)) return { ...DEFAULT_OFF_SEASON };
  const linkUrl = str(value.linkUrl);
  return {
    enabled: value.enabled === true,
    title: str(value.title).slice(0, 120) || DEFAULT_OFF_SEASON.title,
    text: typeof value.text === "string" ? value.text.trim().slice(0, 4000) : "",
    linkLabel: str(value.linkLabel).slice(0, 80),
    linkUrl: /^(https?:\/\/|mailto:)/.test(linkUrl) ? linkUrl.slice(0, 500) : "",
  };
}

export function readEventSite(site: unknown): EventSite {
  const raw = isRecord(site) ? site : {};
  return {
    menu: links(raw.menu),
    phone: str(raw.phone),
    ctaLabel: str(raw.ctaLabel),
    ctaLink: str(raw.ctaLink),
    footerText: str(raw.footerText),
    footerLinks: links(raw.footerLinks),
    usps: Array.isArray(raw.usps) ? raw.usps.map(str).filter(Boolean) : [],
    pickupInfo: str(raw.pickupInfo),
    partner: readPartner(raw.partner),
    seoTitle: str(raw.seoTitle).slice(0, 120),
    seoDescription: str(raw.seoDescription).slice(0, 320),
    shareDescription: str(raw.shareDescription).slice(0, 200),
    seoImageUrl: /^https:\/\//.test(str(raw.seoImageUrl)) ? str(raw.seoImageUrl).slice(0, 500) : "",
    offSeason: readOffSeason(raw.offSeason),
  };
}

/** Lettertypen om uit te kiezen per evenement. `key` correspondeert met de CSS-variabele
 * --font-<key> die apps/web en apps/admin (lib/fonts.ts) via next/font laden. `weight` is het
 * gewicht voor koppen (Anton/Bebas hebben er maar één). */
export const HEADING_FONTS = [
  { key: "anton", label: "Anton (smal, krachtig)", weight: 400 },
  { key: "fraunces", label: "Fraunces (klassiek, zwaar)", weight: 800 },
  { key: "playfair", label: "Playfair Display (elegant)", weight: 800 },
  { key: "dmserif", label: "DM Serif Display (verfijnd)", weight: 400 },
  { key: "bebas", label: "Bebas Neue (hoofdletters)", weight: 400 },
  { key: "montserrat", label: "Montserrat (modern, vet)", weight: 800 },
  { key: "baloo", label: "Baloo 2 (vriendelijk, rond)", weight: 800 },
] as const;

export const BODY_FONTS = [
  { key: "manrope", label: "Manrope (standaard)" },
  { key: "inter", label: "Inter (strak)" },
  { key: "nunito", label: "Nunito (zacht, rond)" },
  { key: "lora", label: "Lora (schreef, leesbaar)" },
] as const;

/** CSS-variabelen voor de gekozen lettertypen; leeg als er niets (geldigs) is gekozen. */
export function fontStyleVars(theme: unknown): Record<string, string> {
  const raw = isRecord(theme) ? theme : {};
  const style: Record<string, string> = {};
  const heading = HEADING_FONTS.find((f) => f.key === raw.fontHeading);
  const body = BODY_FONTS.find((f) => f.key === raw.fontBody);
  if (heading) {
    style["--font-display"] = `var(--font-${heading.key})`;
    style["--pb-heading-weight"] = String(heading.weight);
  }
  if (body) style["--font-sans"] = `var(--font-${body.key})`;
  return style;
}
