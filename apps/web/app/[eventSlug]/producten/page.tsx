import { redirectIfOffSeason } from "@/lib/off-season";
import { notFound } from "next/navigation";
import { prisma, listActiveBundlesForEvent, describeTierGroup } from "@lions/core";
import { getPublicEvent } from "@/lib/get-event";
import { eventHref, getEventBasePath } from "@/lib/event-path";
import { renderEventPage } from "@/lib/event-page";
import { eventPageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ eventSlug: string }> }) {
  const event = await getPublicEvent((await params).eventSlug);
  return event ? eventPageMetadata(event, "/producten", "Bestellen") : {};
}
import { ProductGrid } from "./product-grid";
import { BundleGrid } from "./bundle-grid";
import { DonationModule } from "./donation-module";

export default async function ProductsPage({ params }: { params: Promise<{ eventSlug: string }> }) {
  const { eventSlug } = await params;
  const event = await getPublicEvent(eventSlug);
  if (!event) notFound();
  await redirectIfOffSeason(event);
  const basePath = await getEventBasePath(event);

  if (event.isCancelled) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-8 md:max-w-4xl lg:max-w-6xl">
        <h1 className="font-display text-2xl">Producten</h1>
        <p className="mt-6 text-sm text-muted-foreground">
          Dit evenement is geannuleerd; er zijn geen artikelen meer te bestellen.
        </p>
      </main>
    );
  }

  const [products, bundles] = await Promise.all([
    prisma.product.findMany({
      where: { eventId: event.id, isActive: true, availableOnline: true },
      orderBy: { priceCents: "asc" },
      include: { priceTierGroup: { include: { tiers: true } } },
    }),
    listActiveBundlesForEvent(event.id),
  ]);

  // Korting al op de kaart tonen (niet pas in de winkelwagen).
  const withDiscount = products.map((p) => ({
    ...p,
    discountLabel: p.priceTierGroup ? describeTierGroup({ ...p.priceTierGroup, tiers: p.priceTierGroup.tiers }) : null,
  }));
  const ticketProducts = withDiscount.filter((p) => p.kind === "TICKET");
  const merchProducts = withDiscount.filter((p) => p.kind === "MERCHANDISE");
  // Doneren blijft ook na sluiting van online bestellen mogelijk (createOrder staat dan alleen donaties toe).
  const donationProducts = products.filter((p) => p.kind === "DONATION");

  // Aanvullende secties uit de paginabouwer ("Producten — secties bovenaan").
  const intro = await renderEventPage({
    event,
    path: "_producten",
    basePath,
    currentPath: eventHref(basePath, "/producten"),
  });

  return (
    <>
      {intro}
      <main className="mx-auto max-w-2xl px-4 py-8 md:max-w-4xl lg:max-w-6xl">
        <h1 className="font-display text-2xl">Producten</h1>

        {products.length === 0 && bundles.length === 0 && (
          <p className="mt-6 text-sm text-muted-foreground">Er zijn momenteel geen artikelen beschikbaar.</p>
        )}

        {bundles.length > 0 && (
          <div className="mt-6">
            <h2 className="mb-3 font-heading text-base font-medium">Combi&apos;s</h2>
            <BundleGrid bundles={bundles} basePath={basePath} />
          </div>
        )}

        {ticketProducts.length > 0 && (
          <div className="mt-6">
            <h2 className="mb-3 font-heading text-base font-medium">Tickets</h2>
            <ProductGrid products={ticketProducts} basePath={basePath} />
          </div>
        )}

        {merchProducts.length > 0 && (
          // scroll-mt: zodat de sticky header het kopje niet verbergt bij het
          // binnenspringen via een #feestartikelen-link (bv. vanuit de winkelwagen).
          <div id="feestartikelen" className="mt-6 scroll-mt-40">
            {/* Alleen een tussenkopje naast tickets (feest); bij een productverkoop zonder tickets
              (bv. oliebollen) staan de producten direct onder "Producten". */}
            {ticketProducts.length > 0 && <h2 className="mb-3 font-heading text-base font-medium">Feestartikelen</h2>}
            <ProductGrid products={merchProducts} basePath={basePath} />
          </div>
        )}

        {donationProducts.length > 0 && (
          // Zelfde scroll-mt-aanpak als #feestartikelen hierboven — doel van de nieuwe
          // "Doe een donatie"-knop op de homepage ([eventSlug]/page.tsx).
          <div id="donaties" className="mt-6 scroll-mt-40">
            {donationProducts.map((product) => (
              <div key={product.id} className="mt-6 first:mt-0">
                <h2 className="mb-3 font-heading text-base font-medium">{product.name}</h2>
                <DonationModule
                  productId={product.id}
                  name={product.name}
                  imageUrl={product.imageUrl}
                  descriptionHtml={product.description}
                  presetsCents={product.donationPresetsCents}
                  eventSlug={eventSlug}
                />
              </div>
            ))}
          </div>
        )}
      </main>
    </>
  );
}
