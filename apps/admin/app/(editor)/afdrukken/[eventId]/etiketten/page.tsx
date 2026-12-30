import { buildDeliveryRoute, loadPrintOrders, qrCodeDataUrl, signPickupToken } from "@lions/core";
import { PrintBar } from "../../print-bar";
import {
  backHref,
  boxLabels,
  loadPrintEvent,
  onlySlot,
  readOptions,
  readRollSize,
  sortForPacking,
  type PrintSearch,
} from "../../shared";

export const metadata = { title: "Etiketten" };
export const dynamic = "force-dynamic";

/** Etiketvellen (mm). A4-vellen volgen de gangbare maten (bv. Avery L7165 en L7163); "los" = één etiket per
 * pagina voor een etiketprinter. */
const FORMATS = {
  "a4-8": {
    cols: 2,
    rows: 4,
    w: 99.1,
    h: 67.7,
    top: 13.1,
    left: 4.65,
    gap: 2.5,
    page: "A4",
    label: "A4, 8 per vel (99,1 × 67,7 mm)",
  },
  "a4-14": {
    cols: 2,
    rows: 7,
    w: 99.1,
    h: 38.1,
    top: 15.15,
    left: 4.65,
    gap: 2.5,
    page: "A4",
    label: "A4, 14 per vel (99,1 × 38,1 mm)",
  },
  los: {
    cols: 1,
    rows: 1,
    w: 100,
    h: 62,
    top: 0,
    left: 0,
    gap: 0,
    page: "100mm 62mm",
    label: "1 per pagina (100 × 62 mm)",
  },
} as const;
type LabelFormat = keyof typeof FORMATS;

