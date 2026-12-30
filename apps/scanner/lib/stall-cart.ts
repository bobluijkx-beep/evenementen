import "server-only";
import { prisma, priceCart, getTierGroupConfigs } from "@lions/core";

/* Verkoop uit de kassa controleren en prijzen voor de pinkoppeling. Bewust een kopie van de regels in
 * api/stall/sales (die route blijft ongewijzigd): zelfde producten, staffels en donatiegrenzen. */

const MIN_STALL_DONATION_CENTS = 50;
const MAX_STALL_DONATION_CENTS = 1_000_000;

export type PricedSale =
  | {
      ok: true;
      clientId: string;
      lines: { productId: string; quantity: number; lineCents: number }[];
      totalCents: number;
    }
  | { ok: false; error: string };

export async function priceStallSale(eventId: string, body: unknown): Promise<PricedSale> {
  const b = (body ?? null) as { clientId?: unknown; items?: unknown; donation?: unknown } | null;
  const clientId = typeof b?.clientId === "string" && /^[A-Za-z0-9-]{8,64}$/.test(b.clientId) ? b.clientId : null;
  const items = Array.isArray(b?.items)
    ? (b.items as { productId?: unknown; quantity?: unknown }[])
        .map((i) => ({ productId: String(i.productId ?? ""), quantity: Number(i.quantity) }))
        .filter((i) => i.productId && Number.isInteger(i.quantity) && i.quantity > 0 && i.quantity <= 1000)
    : [];
  const donationRaw = (b?.donation ?? null) as { productId?: unknown; amountCents?: unknown } | null;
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
  )
    return { ok: false, error: "Ongeldig donatiebedrag." };
  if (!clientId || (items.length === 0 && !donationReq)) return { ok: false, error: "Ongeldige verkoop." };

  const products = await prisma.product.findMany({
    where: { eventId, kind: "MERCHANDISE", availableInStall: true },
    select: { id: true, priceCents: true, priceTierGroupId: true },
  });
  const cart = priceCart(
    products.map((p) => ({ id: p.id, priceCents: p.priceCents, tierGroupId: p.priceTierGroupId })),
    await getTierGroupConfigs(eventId),
    items,
  );
  if (items.length > 0 && cart.lines.length === 0) return { ok: false, error: "Onbekende producten." };
  const donationProduct = donationReq
    ? await prisma.product.findFirst({
        where: { id: donationReq.productId, eventId, kind: "DONATION", availableInStall: true },
        select: { id: true },
      })
    : null;
  if (donationReq && !donationProduct) return { ok: false, error: "Onbekend donatieproduct." };
  const lines = [
    ...cart.lines.map((l) => ({ productId: l.productId, quantity: l.quantity, lineCents: l.lineCents })),
    ...(donationReq && donationProduct
      ? [{ productId: donationProduct.id, quantity: 1, lineCents: donationReq.amountCents }]
      : []),
  ];
  return { ok: true, clientId, lines, totalCents: cart.totalCents + (donationReq?.amountCents ?? 0) };
}
