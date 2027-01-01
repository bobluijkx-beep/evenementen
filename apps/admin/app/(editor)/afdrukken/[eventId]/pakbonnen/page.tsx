import {
  boxContents,
  containerSummary,
  buildDeliveryRoute,
  loadPrintOrders,
  qrCodeDataUrl,
  signPickupToken,
} from "@lions/core";
import { PrintBar } from "../../print-bar";
import {
  backHref,
  loadPrintEvent,
  onlySlot,
  printedAt,
  readOptions,
  sortForPacking,
  type PrintSearch,
} from "../../shared";
import { formatPhone } from "@lions/core/utils/customer-format";

export const metadata = { title: "Pakbonnen" };
export const dynamic = "force-dynamic";

/** Pakbon per bestelling voor het inpakteam: wat erin moet, afvinken, en voor wie (afhalen of bezorgen + stop). */
export default async function PackingSlipsPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: PrintSearch;
}) {
  const { eventId } = await params;
  const event = await loadPrintEvent(eventId);
  const { filter, mode, includeDone, drivers, slot, one } = readOptions(await searchParams);
  const perPage = one("per") === "1" ? 1 : 2;
  const orders = onlySlot(await loadPrintOrders(event, { filter, includeDone }), slot);
  const { stopOf, stopLabel } = await buildDeliveryRoute(event, orders, mode, drivers);
  const sorted = sortForPacking(orders, stopOf);
  const slips = await Promise.all(sorted.map(async (o) => ({ o, qr: await qrCodeDataUrl(signPickupToken(o.id)) })));
  const printed = printedAt();

  return (
    <main className="mx-auto max-w-[210mm] p-6 text-sm print:p-0">
      <style>{`
        @page { size: A4; margin: 0; }
        .slip { height: ${perPage === 2 ? "148.5mm" : "297mm"}; padding: 12mm 14mm; box-sizing: border-box; break-inside: avoid; overflow: hidden; }
        .slip:nth-of-type(${perPage}n) { break-after: page; }
        ${perPage === 2 ? "@media print { .slip:nth-of-type(2n) { border-top: 1px dashed #999; } }" : ""}
        @media screen { .slip { border: 1px solid #ddd; margin-bottom: 8px; background: white; } }
      `}</style>
      <PrintBar
        title={`Pakbonnen — ${event.name}${slot ? ` · tijdslot ${slot}` : ""} (${slips.length})`}
        backHref={backHref(event.id)}
        tip={`Zet in het afdrukvenster de marges op "Geen" en de schaal op 100%. ${perPage === 2 ? "Twee pakbonnen per A4: knip langs de stippellijn." : "Eén pakbon per A4."} Afhalen staat op tijdslot en naam, bezorgen in de volgorde van de route.`}
      />
      {slips.length === 0 && <p className="text-neutral-600 print:hidden">Geen bestellingen.</p>}
      {slips.map(({ o, qr }) => {
        const stop = stopLabel.get(o.id);
        return (
          <section key={o.id} className="slip flex flex-col gap-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-wide text-neutral-500">Pakbon · {event.name}</p>
                <p className="text-2xl font-bold">{o.buyerName}</p>
                <p className="text-neutral-700">
                  Bestelnr. <span className="font-semibold">{o.number}</span>
                  {o.buyerPhone ? ` · ${formatPhone(o.buyerPhone)}` : ""}
                </p>
              </div>
              <div
                className={`rounded-md px-3 py-2 text-center font-bold text-white ${o.isDelivery ? "bg-neutral-900" : "bg-neutral-500"}`}
              >
                {o.isDelivery ? "BEZORGEN" : "AFHALEN"}
                {o.isDelivery && <span className="block text-2xl">{stop ?? "stop ?"}</span>}
                {!o.isDelivery && o.slot && <span className="block text-2xl tabular-nums">{o.slot}</span>}
              </div>
            </div>
            {o.isDelivery && (
              <p className="text-base">
                {o.addressLines.map((l) => (
                  <span key={l} className="block">
                    {l}
                  </span>
                ))}
              </p>
            )}
            <table className="w-full border-collapse text-base">
              <thead>
                <tr className="border-b-2 border-neutral-800 text-left text-xs uppercase text-neutral-600">
                  <th className="w-10 py-1">✓</th>
                  <th className="w-20 py-1 text-right pr-4">Aantal</th>
                  <th className="py-1">Product</th>
                </tr>
              </thead>
              <tbody>
                {o.items.map((i) => (
                  <tr key={i.name} className="border-b">
                    <td className="py-2">
                      <span className="inline-block size-6 border-2 border-neutral-700" />
                    </td>
                    <td className="py-2 pr-4 text-right text-2xl font-bold tabular-nums">{i.quantity}</td>
                    <td className="py-2">{i.name}</td>
                  </tr>
                ))}
                {o.powderedSugarBags > 0 && (
                  <tr className="border-b">
                    <td className="py-2">
                      <span className="inline-block size-6 border-2 border-neutral-700" />
                    </td>
                    <td className="py-2 pr-4 text-right text-2xl font-bold tabular-nums">{o.powderedSugarBags}</td>
                    <td className="py-2 text-lg">Zakje poedersuiker</td>
                  </tr>
                )}
                <tr>
                  <td />
                  <td className="py-2 pr-4 text-right font-bold tabular-nums">{o.units}</td>
                  <td className="py-2 text-neutral-600">
                    stuks totaal · <span className="font-bold text-neutral-900">{containerSummary(o.boxes)}</span>
                  </td>
                </tr>
              </tbody>
            </table>
            {o.boxes.length > 0 && (
              <div className="rounded-md border border-neutral-300 px-3 py-2">
                <p className="text-xs uppercase tracking-wide text-neutral-500">Indeling per doos/zak</p>
                <ul className="mt-1 flex flex-col gap-0.5">
                  {o.boxes.map((b, i) => (
                    <li key={i} className="flex gap-3">
                      <span className="inline-block size-4 shrink-0 translate-y-0.5 border-2 border-neutral-700" />
                      <span className="w-14 shrink-0 font-bold tabular-nums">
                        {i + 1}/{o.boxes.length}
                      </span>
                      <span className="w-10 shrink-0 font-semibold">{b.kind === "bag" ? "Zak" : "Doos"}</span>
                      <span>{boxContents(b)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="mt-auto flex items-end justify-between gap-4">
              <div className="flex flex-col gap-3">
                <p>Ingepakt door: ______________________</p>
                <p className="text-xs text-neutral-500">
                  {o.doneAt ? "Let op: al afgehaald/bezorgd · " : ""}Afgedrukt {printed}
                </p>
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr} alt="QR-code afhalen/bezorgen" className="size-24" />
            </div>
          </section>
        );
      })}
    </main>
  );
}
