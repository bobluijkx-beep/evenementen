import { NextResponse, type NextRequest } from "next/server";
import {
  buildDeliveryRoute,
  loadPrintOrders,
  prisma,
  scopeEventsForActor,
  signPickupToken,
  zplLabels,
} from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { PRINT_ROLES, boxLabels, onlySlot, readOptions, readRollSize, sortForPacking } from "../../../shared";

/** Alle etiketten als ZPL-bestand voor een Zebra-labelprinter (rol), in dezelfde volgorde als de etikettenpagina. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const actor = await requireStaffRole([...PRINT_ROLES]);
  const { eventId } = await params;
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) return new NextResponse("Niet gevonden", { status: 404 });

  const sp = Object.fromEntries(request.nextUrl.searchParams.entries());
  const { filter, mode, includeDone, drivers, slot, one } = readOptions(sp);
  const size = readRollSize(one);
  const withQr = one("qr") === "1";
  const orders = onlySlot(await loadPrintOrders(event, { filter, includeDone }), slot);
  const { stopOf, stopLabel } = await buildDeliveryRoute(event, orders, mode, drivers);
  const zpl = zplLabels(
    boxLabels(sortForPacking(orders, stopOf)).map(({ o, box, contents }) => ({
      name: o.buyerName,
      kind: o.isDelivery ? `BEZORGEN · ${stopLabel.get(o.id) ?? "stop ?"}` : o.slot ? `AFHALEN ${o.slot}` : "AFHALEN",
      number: o.number,
      addressLines: o.addressLines,
      contents,
      box,
      eventName: event.name,
      qr: withQr ? signPickupToken(o.id) : null,
    })),
    size,
  );
  return new NextResponse(zpl, {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="etiketten-${event.slug}-${size.widthMm}x${size.heightMm}mm.zpl"`,
      "cache-control": "no-store",
    },
  });
}
