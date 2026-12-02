import Link from "next/link";
import { prisma } from "@lions/core";
import { Card, CardContent, Table, TableHeader, TableBody, TableRow, TableHead, TableCell, Badge, buttonVariants } from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";

export default async function PageBlocksPage({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string }>;
}) {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const { eventId } = await searchParams;
  const { events, selected: event } = await getSelectedEvent(actor, eventId);

  if (!event) {
    return <p className="text-sm text-muted-foreground">Nog geen event aangemaakt.</p>;
  }

  const blocks = await prisma.pageBlock.findMany({ where: { eventId: event.id }, orderBy: { order: "asc" } });
  const builtPage = await prisma.eventPage.findUnique({
    where: { eventId_path: { eventId: event.id, path: "" } },
    select: { publishedAt: true, updatedAt: true },
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <EventTabs events={events} selectedId={event.id} basePath="/content/pages" />
        <Link href={`/content/pages/new?eventId=${event.id}`} className={buttonVariants({ size: "sm", variant: "outline" })}>
          + Blok toevoegen
        </Link>
      </div>
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div>
            <p className="font-semibold">Paginabouwer</p>
            <p className="text-sm text-muted-foreground">
              Ontwerp de startpagina visueel met secties (openingsblok, producten, vragen, locatie, …).{" "}
              {builtPage?.publishedAt
                ? `Gepubliceerd op ${builtPage.publishedAt.toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam" })} — de blokken hieronder worden dan niet meer getoond.`
                : builtPage
                  ? "Er is een concept, nog niet gepubliceerd — de site toont nu de blokken hieronder."
                  : "Nog niet gebruikt — de site toont nu de blokken hieronder."}
            </p>
          </div>
          <Link href={`/paginabouwer/${event.id}`} className={buttonVariants({ size: "sm" })}>
            {builtPage ? "Open paginabouwer" : "Start met de paginabouwer"}
          </Link>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Type</TableHead>
                <TableHead>Volgorde</TableHead>
                <TableHead>Status</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {blocks.map((b) => (
                <TableRow key={b.id}>
                  <TableCell>{b.type}</TableCell>
                  <TableCell>{b.order}</TableCell>
                  <TableCell>
                    <Badge variant={b.isPublished ? "default" : "secondary"}>
                      {b.isPublished ? "Gepubliceerd" : "Concept"}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Link href={`/content/pages/${b.id}`} className="text-sm text-primary hover:underline">
                      Bewerken
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
              {blocks.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className="text-center text-muted-foreground">
                    Nog geen blokken.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
