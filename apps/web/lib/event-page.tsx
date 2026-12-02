import "server-only";
import { Render, type Data } from "@puckeditor/core";
import { prisma } from "@lions/core";
import { createPageConfig, type PageBuilderMetadata } from "@lions/ui/page-builder";

/** Gepubliceerde pagina (of aanvullende secties) uit de paginabouwer van een evenement, kant-en-klaar
 * gerenderd; null als er (nog) niets gepubliceerd is. De echte producten en de context van het
 * contactformulier gaan mee als Puck-metadata. */
export async function renderEventPage(params: {
  event: { id: string };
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
  const metadata: PageBuilderMetadata = {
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
