import { NextResponse } from "next/server";
import {
  amsterdamYear,
  findStaffByToken,
  getTierGroupConfigs,
  parseAmsterdamDatetimeLocal,
  priceCart,
  prisma,
  staffYearProblem,
} from "@lions/core";
import { getScannerActor } from "@/lib/actor";

export const dynamic = "force-dynamic";

/** Kleinste donatie in de kraam (gelijk aan MIN_STALL_DONATION_CENTS in kassa/kassa-client.tsx); online
 * geldt MIN_DONATION_CENTS. Bovengrens tegen tikfouten. */
const MIN_STALL_DONATION_CENTS = 50;
const MAX_STALL_DONATION_CENTS = 1_000_000;

/** Datum (JJJJ-MM-DD) n dagen later. */
function addDays(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** Kraamverkopen van één dag (Nederlandse tijd; ?datum=JJJJ-MM-DD, standaard vandaag) van het evenement
 * van de verkoper (alle verkopers), met de dagtotalen per betaalmethode: om bij twijfel te controleren of
 * een verkoop goed is doorgekomen en of de kas klopt. Ongedaan gemaakte verkopen staan in de lijst maar
 * tellen niet mee; testverkopen die in de admin op inactief staan ontbreken helemaal. */
export async function GET(request: Request) {
  const actor = await getScannerActor();
  if (!actor || actor.kind !== "staff")
    return NextResponse.json({ ok: false, error: "Geen verkoper." }, { status: 401 });

  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
  const asked = new URL(request.url).searchParams.get("datum") ?? "";
  const day = /^\d{4}-\d{2}-\d{2}$/.test(asked) && Number.isFinite(Date.parse(asked)) ? asked : today;
  const from = parseAmsterdamDatetimeLocal(`${day}T00:00`);
  const to = parseAmsterdamDatetimeLocal(`${addDays(day, 1)}T00:00`);
  const where = { eventId: actor.staff.eventId, isVisible: true, soldAt: { gte: from, lt: to } };

  const [sales, sums] = await Promise.all([
    prisma.stallSale.findMany({
      where,
      orderBy: { soldAt: "desc" },
      take: 500,
      select: {
        clientId: true,
        soldAt: true,
        staffName: true,
        paymentMethod: true,
        totalCents: true,
        voidedAt: true,
        items: { select: { quantity: true, lineCents: true, product: { select: { name: true, kind: true } } } },
      },
    }),
    // Totalen uit de database zelf: kloppen ook als de lijst bij heel veel verkopen is afgekapt.
    prisma.stallSale.groupBy({
      by: ["paymentMethod"],
      where: { ...where, voidedAt: null },
      _sum: { totalCents: true },
      _count: { _all: true },
    }),
  ]);
  const total = (method: "CASH" | "CARD") => {
    const row = sums.find((r) => r.paymentMethod === method);
    return { cents: row?._sum.totalCents ?? 0, count: row?._count._all ?? 0 };
  };

  return NextResponse.json({
    ok: true,
    date: day,
    today,
    totals: { CASH: total("CASH"), CARD: total("CARD") },
    truncated: sales.length === 500,
    sales: sales.map((s) => ({
      clientId: s.clientId,
      soldAt: s.soldAt.toISOString(),
      staffName: s.staffName,
      method: s.paymentMethod,
      totalCents: s.totalCents,
      voided: s.voidedAt !== null,
      items: s.items.map((i) =>
        i.product.kind === "DONATION"
          ? { label: "Donatie", amountCents: i.lineCents }
          : { label: i.product.name, quantity: i.quantity },
      ),
    })),
  });
}

/** Registreert een kraamverkoop van de ingelogde verkoper. Het bedrag rekent de server zelf uit
 * (zelfde prijzen en staffels als de webshop); de browser stuurt alleen producten en aantallen.
 * Dezelfde `clientId` twee keer (opnieuw verzonden na een haperende verbinding) telt één keer. */
export async function POST(request: Request) {
  const actor = await getScannerActor();
  if (!actor || actor.kind !== "staff")
    return NextResponse.json({ ok: false, error: "Geen verkoper." }, { status: 401 });
  const loggedIn = actor.staff;

  const body = (await request.json().catch(() => null)) as {
    clientId?: unknown;
    method?: unknown;
    soldAt?: unknown;
    items?: unknown;
    donation?: unknown;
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
  const donationRaw = (body?.donation ?? null) as { productId?: unknown; amountCents?: unknown } | null;
  const donationReq =
    donationRaw && typeof donationRaw === "object"
      ? { productId: String(donationRaw.productId ?? ""), amountCents: Number(donationRaw.amountCents) }
      : null;
  if (
    donationReq &&
    (!donationReq.productId ||
      !Number.isInteger(donationReq.amountCents) ||
      donationReq.amountCents < MIN_STALL_DONATION_CENTS ||
      donationReq.amountCents > MAX_STALL_DONATION_CENTS)
  ) {
    return NextResponse.json({ ok: false, error: "Ongeldig donatiebedrag." }, { status: 400 });
  }
  if (!clientId || !method || (items.length === 0 && !donationReq)) {
    return NextResponse.json({ ok: false, error: "Ongeldige verkoop." }, { status: 400 });
  }

  const existing = await prisma.stallSale.findUnique({ where: { clientId }, select: { id: true } });
  if (existing) return NextResponse.json({ ok: true, duplicate: true });

  // Afspraak: een verkoop hoort bij het evenement van het jaar waarin hij plaatsvond. Een offline verkoop van
  // 31 december die pas in januari binnenkomt, gaat dus nog naar het oude jaar. Bestaat dat jaar niet, dan 503:
  // de kassa bewaart de verkoop en probeert het later opnieuw (een 4xx zou hem weggooien).
  let staff = loggedIn;
  if (staffYearProblem(staff, soldAt)) {
    const forYear = await findStaffByToken(loggedIn.token, amsterdamYear(soldAt));
    const problem = forYear ? staffYearProblem(forYear, soldAt) : staffYearProblem(loggedIn, soldAt);
    if (!forYear || problem) return NextResponse.json({ ok: false, error: problem }, { status: 503 });
    staff = forYear;
  }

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
  if (items.length > 0 && cart.lines.length === 0) {
    return NextResponse.json({ ok: false, error: "Onbekende producten." }, { status: 400 });
  }
  // Donatie: alleen tegen het donatieproduct van dit evenement (kraam aan), als één regel met het bedrag.
  const donationProduct = donationReq
    ? await prisma.product.findFirst({
        where: { id: donationReq.productId, eventId: staff.eventId, kind: "DONATION", availableInStall: true },
        select: { id: true },
      })
    : null;
  if (donationReq && !donationProduct) {
    return NextResponse.json({ ok: false, error: "Onbekend donatieproduct." }, { status: 400 });
  }
  const lines = [
    ...cart.lines.map((l) => ({ productId: l.productId, quantity: l.quantity, lineCents: l.lineCents })),
    ...(donationReq && donationProduct
      ? [{ productId: donationProduct.id, quantity: 1, lineCents: donationReq.amountCents }]
      : []),
  ];
  const totalCents = cart.totalCents + (donationReq?.amountCents ?? 0);

  try {
    await prisma.stallSale.create({
      data: {
        eventId: staff.eventId,
        staffId: staff.id,
        staffName: staff.name,
        clientId,
        paymentMethod: method,
        totalCents,
        soldAt,
        items: { create: lines },
      },
    });
  } catch (err) {
    // Gelijktijdig dubbel verzonden: de unieke clientId vangt het af.
    if ((err as { code?: string }).code === "P2002") return NextResponse.json({ ok: true, duplicate: true });
    throw err;
  }
  return NextResponse.json({ ok: true, totalCents });
}
