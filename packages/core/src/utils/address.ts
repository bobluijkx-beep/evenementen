/* Nederlandse adressen: postcode/huisnummer controleren en netjes opmaken. Zonder server-imports en zonder
 * "server-only", zodat ook de afrekenpagina en de admin (client) dit gebruiken. Het opzoeken van
 * straat en plaats gebeurt server-side in address/lookup.ts. */

import { normalizeCustomerPhone } from "./customer-format";

export interface AddressParts {
  street?: string | null;
  houseNumber?: string | null;
  houseNumberAddition?: string | null;
  postcode?: string | null;
  city?: string | null;
}

/** "2252 ab" -> "2252AB"; null als het geen Nederlandse postcode is. */
export function normalizePostcode(input: string): string | null {
  const pc = input.replace(/\s+/g, "").toUpperCase();
  return /^[1-9][0-9]{3}[A-Z]{2}$/.test(pc) ? pc : null;
}

/** "2252AB" -> "2252 AB" (zoals het op een envelop staat). */
export function formatPostcode(postcode: string): string {
  const pc = normalizePostcode(postcode);
  return pc ? `${pc.slice(0, 4)} ${pc.slice(4)}` : postcode;
}

/** Alleen cijfers, 1 t/m 99999; null als ongeldig. */
export function normalizeHouseNumber(input: string): string | null {
  const n = input.trim();
  return /^[1-9][0-9]{0,4}$/.test(n) ? n : null;
}

/** Toevoeging zoals "A", "bis", "2-hoog": kort en zonder rare tekens; een of twee letters als hoofdletter. */
export function normalizeHouseNumberAddition(input: string): string {
  const v = input
    .trim()
    .replace(/^[-\s]+/, "")
    .replace(/[^0-9A-Za-z\- ]/g, "")
    .slice(0, 10);
  return /^[a-z]{1,2}$/i.test(v) ? v.toUpperCase() : v;
}

/** Telefoonnummer: Nederlands als 10 cijfers die met 0 beginnen ("0612345678", +31/0031 wordt 0), buitenlands met
 * + en landcode. Null als het geen van beide is. Tonen met streepje: formatPhone (customer-format.ts). */
export function normalizePhone(input: string): string | null {
  return normalizeCustomerPhone(input);
}

/** ["Dorpsstraat 12A", "2252 AB Voorschoten"]; leeg als er geen adres is. */
export function formatAddressLines(a: AddressParts): string[] {
  if (!a.street && !a.postcode && !a.city) return [];
  const addition = a.houseNumberAddition
    ? (/^[A-Za-z]$/.test(a.houseNumberAddition) ? "" : "-") + a.houseNumberAddition
    : "";
  const line1 = [a.street, a.houseNumber ? `${a.houseNumber}${addition}` : ""].filter(Boolean).join(" ");
  const line2 = [a.postcode ? formatPostcode(a.postcode) : "", a.city].filter(Boolean).join(" ");
  return [line1, line2].filter(Boolean);
}

/* ---- Bezorggebied ------------------------------------------------------------------------------ */

interface PostcodeRule {
  /** 4 = alleen de cijfers vergelijken, 6 = de hele postcode. */
  length: 4 | 6;
  from: string;
  to: string;
}

/** Leest een lijst als "2251-2253, 2235, 2252AB, 2252AA-2252AZ" (komma, puntkomma of nieuwe regel
 * ertussen). Geeft de regels en de stukken die niet te lezen waren. */
export function parsePostcodeRules(text: string): { rules: PostcodeRule[]; invalid: string[] } {
  const rules: PostcodeRule[] = [];
  const invalid: string[] = [];
  for (const raw of text.split(/[,;\n]+/)) {
    const token = raw.trim();
    if (!token) continue;
    const t = token.toUpperCase().replace(/\s+/g, "").replace(/[–—]/g, "-");
    let m: RegExpMatchArray | null;
    if ((m = t.match(/^([1-9][0-9]{3})$/))) rules.push({ length: 4, from: m[1], to: m[1] });
    else if ((m = t.match(/^([1-9][0-9]{3})-([1-9][0-9]{3})$/)))
      rules.push({ length: 4, from: m[1] < m[2] ? m[1] : m[2], to: m[1] < m[2] ? m[2] : m[1] });
    else if ((m = t.match(/^([1-9][0-9]{3}[A-Z]{2})$/))) rules.push({ length: 6, from: m[1], to: m[1] });
    else if ((m = t.match(/^([1-9][0-9]{3}[A-Z]{2})-([1-9][0-9]{3}[A-Z]{2})$/)))
      rules.push({ length: 6, from: m[1] < m[2] ? m[1] : m[2], to: m[1] < m[2] ? m[2] : m[1] });
    else invalid.push(token);
  }
  return { rules, invalid };
}

/** Valt de postcode binnen het bezorggebied? Een leeg gebied = overal bezorgen. */
export function isPostcodeInDeliveryArea(postcodeInput: string, areaText: string | null | undefined): boolean {
  const { rules } = parsePostcodeRules(areaText ?? "");
  if (rules.length === 0) return true;
  const pc = normalizePostcode(postcodeInput);
  if (!pc) return false;
  return rules.some((r) => {
    const value = r.length === 4 ? pc.slice(0, 4) : pc;
    return value >= r.from && value <= r.to;
  });
}

/** "€ 2,50" -> 250; null als het geen bedrag is. Leeg = 0. */
export function parseEuroToCents(input: string): number | null {
  const t = input.trim().replace(/[€\s]/g, "").replace(",", ".");
  if (!t) return 0;
  if (!/^[0-9]+(\.[0-9]{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** Bezorgkosten voor een bestelling: gratis als het bestelbedrag (producten, zonder donaties) de drempel
 * haalt, anders de vaste bezorgkosten. Gedeeld door createOrder (de echte berekening) en het
 * afrekenformulier (alleen weergave). */
export function deliveryFeeFor(
  subtotalCents: number,
  event: { deliveryFeeCents: number; deliveryFreeFromCents?: number | null },
): number {
  const fee = Math.max(0, event.deliveryFeeCents);
  if (
    event.deliveryFreeFromCents != null &&
    event.deliveryFreeFromCents >= 0 &&
    subtotalCents >= event.deliveryFreeFromCents
  ) {
    return 0;
  }
  return fee;
}
