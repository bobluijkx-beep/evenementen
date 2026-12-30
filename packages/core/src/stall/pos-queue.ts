import "server-only";
import { prisma } from "../db";
import { syncPosPayment } from "./pos-sale";

/* Wachtrij per terminal. Een terminal (de Tap-terminal of een gedeelde telefoon) doet één betaling tegelijk.
 * Wil een tweede verkoper pinnen terwijl er nog een betaling loopt, dan krijgt zijn betaling de status
 * "queued" (nog niet naar Mollie). De kassa vraagt elke 2 s de stand op; zodra de terminal vrij is en deze
 * betaling vooraan staat, wordt hij "creating" en gaat hij alsnog naar Mollie. Een wachtende kassa die niet
 * meer vraagt (app gesloten), valt na QUEUE_STALE_MS uit de wachtrij, zodat die niemand blokkeert. */

export const POS_ACTIVE_STATUSES = ["creating", "open", "pending", "authorized"];
/** Een lopende betaling ouder dan dit telt niet meer als "bezig" (Mollie laat hem na ~3 min vervallen). */
const ACTIVE_WINDOW_MS = 5 * 60 * 1000;
/** "creating" zonder Mollie-id ouder dan dit is blijven hangen (bv. een fout halverwege): niet meer bezig. */
const CREATING_STUCK_MS = 60 * 1000;
export const QUEUE_STALE_MS = 20 * 1000;

export interface TerminalQueueView {
  /** Wie nu op de terminal afrekent (null = niemand, de terminal is vrij). */
  busyWith: string | null;
  /** Wachtenden vóór deze betaling, in volgorde. */
  ahead: string[];
  /** Plaats in de wachtrij (1 = als eerste aan de beurt zodra de terminal vrij is). */
  position: number;
}

async function dropStaleQueued(terminalId: string) {
  await prisma.stallPosPayment.updateMany({
    where: { terminalId, status: "queued", updatedAt: { lt: new Date(Date.now() - QUEUE_STALE_MS) } },
    data: { status: "canceled", error: "Uit de wachtrij: de kassa vroeg niet meer naar de stand." },
  });
}

/** Lopende betaling(en) op deze terminal, vers bij Mollie nagevraagd (behalve `exceptId`). */
async function activeOnTerminal(terminalId: string, exceptId?: string) {
  const rows = await prisma.stallPosPayment.findMany({
    where: {
      terminalId,
      status: { in: POS_ACTIVE_STATUSES },
      createdAt: { gte: new Date(Date.now() - ACTIVE_WINDOW_MS) },
      ...(exceptId ? { id: { not: exceptId } } : {}),
    },
    orderBy: { createdAt: "asc" },
  });
  const still: typeof rows = [];
  for (const r of rows) {
    if (r.status === "creating" && !r.molliePaymentId) {
      if (Date.now() - +r.updatedAt < CREATING_STUCK_MS) still.push(r);
      continue;
    }
    const now = await syncPosPayment(r.id).catch(() => r);
    if (now && POS_ACTIVE_STATUSES.includes(now.status)) still.push(r);
  }
  return still;
}

/** Stand van de wachtrij voor een wachtende betaling; houdt hem ook "levend" (updatedAt). */
export async function terminalQueueFor(posId: string): Promise<TerminalQueueView | null> {
  const pos = await prisma.stallPosPayment.update({ where: { id: posId }, data: { updatedAt: new Date() } });
  if (pos.status !== "queued") return null;
  await dropStaleQueued(pos.terminalId);
  const [active, queued] = await Promise.all([
    activeOnTerminal(pos.terminalId, pos.id),
    prisma.stallPosPayment.findMany({
      where: { terminalId: pos.terminalId, status: "queued" },
      orderBy: { createdAt: "asc" },
      select: { id: true, staffName: true },
    }),
  ]);
  const index = queued.findIndex((q) => q.id === pos.id);
  return {
    busyWith: active[0]?.staffName ?? null,
    ahead: queued.slice(0, Math.max(0, index)).map((q) => q.staffName),
    position: index + 1,
  };
}

/** Is de terminal vrij en staat deze betaling vooraan? Dan wordt hij "creating" (true): de aanroeper stuurt
 * hem daarna naar Mollie. Met een advisory lock per terminal, zodat nooit twee kassa's tegelijk doorgaan. */
export async function claimTerminal(posId: string): Promise<boolean> {
  const pos = await prisma.stallPosPayment.findUnique({ where: { id: posId } });
  if (!pos || pos.status !== "queued") return false;
  await dropStaleQueued(pos.terminalId);
  if ((await activeOnTerminal(pos.terminalId, pos.id)).length > 0) return false;
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${pos.terminalId}))`;
    const busy = await tx.stallPosPayment.count({
      where: {
        terminalId: pos.terminalId,
        id: { not: pos.id },
        status: { in: POS_ACTIVE_STATUSES },
        createdAt: { gte: new Date(Date.now() - ACTIVE_WINDOW_MS) },
        OR: [{ molliePaymentId: { not: null } }, { updatedAt: { gte: new Date(Date.now() - CREATING_STUCK_MS) } }],
      },
    });
    if (busy > 0) return false;
    const first = await tx.stallPosPayment.findFirst({
      where: { terminalId: pos.terminalId, status: "queued" },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (first?.id !== pos.id) return false;
    const claimed = await tx.stallPosPayment.updateMany({
      where: { id: pos.id, status: "queued" },
      data: { status: "creating" },
    });
    return claimed.count === 1;
  });
}
