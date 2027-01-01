import { redirect } from "next/navigation";
import { readEventSite } from "@lions/core";
import { eventHref, getEventBasePath } from "./event-path";

/** Rustmodus (admin → Website): buiten het seizoen alleen de startpagina met een mededeling. */
export function isOffSeason(event: { site: unknown }): boolean {
  return readEventSite(event.site).offSeason.enabled;
}

/** Op elke pagina behalve de startpagina: in de rustmodus door naar de startpagina. */
export async function redirectIfOffSeason(event: { slug: string; domain: string | null; site: unknown }) {
  if (isOffSeason(event)) redirect(eventHref(await getEventBasePath(event)));
}
