import { NextResponse } from "next/server";
import { prisma, priceCart, getTierGroupConfigs } from "@lions/core";
import { getScannerActor } from "@/lib/actor";

export const dynamic = "force-dynamic";

/** Registreert een kraamverkoop van de ingelogde verkoper. Het bedrag rekent de server zelf uit
 * (zelfde prijzen en staffels als de webshop); de browser stuurt alleen producten en aantallen.
 * Dezelfde `clientId` twee keer (opnieuw verzonden na een haperende verbinding) telt één keer. */
export async function POST(request: Request) {
  const actor = await getScannerActor();
  if (!actor || actor.kind !== "staff")
    return NextResponse.json({ ok: false, error: "Geen verkoper." }, { status: 401 });
  const staff = actor.staff;

  const body = (await request.json().catch(() => null)) as {
    clientId?: unknown;
    method?: unknown;
    soldAt?: unknown;
    items?: unknown;
  } | null;
  const clientId =
    typeof body?.clientId === "string" && /^[A-Za-z0-9-]{8,64}$/.test(body.clientId) ? body.clientId : null;
  const method = body?.method === "CASH" || body?.method === "CARD" ? body.method : null;
  const soldAtRaw = typeof body?.soldAt === "string" ? new Date(body.soldAt) : new Date();
  // Tijdstip van de verkoop op het apparaat (kan later binnenkomen bij offline); onzin -> nu.
  const soldAt =
    Number.isFinite(soldAtRaw.getTime()) && Math.abs(Date.now() - soldAtRaw.getTime()) < 7 * 24 * 3600 * 1000
      ? soldAtRaw
      : new Date();
  const items = Array.isArray(body?.items)
    ? (body.items as { productId?: unknown; quantity?: unknown }[])
        .map((i) => ({ productId: String(i.productId ?? ""), quantity: Number(i.quantity) }))
        .filter((i) => i.productId && Number.isInteger(i.quantity) && i.quantity > 0 && i.quantity <= 1000)
    : [];
  if (!clientId || !method || items.length === 0) {
    return NextResponse.json({ ok: false, error: "Ongeldige verkoop." }, { status: 400 });
  }

  const existing = await prisma.stallSale.findUnique({ where: { clientId }, select: { id: true } });
  if (existing) return NextResponse.json({ ok: true, duplicate: true });

  const products = await prisma.product.findMany({
    where: { eventId: staff.eventId, kind: "MERCHANDISE", availableInStall: true },
    select: { id: true, priceCents: true, priceTierGroupId: true },
  });
  const tierGroups = await getTierGroupConfigs(staff.eventId);
  const cart = priceCart(
    products.map((p) => ({ id: p.id, priceCents: p.priceCents, tierGroupId: p.priceTierGroupId })),
    tierGroups,
    items,
  );
  if (cart.lines.length === 0) return NextResponse.json({ ok: false, error: "Onbekende producten." }, { status: 400 });

  try {
    await prisma.stallSale.create({
      data: {
        eventId: staff.eventId,
        staffId: staff.id,
        staffName: staff.name,
        clientId,
        paymentMethod: method,
        totalCents: cart.totalCents,
        soldAt,
        items: {
          create: cart.lines.map((l) => ({ productId: l.productId, quantity: l.quantity, lineCents: l.lineCents })),
        },
      },
    });
  } catch (err) {
    // Gelijktijdig dubbel verzonden: de unieke clientId vangt het af.
    if ((err as { code?: string }).code === "P2002") return NextResponse.json({ ok: true, duplicate: true });
    throw err;
  }
  return NextResponse.json({ ok: true, totalCents: cart.totalCents });
}
