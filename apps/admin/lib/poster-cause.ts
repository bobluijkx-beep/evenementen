import "server-only";
import { getSetting, setSetting } from "@lions/core";

/** Het goede doel onderaan de prijsposters (admin → Afdrukken), per evenement. */
export interface PosterCause {
  name: string;
  /** Website (QR-code op de poster); leeg = geen QR-code. */
  url: string;
  /** Logo: pad in de admin (bv. /goede-doelen/x.png) of https-adres; leeg = alleen de naam. */
  logoUrl: string;
}

export const EMPTY_POSTER_CAUSE: PosterCause = { name: "", url: "", logoUrl: "" };

const key = (eventId: string) => `poster_cause:${eventId}`;

export async function loadPosterCause(event: { id: string; organizationId: string }): Promise<PosterCause> {
  const raw = await getSetting(event.organizationId, key(event.id));
  if (!raw) return EMPTY_POSTER_CAUSE;
  try {
    const v = JSON.parse(raw) as Partial<PosterCause>;
    return {
      name: typeof v.name === "string" ? v.name : "",
      url: typeof v.url === "string" ? v.url : "",
      logoUrl: typeof v.logoUrl === "string" ? v.logoUrl : "",
    };
  } catch {
    return EMPTY_POSTER_CAUSE;
  }
}

export async function savePosterCause(event: { id: string; organizationId: string }, cause: PosterCause) {
  await setSetting(event.organizationId, key(event.id), JSON.stringify(cause));
}

/** Alleen http(s)-adressen (website) en een pad of https-adres (logo). */
export function cleanPosterCause(input: { name: string; url: string; logoUrl: string }): PosterCause | string {
  const name = input.name.trim().slice(0, 120);
  const url = input.url.trim().slice(0, 300);
  const logoUrl = input.logoUrl.trim().slice(0, 300);
  if (url && !/^https?:\/\/[^\s]+$/i.test(url)) return "De website moet beginnen met https://";
  if (logoUrl && !/^(\/[^\s]*|https:\/\/[^\s]+)$/i.test(logoUrl))
    return "Het logo moet een pad (bv. /goede-doelen/logo.png) of een https-adres zijn.";
  return { name, url, logoUrl };
}
