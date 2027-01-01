/** Hulpfuncties voor het eigen domein van een evenement (Event.domain). Bewust zonder
 * "server-only" en zonder imports, zodat apps/web/middleware.ts dezelfde vergelijking gebruikt. */

const HOSTNAME_PATTERN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** "https://WWW.Oliebollenlions.nl/oliebol" -> "www.oliebollenlions.nl"; null bij leeg of ongeldig. */
export function normalizeEventDomain(input: string): string | null {
  const host = input
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .split(/[/?#]/)[0]
    .replace(/:\d+$/, "")
    .replace(/\.$/, "");
  return HOSTNAME_PATTERN.test(host) ? host : null;
}

/** Zelfde site, met of zonder "www." (oliebollenlions.nl en www.oliebollenlions.nl tellen als één). */
export function isSameSiteHost(a: string, b: string): boolean {
  const strip = (h: string) =>
    h
      .toLowerCase()
      .replace(/:\d+$/, "")
      .replace(/^www\./, "");
  return strip(a) === strip(b);
}
