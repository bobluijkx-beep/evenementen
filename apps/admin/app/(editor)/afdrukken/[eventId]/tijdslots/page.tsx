import {
  containerSummary,
  ensurePickupSlots,
  loadPrintOrders,
  slotLabel,
  type Box,
  type PrintOrder,
} from "@lions/core";
import { PrintBar } from "../../print-bar";
import { backHref, loadPrintEvent, printedAt, readOptions, type PrintSearch } from "../../shared";
import { formatPhone } from "@lions/core/utils/customer-format";

export const metadata = { title: "Afhaallijst per tijdslot" };
export const dynamic = "force-dynamic";

function count(boxes: Box[]) {
  const dozen = boxes.filter((b) => b.kind === "box").length;
  return { dozen, zakken: boxes.length - dozen };
}

function productTotals(orders: PrintOrder[]) {
  const load = new Map<string, number>();
  for (const o of orders) for (const i of o.items) load.set(i.name, (load.get(i.name) ?? 0) + i.quantity);
  return [...load.entries()].map(([name, q]) => `${q}× ${name}`).join(" · ");
}

function Totals({ orders, label }: { orders: PrintOrder[]; label: string }) {
  const { dozen, zakken } = count(orders.flatMap((o) => o.boxes));
  return (
    <div className="mt-3 break-inside-avoid rounded border-2 border-neutral-800 p-3">
      <p className="text-base font-bold">
        {label}: {dozen} {dozen === 1 ? "doos" : "dozen"} · {zakken} {zakken === 1 ? "zak" : "zakken"}
        <span className="font-normal text-neutral-600">
          {" "}
          ({orders.length} {orders.length === 1 ? "bestelling" : "bestellingen"})
        </span>
      </p>
      <p className="text-neutral-700">{productTotals(orders)}</p>
    </div>
  );
}

/** Afhaalbestellingen per tijdslot, één A4 per slot, met onderaan het aantal dozen en zakken. */
export default async function SlotListPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: PrintSearch;
}) {
  const { eventId } = await params;
  const event = await loadPrintEvent(eventId);
  const { includeDone } = readOptions(await searchParams);
  const [orders, { config, slots }] = await Promise.all([
    loadPrintOrders(event, { filter: "pickup", includeDone }),
    ensurePickupSlots(event),
  ]);
  const byName = (a: PrintOrder, b: PrintOrder) => a.buyerName.localeCompare(b.buyerName, "nl");
  const groups = slots
    .map((start) => ({
      label: slotLabel(start, config.minutes),
      orders: orders.filter((o) => o.slotStart?.getTime() === start.getTime()).sort(byName),
    }))
    .filter((g) => g.orders.length > 0);
  const known = new Set(slots.map((s) => s.getTime()));
  const loose = orders.filter((o) => !o.slotStart || !known.has(o.slotStart.getTime())).sort(byName);
  if (loose.length > 0) groups.push({ label: "zonder tijdslot", orders: loose });
  const day = config.enabled
    ? new Date(`${config.date}T12:00:00Z`).toLocaleDateString("nl-NL", {
        weekday: "long",
        day: "numeric",
        month: "long",
        timeZone: "Europe/Amsterdam",
      })
    : "";

  return (
    <main className="mx-auto max-w-5xl p-6 text-sm print:max-w-none print:p-0">
      <style>{`@page { size: A4; margin: 12mm; }`}</style>
      <PrintBar
        title={`Afhaallijst per tijdslot — ${event.name}`}
        backHref={backHref(event.id)}
        tip="Elk tijdslot komt op een eigen A4, met onderaan het aantal dozen en zakken voor dat slot. Het eindtotaal staat op de laatste pagina."
      />
      {!config.enabled && (
        <p className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-amber-900">
          Tijdslots staan uit voor dit evenement (admin → Tijdslots afhalen); alle bestellingen staan hieronder als
          &quot;zonder tijdslot&quot;.
        </p>
      )}
      {orders.length === 0 && <p className="text-neutral-600">Geen afhaalbestellingen.</p>}

      {groups.map((g, gi) => (
        <section
          key={g.label}
          className={`mb-8 ${gi < groups.length - 1 || groups.length > 1 ? "break-after-page" : ""}`}
        >
          <header className="mb-3 flex flex-wrap items-end justify-between gap-2 border-b-2 border-neutral-800 pb-2">
            <div>
              <p className="text-xs uppercase tracking-wide text-neutral-500">
                Afhalen · {event.name}
                {day ? ` · ${day}` : ""}
              </p>
              <p className="text-2xl font-bold">
                {g.label === "zonder tijdslot" ? "Zonder tijdslot" : `Tijdslot ${g.label} uur`}
              </p>
            </div>
            <p className="text-xs text-neutral-500">
              {g.orders.length} bestellingen · afgedrukt {printedAt()}
              {includeDone ? " · inclusief al afgehaald" : ""}
            </p>
          </header>
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-neutral-600">
                <th className="py-1 pr-2">#</th>
                <th className="py-1 pr-2">Naam</th>
                <th className="py-1 pr-2">Bestelling</th>
                <th className="py-1 pr-2">Dozen / zakken</th>
                <th className="py-1 text-center">Afgehaald</th>
              </tr>
            </thead>
            <tbody>
              {g.orders.map((o, i) => (
                <tr key={o.id} className="break-inside-avoid border-b align-top">
                  <td className="py-1.5 pr-2 tabular-nums text-neutral-500">{i + 1}</td>
                  <td className="py-1.5 pr-2">
                    <p className="font-semibold">{o.buyerName}</p>
                    <p className="text-xs text-neutral-500">
                      Bestelnr. {o.number}
                      {o.buyerPhone ? ` · ${formatPhone(o.buyerPhone)}` : ""}
                    </p>
                  </td>
                  <td className="py-1.5 pr-2">
                    {o.items.map((it) => (
                      <p key={it.productId}>
                        <span className="font-semibold tabular-nums">{it.quantity}×</span> {it.name}
                      </p>
                    ))}
                  </td>
                  <td className="py-1.5 pr-2 whitespace-nowrap font-semibold">{containerSummary(o.boxes)}</td>
                  <td className="py-1.5 text-center">
                    <span className="inline-block size-5 border-2 border-neutral-700" />
                    {o.doneAt && <span className="block text-xs text-green-700">al afgehaald</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Totals
            orders={g.orders}
            label={g.label === "zonder tijdslot" ? "Totaal zonder tijdslot" : `Totaal ${g.label}`}
          />
        </section>
      ))}

      {groups.length > 1 && (
        <section className="break-inside-avoid">
          <h2 className="text-lg font-bold">Alle tijdslots samen</h2>
          <table className="mt-2 w-full border-collapse">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-neutral-600">
                <th className="py-1 pr-2">Tijdslot</th>
                <th className="py-1 pr-2 text-right">Bestellingen</th>
                <th className="py-1 pr-2 text-right">Dozen</th>
                <th className="py-1 text-right">Zakken</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => {
                const c = count(g.orders.flatMap((o) => o.boxes));
                return (
                  <tr key={g.label} className="border-b tabular-nums">
                    <td className="py-1 pr-2">{g.label}</td>
                    <td className="py-1 pr-2 text-right">{g.orders.length}</td>
                    <td className="py-1 pr-2 text-right">{c.dozen}</td>
                    <td className="py-1 text-right">{c.zakken}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <Totals orders={orders} label="Totaal afhalen" />
        </section>
      )}
    </main>
  );
}
