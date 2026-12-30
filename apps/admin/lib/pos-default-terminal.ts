import "server-only";
import { getSetting, setSetting } from "@lions/core";

/* Standaard Mollie-terminal (bv. de Tap-terminal) per evenement voor de pinkoppeling: nieuwe verkopers
 * krijgen deze terminal ingevuld; de koppeling zelf (usePosTerminal) blijft uit tot de admin hem aanzet. */

const key = (eventId: string) => `pos_default_terminal:${eventId}`;
export const TERMINAL_ID_PATTERN = /^term_[A-Za-z0-9]{4,64}$/;

export async function loadDefaultTerminal(organizationId: string, eventId: string): Promise<string | null> {
  const v = await getSetting(organizationId, key(eventId));
  return v && TERMINAL_ID_PATTERN.test(v) ? v : null;
}

export async function saveDefaultTerminal(organizationId: string, eventId: string, terminalId: string | null) {
  await setSetting(organizationId, key(eventId), terminalId ?? "");
}
