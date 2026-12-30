import "server-only";
import { getScannerActor } from "./actor";

/** Verkoper met het vinkje "Pinnen via Tap to Pay-koppeling" én een gekozen telefoon (admin → Verkopers). */
export async function getPosActor() {
  const actor = await getScannerActor();
  if (!actor || actor.kind !== "staff") return null;
  const s = actor.staff;
  if (!s.usePosTerminal || !s.posTerminalId) return null;
  return { ...s, posTerminalId: s.posTerminalId };
}

/** Wat de kassa van een pinbetaling te zien krijgt. */
export function posView(
  p: {
    clientId: string;
    status: string;
    amountCents: number;
    saleId: string | null;
    error: string | null;
  },
  queue: { busyWith: string | null; ahead: string[]; position: number } | null = null,
) {
  return {
    ok: true,
    clientId: p.clientId,
    status: p.status,
    amountCents: p.amountCents,
    registered: Boolean(p.saleId),
    error: p.error,
    queue,
  };
}
