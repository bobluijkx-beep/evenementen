import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, Info } from "lucide-react";
import { prisma, describeTierGroup, readEventSite } from "@lions/core";
import { Badge } from "@lions/ui";
import { getPublicEvent } from "@/lib/get-event";
import { eventHref, getEventBasePath } from "@/lib/event-path";
import { AddToCartButton } from "./add-to-cart-button";

const euro = (cents: number) => `€${(cents / 100).toFixed(2).replace(".", ",")}`;

/** Productpagina: grote foto links, rechts naam, prijs, (staffel)korting, omschrijving, aantal en
 * bestelknop, de voordelen van het evenement (admin → Website) en het infoblok van het product
 * (bv. allergenen). Volgt het thema en de lettertypen van het evenement. */
export default async function ProductDetailPage({
  params,
}: {
  params: Promise<{ eventSlug: string; productId: string }>;
}) {
  const { eventSlug, productId } = await params;
  const event = await getPublicEvent(eventSlug);
  if (!event) notFound();
  const basePath = await getEventBasePath(event);
  const site = readEventSite(event.site);

  const product = await prisma.product.findUnique({
    where: { id: productId },
    include: { priceTierGroup: { include: { tiers: true } } },
  });
  // Een donatieproduct heeft geen vaste prijs en dus geen zinvolle detailpagina met deze
  // sjabloon (AddToCartButton kent geen "ander bedrag"-veld) — die leeft alleen als
  // DonationModule op /producten zelf, nooit op deze route.
  if (
    !product ||
    product.eventId !== event.id ||
    !product.isActive ||
    !product.availableOnline ||
    product.kind === "DONATION"
  )
    notFound();

  const available = product.totalStock - product.reservedStock - product.soldStock;
  // Andere producten in dezelfde kortingsgroep: de stuks tellen samen.
  const groupNames = product.priceTierGroupId
    ? (
        await prisma.product.findMany({
          where: {
            priceTierGroupId: product.priceTierGroupId,
            id: { not: product.id },
            isActive: true,
            availableOnline: true,
          },
          select: { name: true },
        })
      ).map((p) => p.name)
    : [];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <nav className="mb-5 text-sm text-muted-foreground">
        <Link href={eventHref(basePath)} className="hover:text-primary">
          Home
        </Link>
        <span className="mx-2">/</span>
        <Link href={eventHref(basePath, "/producten")} className="hover:text-primary">
          Producten
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">{product.name}</span>
      </nav>

      <div className="grid gap-8 md:grid-cols-[1.15fr_1fr] md:gap-12">
        <div className="aspect-square w-full overflow-hidden rounded-3xl bg-white shadow-lg">
          {product.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={product.imageUrl} alt="" className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center text-sm text-muted-foreground">Geen foto</div>
          )}
        </div>

        <div className="flex flex-col">
          <h1 className="font-display text-3xl leading-tight [font-weight:var(--pb-heading-weight,400)] sm:text-4xl">
            {product.name}
          </h1>
          <p className="mt-3 text-2xl">{euro(product.priceCents)}</p>
          {product.priceTierGroup && (
            <p className="mt-2 w-fit rounded-full bg-primary/15 px-3 py-1 text-sm font-semibold text-primary">
              Korting: {describeTierGroup({ ...product.priceTierGroup, tiers: product.priceTierGroup.tiers })}
            </p>
          )}
          {product.description && (
            <p className="mt-5 whitespace-pre-line text-base text-muted-foreground">{product.description}</p>
          )}

          <div className="mt-6 border-t border-border pt-6">
            {available <= 0 ? (
              <Badge variant="secondary">Uitverkocht</Badge>
            ) : (
              <AddToCartButton
                product={{
                  productId: product.id,
                  name: product.name,
                  priceCents: product.priceCents,
                  imageUrl: product.imageUrl,
                  kind: product.kind,
                  tierGroupId: product.priceTierGroupId ?? undefined,
                }}
                available={available}
                eventSlug={eventSlug}
                tierGroup={
                  product.priceTierGroup
                    ? {
                        id: product.priceTierGroup.id,
                        name: product.priceTierGroup.name,
                        mode: product.priceTierGroup.mode,
                        freeEvery: product.priceTierGroup.freeEvery,
                        discountCents: product.priceTierGroup.discountCents,
                        tiers: product.priceTierGroup.tiers.map((t) => ({
                          quantity: t.quantity,
                          totalCents: t.totalCents,
                        })),
                      }
                    : null
                }
                groupProductNames={groupNames}
              />
            )}
          </div>

          {site.usps.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-primary">
              {site.usps.map((usp) => (
                <li key={usp} className="flex items-center gap-1.5">
                  <Check aria-hidden className="size-4" />
                  {usp}
                </li>
              ))}
            </ul>
          )}

          {(product.infoTitle || product.infoText) && (
            <div className="mt-6 rounded-2xl border border-border border-l-4 border-l-primary bg-card p-5 text-card-foreground">
              {product.infoTitle && (
                <p className="flex items-center gap-2 font-semibold">
                  <Info aria-hidden className="size-5 text-primary" />
                  {product.infoTitle}
                </p>
              )}
              {product.infoText && (
                <p className="mt-2 whitespace-pre-line text-sm text-muted-foreground">{product.infoText}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
