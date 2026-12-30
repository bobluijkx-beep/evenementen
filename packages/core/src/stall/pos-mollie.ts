import "server-only";
import { getMollieClient } from "../mollie/client";
import { parseAmsterdamDatetimeLocal } from "../utils/datetime";
import { bucketPosPayments, euroToCents, type PosDayTotals, type PosPaymentLike } from "./pos-reconcile";

export type PosReconcileResult =
  { ok: true; days: Record<string, PosDayTotals>; scanned: number; complete: boolean } | { ok: false; error: string };

/** Pinbetalingen in de kraam (Tap to Pay = method "pointofsale") per dag ophalen bij Mollie.
 * Alleen lezen: loopt de betalingen van nieuw naar oud door tot vóór de eerste dag. */
export async function fetchPosTotalsByDay(organizationId: string, days: string[]): Promise<PosReconcileResult> {
  if (days.length === 0) return { ok: true, days: {}, scanned: 0, complete: true };
  const from = parseAmsterdamDatetimeLocal(`${[...days].sort()[0]}T00:00`);
  const MAX = 5000;
  try {
    const mollie = await getMollieClient(organizationId);
    const list: PosPaymentLike[] = [];
    let scanned = 0;
    let complete = false;
    for await (const p of mollie.payments.iterate({ limit: 250 } as never)) {
      scanned++;
      if (new Date(p.createdAt) < from) {
        complete = true;
        break;
      }
      list.push({
        createdAt: p.createdAt,
        status: String(p.status),
        method: p.method ? String(p.method) : null,
        amountCents: euroToCents(p.amount?.value),
        refundedCents: euroToCents(p.amountRefunded?.value),
      });
      if (scanned >= MAX) break;
    }
    if (!complete && scanned < MAX) complete = true; // einde van de lijst bereikt
    return { ok: true, days: bucketPosPayments(list, days), scanned, complete };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message.slice(0, 200) : "Onbekende fout" };
  }
}
