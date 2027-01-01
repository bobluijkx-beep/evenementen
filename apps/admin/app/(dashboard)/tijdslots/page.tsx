import { Card, CardContent, CardHeader, CardTitle } from "@lions/ui";
import { containerSummary, loadPickupSlotConfig, loadPrintOrders, slotLabel, slotStarts } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";
import { SlotConfigForm } from "./config-form";
import { moveOrderSlotAction, redistributeAction } from "./actions";

export const metadata = { title: "Tijdslots afhalen" };

const amsterdamDate = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
const when = (d: Date) =>
  d.toLocaleString("nl-NL", {
    timeZone: "Europe/Amsterdam",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Afhaal-tijdslots: instellingen, bezetting per slot en bestellingen verplaatsen. */
export default async function PickupSlotsPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const { eventId } = await searchParams;
  const { events, selected: event } = await getSelectedEvent(actor, eventId);
  if (!event) return <p className="text-sm text-muted-foreground">Er is geen actief evenement.</p>;

  const config = await loadPickupSlotConfig(event);
  // loadPrintOrders wijst ontbrekende slots toe (alleen als de tijdslots aanstaan).
  const orders = await loadPrintOrders(event, { filter: "pickup", includeDone: true });
  const slots = config.enabled ? slotStarts(config) : [];
  const perSlot = slots.map((s) => {
    const list = orders
      .filter((o) => o.slotStart?.getTime() === s.getTime())
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    return { start: s, label: slotLabel(s, config.minutes), list };
  });
  const unassigned = config.enabled ? orders.filter((o) => !o.slotStart) : [];
  const capacityTotal = slots.length * config.capacity;
  const formConfig = { ...config, date: config.date || amsterdamDate(event.endsAt ?? event.startsAt) };

  return (
    <div className="flex flex-col gap-5">
      <EventTabs events={events} selectedId={event.id} basePath="/tijdslots" />
      <Card>
        <CardHeader>
          <CardTitle>Tijdslots voor afhalen</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            {config.mode === "customer" ? (
              <>
                De klant kiest bij het afrekenen zelf een afhaaltijd. Een slot dat vol is (bestellingen die nog betaald
                worden tellen mee) of al voorbij is, wordt niet meer aangeboden. Bestellingen zonder eigen keuze (bv.
                handmatig ingevoerd of van vóór deze instelling) krijgen automatisch het eerste slot met plek.
              </>
            ) : (
              <>
                Elke afhaalbestelling krijgt automatisch een tijdslot, in volgorde van bestellen: wie het eerst bestelde
                komt het eerst. Bestellingen die binnenkomen nadat de tijdslots zijn aangezet, beginnen bij &quot;nieuwe
                bestellingen vanaf&quot;. Is een slot vol, dan volgt het volgende; de capaciteit is een richtlijn.
              </>
            )}{" "}
            Een extra bestelling van dezelfde koper (zelfde e-mailadres of telefoonnummer) komt in hetzelfde slot als de
            eerdere bestelling, ook als dat slot vol is. Het slot staat op de pakbon, het etiket en in de scanner. Een
            slot blijft staan, ook als je later iets aanpast.
          </p>
          <SlotConfigForm eventId={event.id} config={formConfig} />
          {config.laterSince && (
            <p className="text-xs text-muted-foreground">
              Regeling ingegaan op {when(new Date(config.laterSince))}: bestellingen daarna gelden als nieuw.
            </p>
          )}
        </CardContent>
      </Card>

      {config.enabled && slots.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>
              Bezetting: {orders.length} van {capacityTotal} plekken
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4 text-sm">
            <table className="w-full max-w-2xl">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-1.5 pr-2 font-medium">Tijdslot</th>
                  <th className="px-2 py-1.5 text-right font-medium">Bestellingen</th>
                  <th className="px-2 py-1.5 font-medium" />
                  <th className="px-2 py-1.5 text-right font-medium">Afgehaald</th>
                  <th className="py-1.5 pl-2 text-right font-medium">Stuks</th>
                </tr>
              </thead>
              <tbody>
                {perSlot.map((s) => (
                  <tr key={s.label} className="border-b last:border-0">
                    <td className="py-1.5 pr-2 font-medium tabular-nums">{s.label}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">
                      {s.list.length} / {config.capacity}
                    </td>
                    <td className="w-40 px-2 py-1.5">
                      <div className="h-2 rounded-full bg-muted">
                        <div
                          className={`h-2 rounded-full ${s.list.length > config.capacity ? "bg-red-600" : "bg-primary"}`}
                          style={{ width: `${Math.min(100, (s.list.length / config.capacity) * 100)}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{s.list.filter((o) => o.doneAt).length}</td>
                    <td className="py-1.5 pl-2 text-right tabular-nums">{s.list.reduce((a, o) => a + o.units, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <form action={redistributeAction} className="flex flex-wrap items-center gap-3">
              <input type="hidden" name="eventId" value={event.id} />
              <button
                type="submit"
                className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted"
              >
                Opnieuw verdelen
              </button>
              <span className="text-xs text-muted-foreground">
                Verdeelt alle automatisch toegewezen bestellingen opnieuw (met de hand verplaatste blijven staan). Niet
                meer doen als de kopers hun tijdslot al per mail hebben gekregen.
              </span>
            </form>
          </CardContent>
        </Card>
      )}

      {config.enabled &&
        perSlot.map((s) => (
          <details key={s.label} className="rounded-xl border bg-card px-4 py-3">
            <summary className="cursor-pointer text-sm font-medium">
              {s.label} · {s.list.length} bestellingen
            </summary>
            <table className="mt-2 w-full text-sm">
              <tbody>
                {s.list.map((o) => (
                  <tr key={o.id} className="border-b last:border-0">
                    <td className="py-1.5 pr-2">
                      {o.buyerName} <span className="text-xs text-muted-foreground">· {o.number}</span>
                      {o.doneAt && <span className="ml-1 text-xs text-green-700">afgehaald</span>}
                    </td>
                    <td className="px-2 py-1.5 text-xs text-muted-foreground">besteld {when(o.createdAt)}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{o.units} st.</td>
                    <td className="px-2 py-1.5 text-xs text-muted-foreground">{containerSummary(o.boxes)}</td>
                    <td className="py-1.5 pl-2 text-right">
                      <form action={moveOrderSlotAction} className="flex justify-end gap-1">
                        <input type="hidden" name="eventId" value={event.id} />
                        <input type="hidden" name="orderId" value={o.id} />
                        <select
                          name="slotStart"
                          defaultValue={s.start.toISOString()}
                          className="h-8 rounded-md border bg-background px-1 text-xs"
                        >
                          {slots.map((t) => (
                            <option key={t.toISOString()} value={t.toISOString()}>
                              {slotLabel(t, config.minutes)}
                            </option>
                          ))}
                        </select>
                        <button type="submit" className="h-8 rounded-md border px-2 text-xs hover:bg-muted">
                          Verplaats
                        </button>
                      </form>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        ))}
      {unassigned.length > 0 && (
        <p className="text-sm text-red-700">{unassigned.length} afhaalbestellingen hebben (nog) geen tijdslot.</p>
      )}
    </div>
  );
}
