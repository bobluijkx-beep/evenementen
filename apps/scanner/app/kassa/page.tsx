import Link from "next/link";
import { redirect } from "next/navigation";
import { prisma, getTierGroupConfigs, getMollieTerminal, staffYearProblem } from "@lions/core";
import { getScannerActor } from "@/lib/actor";
import { KassaClient } from "./kassa-client";

export const metadata = { title: "Kraamverkoop" };

/** Kassa voor de kraam: alleen voor verkopers (persoonlijke QR-code), met de producten van hun
 * evenement die in de kraam verkocht worden (Product.availableInStall). */
export default async function KassaPage() {
  const actor = await getScannerActor();
  if (!actor) redirect("/login");
  if (actor.kind !== "staff") {
    return (
      <main className="mx-auto max-w-md p-6 text-center">
        <p>De kraamverkoop opent via de persoonlijke QR-code van een verkoper.</p>
        <Link href="/" className="mt-4 inline-block underline">
          Terug
        </Link>
      </main>
    );
  }

  const products = await prisma.product.findMany({
    where: { eventId: actor.staff.eventId, kind: "MERCHANDISE", isActive: true, availableInStall: true },
    orderBy: [{ priceCents: "asc" }, { name: "asc" }],
    select: { id: true, name: true, priceCents: true, imageUrl: true, priceTierGroupId: true },
  });
  const tierGroups = await getTierGroupConfigs(actor.staff.eventId);
  // Donatieknop: het donatieproduct van het evenement, als dat in de kraam aan staat.
  const donation = await prisma.product.findFirst({
    where: { eventId: actor.staff.eventId, kind: "DONATION", isActive: true, availableInStall: true },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, donationPresetsCents: true },
  });

  // Tap-terminal of telefoon (Tap to Pay)? Alleen voor de juiste aanwijzing op het pinscherm.
  const posLinked = Boolean(actor.staff.usePosTerminal && actor.staff.posTerminalId);
  const terminal = posLinked
    ? await Promise.race([
        getMollieTerminal(actor.staff.event.organizationId, actor.staff.posTerminalId!),
        new Promise<null>((r) => setTimeout(() => r(null), 2500)),
      ])
    : null;

  return (
    <KassaClient
      staffName={actor.staff.name}
      eventName={actor.staff.event.name}
      products={products.map((p) => ({
        id: p.id,
        name: p.name,
        priceCents: p.priceCents,
        imageUrl: p.imageUrl,
        tierGroupId: p.priceTierGroupId,
      }))}
      tierGroups={tierGroups}
      posLinked={posLinked}
      posDevice={terminal?.brand === "Tap" ? "terminal" : "phone"}
      posTerminalName={terminal?.description ?? null}
      yearProblem={staffYearProblem(actor.staff)}
      donation={donation ? { id: donation.id, name: donation.name, presetsCents: donation.donationPresetsCents } : null}
    />
  );
}