export default async function LabelsPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: PrintSearch;
}) {
  const { eventId } = await params;
  const event = await loadPrintEvent(eventId);
  const { filter, mode, includeDone, slot, one, drivers } = readOptions(await searchParams);
  const roll = readRollSize(one);
  const withQr = one("qr") === "1";
  const isRoll = one("format") === "rol";
  const formatKey = (Object.keys(FORMATS).includes(one("format") ?? "") ? one("format") : "a4-8") as LabelFormat;
  // Rol (labelprinter, bv. Zebra): één etiket per pagina op het opgegeven formaat.
  const f = isRoll
    ? {
        cols: 1,
        rows: 1,
        w: roll.widthMm,
        h: roll.heightMm,
        top: 0,
        left: 0,
        gap: 0,
        page: `${roll.widthMm}mm ${roll.heightMm}mm`,
        label: `labelprinter, rol van ${roll.widthMm} × ${roll.heightMm} mm`,
      }
    : FORMATS[formatKey];
  const small = f.h < 50;
  const orders = onlySlot(await loadPrintOrders(event, { filter, includeDone }), slot);
  const { stopOf, stopLabel } = await buildDeliveryRoute(event, orders, mode, drivers);
  const sorted = sortForPacking(orders, stopOf);
  const qrOf = new Map(
    await Promise.all(
      sorted.map(async (o) => [o.id, withQr ? await qrCodeDataUrl(signPickupToken(o.id)) : null] as const),
    ),
  );
  // Eén etiket per doos.
  const labels = boxLabels(sorted).map((l) => ({ ...l, qr: qrOf.get(l.o.id) ?? null }));
  const perSheet = f.cols * f.rows;
  const sheets: (typeof labels)[] = [];
  for (let i = 0; i < labels.length; i += perSheet) sheets.push(labels.slice(i, i + perSheet));
  const sheetW = f.page === "A4" ? 210 : f.w;
  const sheetH = f.page === "A4" ? 297 : f.h;

  return (
    <main className="mx-auto p-6 print:p-0" style={{ maxWidth: `${sheetW + 20}mm` }}>
      <style>{`
        @page { size: ${f.page}; margin: 0; }
        .sheet { width: ${sheetW}mm; height: ${sheetH}mm; box-sizing: border-box; padding: ${f.top}mm 0 0 ${f.left}mm;
          display: grid; grid-template-columns: repeat(${f.cols}, ${f.w}mm); grid-auto-rows: ${f.h}mm; column-gap: ${f.gap}mm;
          break-after: page; overflow: hidden; }
        .label { width: ${f.w}mm; height: ${f.h}mm; box-sizing: border-box; padding: ${small ? "2.5mm 4mm" : "5mm 6mm"}; overflow: hidden; }
        @media screen { .sheet { background: white; border: 1px solid #ccc; margin-bottom: 12px; } .label { outline: 1px dashed #ddd; } }
      `}</style>
      <PrintBar
        title={`Etiketten — ${event.name} (${labels.length} etiketten voor dozen en zakken, ${sorted.length} bestellingen)`}
        backHref={backHref(event.id)}
        tip={
          isRoll
            ? `Formaat: ${f.label}. Kies in het afdrukvenster de Zebra (ZDesigner), papierformaat ${roll.widthMm} × ${roll.heightMm} mm (stel dat zo nodig in bij de voorkeursinstellingen van de printer), marges "Geen" en schaal 100%. Of download hieronder het ZPL-bestand.`
            : `Formaat: ${f.label}. Zet in het afdrukvenster de marges op "Geen" en de schaal op 100%, en druk eerst één vel af op gewoon papier om te zien of het past.`
        }
      />
      {isRoll && labels.length > 0 && (
        <p className="mb-4 text-sm print:hidden">
          <a
            href={`/afdrukken/${event.id}/etiketten/zpl?${new URLSearchParams({
              filter,
              route: mode,
              ...(includeDone ? { done: "1" } : {}),
              ...(withQr ? { qr: "1" } : {}),
              w: String(roll.widthMm),
              h: String(roll.heightMm),
            })}`}
            className="font-semibold underline underline-offset-2"
          >
            ZPL-bestand downloaden voor de Zebra ({labels.length} etiketten)
          </a>{" "}
          — stuur het met Zebra Setup Utilities (&quot;Open Printer Tools&quot; → Action → &quot;Send file&quot;) naar
          de printer: scherper en sneller dan via het afdrukvenster.
        </p>
      )}
      {labels.length === 0 && <p className="text-sm text-neutral-600 print:hidden">Geen bestellingen.</p>}
      {sheets.map((sheet, s) => (
        <div key={s} className="sheet">
          {sheet.map(({ o, qr, box, contents, key }) => {
            const stop = stopLabel.get(o.id);
            return (
              <div key={key} className="label flex gap-2">
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <p
                      className={`min-w-0 font-bold leading-tight ${small ? "truncate text-base" : "line-clamp-2 text-xl"}`}
                    >
                      {o.buyerName}
                    </p>
                    <p className={`shrink-0 font-bold leading-tight ${small ? "text-base" : "text-xl"}`}>{box}</p>
                  </div>
                  <p className={`font-bold ${small ? "text-xs" : "text-sm"}`}>
                    {o.isDelivery ? `BEZORGEN · ${stop ?? "stop ?"}` : o.slot ? `AFHALEN ${o.slot}` : "AFHALEN"}
                    <span className="font-normal text-neutral-600"> · {o.number}</span>
                  </p>
                  {o.isDelivery && !small && (
                    <p className="text-sm leading-snug">
                      {o.addressLines.map((l) => (
                        <span key={l} className="block truncate">
                          {l}
                        </span>
                      ))}
                    </p>
                  )}
                  {o.isDelivery && small && <p className="truncate text-xs">{o.addressLines.join(", ")}</p>}
                  <p className={`mt-auto leading-snug ${small ? "line-clamp-2 text-xs" : "line-clamp-3 text-sm"}`}>
                    {contents}
                  </p>
                  {!small && <p className="text-[10px] text-neutral-500">{event.name}</p>}
                </div>
                {qr && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={qr} alt="QR-code" className={small ? "size-[24mm]" : "size-[30mm]"} />
                )}
              </div>
            );
          })}
        </div>
      ))}
    </main>
  );
}
