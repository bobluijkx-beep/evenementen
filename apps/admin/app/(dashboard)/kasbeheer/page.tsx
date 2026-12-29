import Link from "next/link";
import { loadCashDay, prisma } from "@lions/core";
import { Badge, Card, CardContent, CardHeader, CardTitle, buttonVariants } from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";
import { eventDays } from "@/lib/event-days";

const euro = (c: number) =>
  `€ ${(c / 100).toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const KIND_LABEL = { OPENING: "Wisselgeld start", SKIM: "Afgeroomd", CLOSING: "Eindtelling" } as const;

/** Kas van de kraam per dag: wat verkopers met "Kasbeheer" in de kraam-app invullen (wisselgeld,
 * afromen, eindtelling) naast de contante kraamverkopen. Alleen lezen; invoeren gebeurt in de kraam-app. */
export default async function KasbeheerPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const actor = await requireStaffRole(["ADMIN"]);
  const { eventId } = await searchParams;
  const { events, selected: event } = await getSelectedEvent(actor, eventId);
  if (!event) return <p className="text-sm text-muted-foreground">Er is geen actief evenement.</p>;

  const days = eventDays(event);
  const [cashDays, managers] = await Promise.all([
    Promise.all(days.map((d) => loadCashDay(event.id, d.value))),
    prisma.stallStaff.findMany({
      where: { eventId: event.id, canManageCash: true, isActive: true },
      orderBy: { name: "asc" },
      select: { name: true },
    }),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <EventTabs events={events} selectedId={event.id} basePath="/kasbeheer" />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted-foreground">
          Wisselgeld, afromen en eindtelling worden in de kraam-app ingevuld (tegel <strong>Kas</strong>) door verkopers
          met het vinkje Kasbeheer:{" "}
          {managers.length ? managers.map((m) => m.name).join(", ") : "nog niemand (zet het aan bij Verkopers)"}.
        </p>
        <Link
          href={`/kasbeheer/export?eventId=${event.id}`}
          className={buttonVariants({ size: "sm", variant: "outline" })}
        >
          Exporteren (CSV)
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {cashDays.map((c, i) => {
          const s = c.summary;
          const diff = s.differenceCents;
          return (
            <Card key={c.day}>
              <CardHeader>
                <CardTitle className="capitalize">{days[i].label}</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-sm tabular-nums">
                  <dt>Wisselgeld start</dt>
                  <dd className="text-right">{s.openingCents === null ? "—" : euro(s.openingCents)}</dd>
                  <dt>+ Contant verkocht in de kraam</dt>
                  <dd className="text-right">{euro(s.cashSalesCents)}</dd>
                  <dt>− Afgeroomd{s.skimCount ? ` (${s.skimCount}×)` : ""}</dt>
                  <dd className="text-right">{euro(s.skimCents)}</dd>
                  <dt className="border-t pt-1 font-semibold">Verwacht in de kas</dt>
                  <dd className="border-t pt-1 text-right font-semibold">{euro(s.expectedCents)}</dd>
                  <dt>Eindtelling</dt>
                  <dd className="text-right">{s.closingCents === null ? "nog niet geteld" : euro(s.closingCents)}</dd>
                  {diff !== null && (
                    <>
                      <dt className="font-semibold">Verschil</dt>
                      <dd className="text-right">
                        <Badge variant={diff === 0 ? "secondary" : "destructive"}>
                          {diff === 0 ? "klopt" : `${diff > 0 ? "+" : "−"} ${euro(Math.abs(diff))}`}
                        </Badge>
                      </dd>
                    </>
                  )}
                  <dt className="text-muted-foreground">
                    Totaal contant naar de bank (afgeroomd + eindtelling − wisselgeld)
                  </dt>
                  <dd className="text-right text-muted-foreground">
                    {s.closingCents === null ? "—" : euro(s.skimCents + s.closingCents - (s.openingCents ?? 0))}
                  </dd>
                </dl>
                {c.entries.length > 0 ? (
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-muted-foreground">
                      <tr>
                        <th className="py-1 font-medium">Tijd</th>
                        <th className="py-1 font-medium">Soort</th>
                        <th className="py-1 text-right font-medium">Bedrag</th>
                        <th className="py-1 pl-3 font-medium">Door / notitie</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.entries.map((e) => {
                        const superseded = !e.voidedAt && !s.countedIds.includes(e.id);
                        return (
                          <tr
                            key={e.id}
                            className={`border-t ${e.voidedAt || superseded ? "text-muted-foreground" : ""}`}
                          >
                            <td className="py-1 tabular-nums">
                              {e.createdAt.toLocaleTimeString("nl-NL", {
                                hour: "2-digit",
                                minute: "2-digit",
                                timeZone: "Europe/Amsterdam",
                              })}
                            </td>
                            <td className="py-1">
                              {KIND_LABEL[e.kind]}
                              {superseded && " (vervangen)"}
                            </td>
                            <td className={`py-1 text-right tabular-nums ${e.voidedAt ? "line-through" : ""}`}>
                              {euro(e.amountCents)}
                            </td>
                            <td className="py-1 pl-3">
                              {e.staffName}
                              {e.note ? ` · ${e.note}` : ""}
                              {e.voidedAt && (
                                <span className="block text-xs text-red-700">
                                  Ongedaan door {e.voidedByName}: {e.voidReason}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : (
                  <p className="text-sm text-muted-foreground">Nog niets ingevuld.</p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
