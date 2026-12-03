import Link from "next/link";
import { prisma, staffLoginUrl } from "@lions/core";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Textarea, buttonVariants } from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";
import { CopyButton } from "../campagnes/link-forms";
import { addStaff, deleteStaff, renewStaffCode, toggleStaff } from "./actions";

/** Verkopers van een evenement: elk een persoonlijke QR-code waarmee de scanner-app (scannen +
 * kraamverkoop) op hun naam opent, zonder account. */
export default async function SellersPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const actor = await requireStaffRole(["ADMIN"]);
  const { eventId } = await searchParams;
  const { events, selected: event } = await getSelectedEvent(actor, eventId);
  if (!event) return <p className="text-sm text-muted-foreground">Er is geen actief evenement.</p>;

  const staff = await prisma.stallStaff.findMany({
    where: { eventId: event.id },
    orderBy: [{ isActive: "desc" }, { name: "asc" }],
    include: { _count: { select: { sales: { where: { voidedAt: null } } } } },
  });

  return (
    <div className="flex flex-col gap-4">
      <EventTabs events={events} selectedId={event.id} basePath="/verkopers" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Verkopers van {event.name}. Iedere verkoper opent de app met zijn eigen QR-code; elke verkoop en scan staat op
          zijn naam.
        </p>
        <Link href={`/verkopers-qr/${event.id}`} target="_blank" className={buttonVariants({ size: "sm" })}>
          QR-lijst afdrukken
        </Link>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-2 p-4">
          {staff.map((s) => {
            // Zelfde link als in de QR-code: opent de scanner-app op naam van deze verkoper.
            const loginUrl = staffLoginUrl(s.token);
            return (
              <div
                key={s.id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-2 last:border-0"
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{s.name}</span>
                    {!s.isActive && <Badge variant="secondary">Uitgezet</Badge>}
                    <span className="text-xs text-muted-foreground">{s._count.sales} kraamverkopen</span>
                  </div>
                  <div className="flex min-w-0 items-center gap-2">
                    <a
                      href={loginUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate font-mono text-xs text-primary underline-offset-2 hover:underline"
                      title="Link van de QR-code (persoonlijk: niet openbaar delen)"
                    >
                      {loginUrl}
                    </a>
                    <CopyButton text={loginUrl} />
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <form action={toggleStaff}>
                    <input type="hidden" name="staffId" value={s.id} />
                    <Button type="submit" variant="outline" size="sm">
                      {s.isActive ? "Uitzetten" : "Weer aanzetten"}
                    </Button>
                  </form>
                  <form action={renewStaffCode}>
                    <input type="hidden" name="staffId" value={s.id} />
                    <Button type="submit" variant="outline" size="sm" title="De oude QR-code werkt daarna niet meer">
                      Nieuwe QR-code
                    </Button>
                  </form>
                  <form action={deleteStaff}>
                    <input type="hidden" name="staffId" value={s.id} />
                    <Button
                      type="submit"
                      variant="ghost"
                      size="sm"
                      title="Met verkopen op zijn naam wordt de verkoper uitgezet"
                    >
                      Verwijderen
                    </Button>
                  </form>
                </div>
              </div>
            );
          })}
          {staff.length === 0 && <p className="text-sm text-muted-foreground">Nog geen verkopers.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Verkopers toevoegen</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={addStaff} className="flex flex-col gap-3">
            <input type="hidden" name="eventId" value={event.id} />
            <Textarea name="names" rows={4} placeholder={"Eén naam per regel, bv.\nJan\nPetra"} className="max-w-md" />
            <Button type="submit" className="w-fit">
              Toevoegen
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
