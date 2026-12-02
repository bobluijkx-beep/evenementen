/* Nederlandse adressen: postcode/huisnummer controleren en netjes opmaken. Zonder imports en zonder
 * "server-only", zodat ook de afrekenpagina en de admin (client) dit gebruiken. Het opzoeken van
 * straat en plaats gebeurt server-side in address/lookup.ts. */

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

/** Toevoeging zoals "A", "bis", "2-hoog": kort en zonder rare tekens. */
export function normalizeHouseNumberAddition(input: string): string {
  return input
    .trim()
    .replace(/^[-\s]+/, "")
    .replace(/[^0-9A-Za-z\- ]/g, "")
    .slice(0, 10);
}

/** Nederlands telefoonnummer (mobiel of vast, ook +31/0031): alleen cijfers en een eventuele +;
 * null als het te kort of te lang is. */
export function normalizePhone(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/[\s\-().]/g, "");
  if (!/^\+?[0-9]{9,15}$/.test(digits)) return null;
  return digits;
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
