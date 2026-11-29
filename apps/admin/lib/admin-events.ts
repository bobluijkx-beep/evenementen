import { prisma, scopeEventsForActor, type AppUser } from "@lions/core";

export interface AdminEventOption {
  id: string;
  name: string;
  /** "Actief" in de admin (Event.isVisible). */
  isVisible: boolean;
  isCancelled: boolean;
  /** Heeft TICKET-producten (feest) of alleen fysieke producten (bv. oliebollen). */
  hasTickets: boolean;
}

/** Alle evenementen van de organisatie (die de gebruiker mag zien), actieve bovenaan en daarbinnen op
 * startdatum. Voor keuzelijsten die ook inactieve evenementen moeten kunnen tonen. */
export async function listAdminEvents(actor: AppUser): Promise<AdminEventOption[]> {
  const events = await prisma.event.findMany({
    where: { organizationId: actor.organizationId },
    orderBy: [{ isVisible: "desc" }, { startsAt: "asc" }],
    include: { _count: { select: { products: { where: { kind: "TICKET" } } } } },
  });
  const scoped = await scopeEventsForActor(actor, events);
  return scoped.map((e) => ({
    id: e.id,
    name: e.name,
    isVisible: e.isVisible,
    isCancelled: e.isCancelled,
    hasTickets: e._count.products > 0,
  }));
}

/** Alleen de actieve evenementen — voor keuzelijsten bij het dagelijkse werk (bestellingen,
 * producten, mailings). */
export async function listActiveEvents(actor: AppUser): Promise<AdminEventOption[]> {
  return (await listAdminEvents(actor)).filter((e) => e.isVisible);
}
