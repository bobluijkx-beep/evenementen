/* Beslisregels voor een pinbetaling via de Mollie-koppeling (kassa én server). Client-safe en zonder database, zodat
 * ze los te testen zijn (pos-flow.test.ts).
 *
 * Mollie-statussen van een pointofsale-betaling: "open" (bedrag staat klaar op de terminal/telefoon, de klant heeft
 * nog niets gedaan), "pending"/"authorized" (de klant is aan het betalen), en eindstanden "paid", "failed",
 * "canceled", "expired". Eigen statussen: "queued" (wacht op een gedeelde terminal), "creating" (wordt verstuurd),
 * "error" (versturen mislukt) en "mismatch" (betaald maar ander bedrag). */

export const POS_FINAL = ["paid", "mismatch", "failed", "canceled", "expired", "error"] as const;
/** De klant is bezig: nooit afbreken, opnieuw sturen of een andere betaalmethode kiezen. */
export const POS_CUSTOMER_BUSY = ["pending", "authorized"] as const;

/** Na zoveel seconden "open" (bedrag niet opgepakt) biedt de kassa "Opnieuw sturen" aan. */
export const POS_NOT_ARRIVING_AFTER_S = 20;
/** Na zoveel ms "open" breekt de server de betaling zelf af (Mollie wacht anders 2 tot 15 minuten). */
export const POS_AUTO_CANCEL_OPEN_MS = 90_000;

export type PosPhase =
  | "queued" // wacht op de gedeelde terminal
  | "sending" // wordt naar Mollie gestuurd
  | "waiting" // bedrag staat klaar, wacht op de klant
  | "notArriving" // staat al even klaar zonder reactie: misschien niet aangekomen
  | "customerPaying" // klant is aan het betalen
  | "paid" // betaald en vastgelegd
  | "paidProblem" // betaald, maar (nog) niet goed vastgelegd: nooit opnieuw laten betalen
  | "failed"; // niet betaald (mislukt, afgebroken, verlopen of niet verstuurd)

export function isPosFinal(status: string): boolean {
  return (POS_FINAL as readonly string[]).includes(status);
}

export function posPhase(status: string, registered: boolean, openForS: number): PosPhase {
  if (status === "queued") return "queued";
  if (status === "creating") return "sending";
  if ((POS_CUSTOMER_BUSY as readonly string[]).includes(status)) return "customerPaying";
  if (status === "paid") return registered ? "paid" : "paidProblem";
  if (status === "mismatch") return "paidProblem";
  if (isPosFinal(status)) return "failed";
  return openForS >= POS_NOT_ARRIVING_AFTER_S ? "notArriving" : "waiting";
}

/** Mag de kassa deze betaling laten voor wat hij is (opnieuw sturen, handmatig, andere betaalmethode)? Alleen als
 * vaststaat dat er niet betaald is. Bij "open" moet er eerst afgebroken worden (en dat moet lukken). */
export function posSafeToLeave(status: string): boolean {
  return ["failed", "canceled", "expired", "error"].includes(status);
}

/** Moet de server deze betaling zelf afbreken? Alleen als hij al lang "open" staat (de klant is niet begonnen). */
export function posShouldAutoCancel(status: string, openSince: Date, now = new Date()): boolean {
  return status === "open" && now.getTime() - openSince.getTime() >= POS_AUTO_CANCEL_OPEN_MS;
}
