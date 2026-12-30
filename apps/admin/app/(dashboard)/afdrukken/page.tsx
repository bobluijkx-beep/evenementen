import { Card, CardContent, CardHeader, CardTitle } from "@lions/ui";
import {
  MIX_MODES,
  containerSummary,
  ensurePickupSlots,
  loadPackingOptions,
  loadPackingRules,
  loadPrintOrders,
  prisma,
  slotLabel,
} from "@lions/core";
import { PackingForm } from "./packing-form";
import { savePosterCauseAction } from "./actions";
import { loadPosterCause } from "@/lib/poster-cause";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";

export const metadata = { title: "Afdrukken" };

const select = "h-9 rounded-md border bg-background px-2 text-sm";
const button =
  "inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90";

function RouteChoice() {
  return (
    <label className="flex flex-col gap-1 text-sm">
      Volgorde van de bezorgingen
      <select name="route" defaultValue="loop" className={select}>
        <option value="loop">Rondje, zo kort mogelijk (terug naar de start)</option>
        <option value="nearFar">Van dichtbij naar ver weg</option>
      </select>
    </label>
  );
}

/** Aantal chauffeurs: elk krijgt een eigen deel van de route (eigen lijst en eigen Google Maps-QR-codes).
 * Kies bij pakbonnen en etiketten hetzelfde aantal, dan kloppen chauffeur en stopnummer. */
function DriversChoice() {
  return (
    <label className="flex flex-col gap-1 text-sm">
      Aantal chauffeurs
      <select name="chauffeurs" defaultValue="1" className={select}>
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <option key={n} value={n}>
            {n === 1 ? "1 chauffeur" : `${n} chauffeurs, ieder een eigen deel van de route`}
          </option>
        ))}
      </select>
    </label>
  );
}

function DoneChoice({ label }: { label: string }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" name="done" value="1" /> {label}
    </label>
  );
}

function FilterChoice() {
  return (
    <label className="flex flex-col gap-1 text-sm">
      Welke bestellingen
      <select name="filter" defaultValue="all" className={select}>
        <option value="all">Alle (afhalen en bezorgen)</option>
        <option value="pickup">Alleen afhalen</option>
        <option value="delivery">Alleen bezorgen</option>
      </select>
    </label>
  );
}

function SlotChoice({ slots }: { slots: string[] }) {
  if (slots.length === 0) return null;
  return (
    <label className="flex flex-col gap-1 text-sm">
      Tijdslot (afhalen)
      <select name="slot" defaultValue="" className={select}>
        <option value="">Alle tijdslots</option>
        {slots.map((s) => (
          <option key={s} value={s}>
            {s} uur
          </option>
        ))}
      </select>
    </label>
  );
}

