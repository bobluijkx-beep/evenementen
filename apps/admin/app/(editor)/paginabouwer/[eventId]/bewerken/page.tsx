import { notFound } from "next/navigation";
import type { Data } from "@puckeditor/core";
import {
  prisma,
  scopeEventsForActor,
  getEventThemeStyle,
  getEventPublicUrl,
  FIXED_EVENT_PAGES,
  isValidPagePath,
  readEventSite,
} from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { PageEditor } from "./page-editor";

export const metadata = { title: "Paginabouwer — Lionsclub Voorschoten" };

/** Volledig scherm (eigen routegroep, zonder admin-menu): de visuele paginabouwer voor de
 * startpagina van één evenement. */
export default async function PageBuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ pad?: string }>;
}) {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const { eventId } = await params;
  const path = (await searchParams).pad ?? "";
  if (!isValidPagePath(path)) notFound();

  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) notFound();

  const page = await prisma.eventPage.findUnique({ where: { eventId_path: { eventId, path } } });
  const products = await prisma.product.findMany({
    where: { eventId, isActive: true, availableOnline: true, kind: { in: ["TICKET", "MERCHANDISE"] } },
    orderBy: [{ kind: "asc" }, { priceCents: "asc" }],
    select: {
      id: true,
      name: true,
      kind: true,
      priceCents: true,
      imageUrl: true,
      totalStock: true,
      reservedStock: true,
      soldStock: true,
    },
  });
  // Voorbeeld van de bedragknoppen in het donatieblok.
  const donationProduct = await prisma.product.findFirst({
    where: { eventId, kind: "DONATION", isActive: true, availableOnline: true },
    orderBy: { createdAt: "asc" },
    select: { donationPresetsCents: true },
  });
  const { style, isDark } = getEventThemeStyle(event.theme);

  return (
    <PageEditor
      eventId={event.id}
      path={path}
      pageLabel={FIXED_EVENT_PAGES.find((p) => p.path === path)?.label ?? page?.title ?? path}
      eventName={event.name}
      initialData={(page?.draftData as Data | undefined) ?? null}
      isPublished={Boolean(page?.publishedData)}
      hasTickets={products.some((p) => p.kind === "TICKET")}
      siteUrl={`${getEventPublicUrl(event)}${path && !path.startsWith("_") ? `/${path}` : ""}`}
      metadata={{
        basePath: "",
        eventId: event.id,
        isEditor: true,
        donationPresetsCents: donationProduct?.donationPresetsCents,
        partner: readEventSite(event.site).partner,
        themeStyle: style,
        isDark,
        products: products.map((p) => ({
          id: p.id,
          name: p.name,
          priceCents: p.priceCents,
          imageUrl: p.imageUrl,
          soldOut: p.totalStock - p.reservedStock - p.soldStock <= 0,
        })),
      }}
    />
  );
}
