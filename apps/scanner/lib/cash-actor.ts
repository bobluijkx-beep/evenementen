import "server-only";
import { getScannerActor } from "./actor";

/** Alleen verkopers met het vinkje "Kasbeheer" (admin → Verkopers → Instellingen). Dit is de echte
 * toegangscontrole voor het kasboek in de kraam-app; het verbergen van de knop is alleen gemak. */
export async function getCashActor() {
  const actor = await getScannerActor();
  if (!actor || actor.kind !== "staff" || !actor.staff.canManageCash) return null;
  return actor.staff;
}
