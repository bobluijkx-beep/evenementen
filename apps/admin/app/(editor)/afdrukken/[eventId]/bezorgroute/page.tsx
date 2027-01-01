import {
  containerSummary,
  buildDeliveryRoute,
  loadPrintOrders,
  mapsRouteLinks,
  qrCodeDataUrl,
  type PlannedRoute,
  type PrintOrder,
} from "@lions/core";
import { PrintBar } from "../../print-bar";
import { ROUTE_LABEL, backHref, km, loadPrintEvent, printedAt, readOptions, type PrintSearch } from "../../shared";
import { formatPhone } from "@lions/core/utils/customer-format";

export const metadata = { title: "Bezorgroute" };
export const dynamic = "force-dynamic";

/** Mee te nemen: alle producten van deze bezorgingen samen. */
function loadOf(orders: PrintOrder[]) {
  const load = new Map<string, number>();
  for (const o of orders) for (const i of o.items) load.set(i.name, (load.get(i.name) ?? 0) + i.quantity);
  return load;
}

export default async function DeliveryRoutePage({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: PrintSearch;
}) {
  const { eventId } = await params;
  const event = await loadPrintEvent(eventId);
  const { mode, includeDone, drivers } = readOptions(await searchParams);
  const orders = await loadPrintOrders(event, { filter: "delivery", includeDone });
  const { start, routes, unlocated, error } = await buildDeliveryRoute(event, orders, mode, drivers);
  const multi = routes.length > 1;
  const withLinks = await Promise.all(
    routes.map(async (route) => ({
      route,
      links: start
        ? await Promise.all(
            mapsRouteLinks(
              start.point,
              route.stops.map((s) => s.point),
              { returnToStart: mode === "loop" },
            ).map(async (l) => ({ ...l, qr: await qrCodeDataUrl(l.url) })),
          )
        : [],
    })),
  );
  const totalStops = routes.reduce((t, r) => t + r.stops.length, 0);

  return (
    <main className="mx-auto max-w-5xl p-6 text-sm print:max-w-none print:p-0">
      <style>{`@page { size: A4; margin: 12mm; } .driver + .driver { break-before: page; }`}</style>
      <PrintBar
        title={`Bezorgroute — ${event.name}${multi ? ` (${routes.length} chauffeurs)` : ""}`}
        backHref={backHref(event.id)}
        tip={`Afstanden zijn hemelsbreed (over de weg meestal zo'n 1,3 keer zo ver). Scan een QR-code met de telefoon om dat stuk van de route in Google Maps te openen.${multi ? " Iedere chauffeur krijgt een eigen pagina met een eigen deel van de route, zo verdeeld dat iedereen ongeveer even lang bezig is." : ""}`}
      />
      {error && <p className="mb-4 rounded border border-red-300 bg-red-50 p-3 text-red-900">{error}</p>}
      {orders.length === 0 && <p className="text-neutral-600">Geen bezorgingen.</p>}
      {drivers > 1 && routes.length > 0 && routes.length < drivers && (
        <p className="mb-4 text-neutral-600 print:hidden">
          Er zijn maar {totalStops} adressen, dus {routes.length} chauffeur{routes.length === 1 ? "" : "s"} in plaats
          van {drivers}.
        </p>
      )}

      {withLinks.map(({ route, links }, d) => (
        <DriverSection
          key={d}
          eventName={event.name}
          startLabel={start?.label ?? "onbekend"}
          driver={multi ? { n: d + 1, of: routes.length } : null}
          route={route}
          links={links}
          mode={mode}
          includeDone={includeDone}
        />
      ))}

      {unlocated.length > 0 && (
        <section className="mt-6 break-inside-avoid">
          <h2 className="font-bold">
            Adres niet gevonden — zelf inplannen{multi ? " (bij een van de chauffeurs)" : ""}
          </h2>
          <ul className="mt-1 list-disc pl-5">
            {unlocated.map((o) => (
              <li key={o.id}>
                {o.buyerName}, {o.addressLines.join(", ")} ({o.buyerPhone ? formatPhone(o.buyerPhone) : "geen telefoon"}
                ) — {o.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

function DriverSection({
  eventName,
  startLabel,
  driver,
  route,
  links,
  mode,
  includeDone,
}: {
  eventName: string;
  startLabel: string;
  driver: { n: number; of: number } | null;
  route: PlannedRoute<PrintOrder>;
  links: { from: number; to: number; url: string; qr: string }[];
  mode: "loop" | "nearFar";
  includeDone: boolean;
}) {
  const stops = route.stops;
  const items = stops.map((s) => s.item);
  const load = loadOf(items);
  return (
    <section className="driver">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-2 border-b pb-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-neutral-500">Bezorgroute · {eventName}</p>
          <p className="text-lg font-bold">
            {driver ? `Chauffeur ${driver.n} van ${driver.of} · ` : ""}
            {stops.length} {stops.length === 1 ? "adres" : "adressen"} · {ROUTE_LABEL[mode]}
          </p>
          <p className="text-neutral-600">
            Start: {startLabel} · totaal {km(route.totalKm)} hemelsbreed
            {includeDone ? " · inclusief al bezorgd" : ""}
          </p>
          {driver && <p className="mt-1 text-neutral-600">Naam chauffeur: ______________________</p>}
        </div>
        <p className="text-xs text-neutral-500">Afgedrukt {printedAt()}</p>
      </header>

      {load.size > 0 && (
        <p className="mb-4">
          <span className="font-semibold">Mee te nemen: {containerSummary(items.flatMap((o) => o.boxes))}</span> met{" "}
          {[...load.entries()].map(([name, q]) => `${q}× ${name}`).join(" · ")}
        </p>
      )}

      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b-2 border-neutral-800 text-left text-xs uppercase text-neutral-600">
            <th className="py-1 pr-2">Stop</th>
            <th className="py-1 pr-2">Naam en adres</th>
            <th className="py-1 pr-2">Telefoon</th>
            <th className="py-1 pr-2">Bestelling</th>
            <th className="py-1 pr-2 text-right">Afstand</th>
            <th className="py-1 text-center">Bezorgd</th>
          </tr>
        </thead>
        <tbody>
          {stops.map((s) => (
            <tr key={s.item.id} className="break-inside-avoid border-b align-top">
              <td className="py-2 pr-2 text-2xl font-bold tabular-nums">{s.stop}</td>
              <td className="py-2 pr-2">
                <p className="font-semibold">{s.item.buyerName}</p>
                {s.item.addressLines.map((l) => (
                  <p key={l}>{l}</p>
                ))}
                <p className="text-xs text-neutral-500">Bestelnr. {s.item.number}</p>
              </td>
              <td className="py-2 pr-2 whitespace-nowrap">
                {s.item.buyerPhone ? formatPhone(s.item.buyerPhone) : "–"}
              </td>
              <td className="py-2 pr-2">
                {s.item.items.map((i) => (
                  <p key={i.name}>
                    <span className="font-semibold tabular-nums">{i.quantity}×</span> {i.name}
                  </p>
                ))}
                <p className="text-xs font-semibold text-neutral-600">{containerSummary(s.item.boxes)}</p>
              </td>
              <td className="py-2 pr-2 text-right whitespace-nowrap tabular-nums">
                +{km(s.legKm)}
                <span className="block text-xs text-neutral-500">{km(s.fromStartKm)} van start</span>
              </td>
              <td className="py-2 text-center">
                <span className="inline-block size-6 border-2 border-neutral-700" />
                {s.item.doneAt && <span className="block text-xs text-green-700">al bezorgd</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {mode === "loop" && stops.length > 0 && (
        <p className="mt-2 text-neutral-600">Daarna terug naar de start: {km(route.returnKm)}.</p>
      )}

      {links.length > 0 && (
        <section className="mt-6 break-inside-avoid">
          <h2 className="font-bold">Route in Google Maps{driver ? ` — chauffeur ${driver.n}` : ""}</h2>
          <div className="mt-2 flex flex-wrap gap-6">
            {links.map((l) => (
              <a
                key={l.from}
                href={l.url}
                target="_blank"
                rel="noreferrer"
                className="flex flex-col items-center gap-1"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={l.qr} alt={`QR-code route stop ${l.from}–${l.to}`} className="size-32" />
                <span className="text-xs">
                  Stop {l.from}–{l.to}
                  {mode === "loop" && l.to === stops.length ? " + terug" : ""}
                </span>
              </a>
            ))}
          </div>
        </section>
      )}
    </section>
  );
}