/** Overzicht van de afdruklijsten; elke lijst opent in een nieuw tabblad, klaar om af te drukken. */
export default async function PrintPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);
  const { eventId } = await searchParams;
  const { events, selected: event } = await getSelectedEvent(actor, eventId);
  if (!event) return <p className="text-sm text-muted-foreground">Er is geen actief evenement.</p>;
  const where = { eventId: event.id, status: "PAID" as const, isVisible: true };
  const [pickup, delivery, deliveryOpen] = await Promise.all([
    prisma.order.count({ where: { ...where, isDelivery: false } }),
    prisma.order.count({ where: { ...where, isDelivery: true } }),
    prisma.order.count({ where: { ...where, isDelivery: true, pickedUpAt: null } }),
  ]);
  const base = `/afdrukken/${event.id}`;
  const [rules, packingOptions, open, slotState] = await Promise.all([
    loadPackingRules(event),
    loadPackingOptions(event),
    loadPrintOrders(event, { filter: "all", includeDone: false }),
    ensurePickupSlots(event),
  ]);
  const cause = await loadPosterCause(event);
  const slots = slotState.config.enabled ? slotState.slots.map((s) => slotLabel(s, slotState.config.minutes)) : [];
  const openContainers = containerSummary(open.flatMap((o) => o.boxes));

  return (
    <div className="flex flex-col gap-5">
      <EventTabs events={events} selectedId={event.id} basePath="/afdrukken" />
      <p className="text-sm text-muted-foreground">
        {event.name}: {pickup} afhaalbestellingen, {delivery} bezorgingen ({deliveryOpen} nog niet bezorgd). Alleen
        betaalde, actieve bestellingen; donaties staan er niet op. Elke lijst opent in een nieuw tabblad.
      </p>
      <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-4">
        <Card>
          <CardHeader>
            <CardTitle>Bezorgroute</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={`${base}/bezorgroute`} target="_blank" className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">
                Namen, adressen, telefoon en wat er bezorgd moet worden, in routevolgorde vanaf de verkooplocatie. Met
                QR-codes om de route in Google Maps te openen.
              </p>
              <RouteChoice />
              <DriversChoice />
              <DoneChoice label="Ook al bezorgde bestellingen" />
              <button type="submit" className={button}>
                Bezorgroute openen
              </button>
            </form>
          </CardContent>
        </Card>
        {slots.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Afhaallijst per tijdslot</CardTitle>
            </CardHeader>
            <CardContent>
              <form action={`${base}/tijdslots`} target="_blank" className="flex flex-col gap-3">
                <p className="text-sm text-muted-foreground">
                  Per tijdslot een A4 met de afhaalbestellingen (naam, producten, dozen/zakken, afvinken) en onderaan
                  het totaal aantal dozen en zakken van dat slot. Op de laatste pagina het overzicht van alle slots.
                </p>
                <DoneChoice label="Ook al afgehaalde bestellingen" />
                <button type="submit" className={button}>
                  Afhaallijst openen
                </button>
              </form>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardHeader>
            <CardTitle>Pakbonnen</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={`${base}/pakbonnen`} target="_blank" className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">
                Per bestelling: naam, afhalen of bezorgen (met stopnummer), de producten om af te vinken en
                &quot;ingepakt door&quot;.
              </p>
              <FilterChoice />
              <SlotChoice slots={slots} />
              <label className="flex flex-col gap-1 text-sm">
                Per A4
                <select name="per" defaultValue="2" className={select}>
                  <option value="2">2 pakbonnen (A5, doorknippen)</option>
                  <option value="1">1 pakbon</option>
                </select>
              </label>
              <RouteChoice />
              <DriversChoice />
              <DoneChoice label="Ook al afgehaalde/bezorgde bestellingen" />
              <button type="submit" className={button}>
                Pakbonnen openen
              </button>
            </form>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Etiketten voor op de doos</CardTitle>
          </CardHeader>
          <CardContent>
            <form action={`${base}/etiketten`} target="_blank" className="flex flex-col gap-3">
              <p className="text-sm text-muted-foreground">
                Naam, afhalen of bezorgen (stop + adres) en de inhoud. Met het vinkje komt er ook een QR-code op, die je
                bij afhalen of aan de deur kunt scannen met de scanner-app.
              </p>
              <FilterChoice />
              <SlotChoice slots={slots} />
              <label className="flex flex-col gap-1 text-sm">
                Etiketvel
                <select name="format" defaultValue="a4-8" className={select}>
                  <option value="a4-8">A4, 8 per vel (99,1 × 67,7 mm, bv. Avery L7165)</option>
                  <option value="a4-14">A4, 14 per vel (99,1 × 38,1 mm, bv. Avery L7163)</option>
                  <option value="los">Etiketprinter, 1 per etiket (100 × 62 mm)</option>
                  <option value="rol">Labelprinter op rol (zelf formaat invullen, bv. Zebra GK420d)</option>
                </select>
              </label>
              <fieldset className="flex flex-col gap-1 rounded-md border p-2 text-sm">
                <legend className="px-1 text-xs text-muted-foreground">
                  Formaat van de rol (bij labelprinter op rol)
                </legend>
                <div className="flex items-center gap-2">
                  <input
                    name="w"
                    type="number"
                    min={20}
                    max={104}
                    step="0.1"
                    defaultValue={102}
                    aria-label="Breedte in mm"
                    className="h-9 w-20 rounded-md border bg-background px-2 text-right"
                  />
                  ×
                  <input
                    name="h"
                    type="number"
                    min={15}
                    max={300}
                    step="0.1"
                    defaultValue={38}
                    aria-label="Hoogte in mm"
                    className="h-9 w-20 rounded-md border bg-background px-2 text-right"
                  />
                  mm (breedte × hoogte)
                </div>
                <p className="text-xs text-muted-foreground">De GK420d drukt maximaal 104 mm breed af.</p>
              </fieldset>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="qr" value="1" /> QR-code op het etiket (om af te vinken met de scanner-app)
              </label>
              <RouteChoice />
              <DriversChoice />
              <DoneChoice label="Ook al afgehaalde/bezorgde bestellingen" />
              <button type="submit" className={button}>
                Etiketten openen
              </button>
              <button
                type="submit"
                formAction={`${base}/etiketten/zpl`}
                formTarget="_self"
                className="inline-flex h-9 items-center rounded-md border px-4 text-sm font-medium hover:bg-muted"
              >
                ZPL-bestand voor Zebra downloaden
              </button>
              <p className="text-xs text-muted-foreground">
                Het ZPL-bestand gebruikt altijd het rolformaat hierboven, ongeacht de keuze bij &quot;Etiketvel&quot;.
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Prijsposters voor de kraam</CardTitle>
        </CardHeader>
        <CardContent>
          <form action={`${base}/posters`} target="_blank" className="flex flex-wrap items-end gap-3">
            <p className="w-full text-sm text-muted-foreground">
              Per productgroep een poster (bv. Oliebollen, Appelbeignets) met de productfoto&apos;s, de prijs per stuk
              en de korting, plus één prijslijst met alles. Prijzen, kortingen en foto&apos;s komen uit Producten.
            </p>
            <label className="flex flex-col gap-1 text-sm">
              Formaat
              <select name="size" defaultValue="A4" className={select}>
                <option value="A4">A4</option>
                <option value="A3">A3</option>
              </select>
            </label>
            <button type="submit" className={button}>
              Posters openen
            </button>
          </form>
          <form action={savePosterCauseAction} className="mt-5 flex flex-col gap-3 border-t pt-4">
            <input type="hidden" name="eventId" value={event.id} />
            <p className="text-sm font-medium">Goed doel onderaan de posters</p>
            <div className="grid gap-3 md:grid-cols-3">
              <label className="flex flex-col gap-1 text-sm">
                Naam
                <input name="causeName" defaultValue={cause.name} maxLength={120} className={select} />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Website (QR-code)
                <input name="causeUrl" type="url" defaultValue={cause.url} placeholder="https://" className={select} />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                Logo (pad of https-adres)
                <input
                  name="causeLogoUrl"
                  defaultValue={cause.logoUrl}
                  pattern="(/|https://)\S*"
                  placeholder="/goede-doelen/logo.png"
                  className={select}
                />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              Leeg laten = geen goed doel op de poster. Zonder website komt er geen QR-code.
            </p>
            <button
              type="submit"
              className="inline-flex h-9 w-fit items-center rounded-md border px-4 text-sm font-medium hover:bg-muted"
            >
              Goed doel opslaan
            </button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Dozen</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 lg:grid-cols-2">
          <div className="flex flex-col gap-2 text-sm text-muted-foreground">
            <p>
              Per bestelling wordt uitgerekend hoeveel dozen er nodig zijn en wat er in elke doos gaat; op de pakbon
              staat de indeling, en er komt één etiket per doos (met &quot;1/3&quot;, &quot;2/3&quot;, … en de inhoud
              van die doos).
            </p>
            <ul className="list-disc pl-5">
              <li>
                Zo min mogelijk dozen; een doos is vol bij het maximum per product (capaciteit van de doos, bv. 10
                oliebollen of 15 appelbeignets).
              </li>
              <li>
                Bij &quot;liefst apart&quot;: producten van dezelfde groep gaan samen als dat een doos scheelt, een
                andere groep (bv. appel bij oliebollen) alleen als dat daarna nog een doos scheelt.
              </li>
              <li>Zitten er minder stuks in dan de zak-grens, dan wordt het een papieren zak (op etiket en pakbon).</li>
            </ul>
            <p className="font-medium text-foreground">
              Nu: {openContainers} voor {open.length} openstaande bestellingen.
            </p>
          </div>
          <PackingForm eventId={event.id} rules={rules} options={packingOptions} mixModes={MIX_MODES} />
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">
        Kies bij pakbonnen en etiketten dezelfde volgorde als bij de bezorgroute, dan kloppen de stopnummers. Voor de
        route worden alleen postcode en huisnummer opgezocht bij PDOK (Kadaster), zonder namen.
      </p>
    </div>
  );
}
