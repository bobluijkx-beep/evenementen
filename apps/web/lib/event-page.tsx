import "server-only";
import { Render, type Data } from "@puckeditor/core";
import { prisma, readEventSite } from "@lions/core";
import { createPageConfig, type PageBuilderMetadata } from "@lions/ui/page-builder";
import { DonationModule } from "@/app/[eventSlug]/producten/donation-module";

const DEFAULT_DONATION_PRESETS_CENTS = [500, 1000, 2500];

/** Gepubliceerde pagina (of aanvullende secties) uit de paginabouwer van een evenement, kant-en-klaar
 * gerenderd; null als er (nog) niets gepubliceerd is. De echte producten en de context van het
 * contactformulier gaan mee als Puck-metadata. */
export async function renderEventPage(params: {
  event: { id: string; slug: string };
  path: string;
  basePath: string;
  currentPath: string;
  contactStatus?: PageBuilderMetadata["contactStatus"];
}): Promise<React.ReactNode | null> {
  const page = await prisma.eventPage.findUnique({
    where: { eventId_path: { eventId: params.event.id, path: params.path } },
    select: { publishedData: true },
  });
  if (!page?.publishedData) return null;

  const products = await prisma.product.findMany({
    where: { eventId: params.event.id, isActive: true, availableOnline: true, kind: { in: ["TICKET", "MERCHANDISE"] } },
    orderBy: [{ kind: "asc" }, { priceCents: "asc" }],
    select: {
      id: true,
      name: true,
      priceCents: true,
      imageUrl: true,
      totalStock: true,
      reservedStock: true,
      soldStock: true,
    },
  });
  // Donatieblok in de paginabouwer: de echte bedragkeuze (legt de donatie in de winkelwagen).
  const donationProduct = await prisma.product.findFirst({
    where: { eventId: params.event.id, kind: "DONATION", isActive: true, availableOnline: true },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, imageUrl: true, donationPresetsCents: true },
  });
  const eventSite = await prisma.event.findUnique({ where: { id: params.event.id }, select: { site: true } });
  const partner = readEventSite(eventSite?.site).partner;
  const metadata: PageBuilderMetadata = {
    partner,
    donation: donationProduct ? (
      <DonationModule
        productId={donationProduct.id}
        name={donationProduct.name}
        imageUrl={donationProduct.imageUrl}
        descriptionHtml={null}
        presetsCents={
          donationProduct.donationPresetsCents.length > 0
            ? donationProduct.donationPresetsCents
            : DEFAULT_DONATION_PRESETS_CENTS
        }
        eventSlug={params.event.slug}
      />
    ) : undefined,
    basePath: params.basePath,
    eventId: params.event.id,
    currentPath: params.currentPath,
    contactStatus: params.contactStatus,
    products: products.map((p) => ({
      id: p.id,
      name: p.name,
      priceCents: p.priceCents,
      imageUrl: p.imageUrl,
      soldOut: p.totalStock - p.reservedStock - p.soldStock <= 0,
    })),
  };
  return (
    <Render
      config={createPageConfig()}
      data={page.publishedData as unknown as Data}
      metadata={metadata as Record<string, unknown>}
    />
  );
}

/** ?verzonden=1 / ?fout=... van /api/contact -> status voor de contactformulier-sectie. */
export function contactStatusFrom(search: { verzonden?: string; fout?: string }): PageBuilderMetadata["contactStatus"] {
  if (search.verzonden === "1") return "sent";
  if (search.fout === "ontbrekend") return "missing";
  if (search.fout) return "error";
  return undefined;
}
