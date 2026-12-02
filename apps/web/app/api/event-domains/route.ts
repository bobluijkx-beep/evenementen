import { NextResponse } from "next/server";
import { prisma } from "@lions/core";

// Niet vooraf bij de build invullen (daar is geen database), maar per verzoek — met een
// CDN-cache van een minuut, want middleware.ts vraagt dit bij (bijna) elk verzoek op en een
// gewijzigd domein in de admin mag best even duren voordat het meetelt.
export const dynamic = "force-dynamic";

/** Slug en eventueel eigen domein (Event.domain) van de gepubliceerde evenementen, voor de
 * domeinrouting in middleware.ts. Alleen slug + domein — beide zijn toch al openbaar. */
export async function GET() {
  const events = await prisma.event.findMany({
    where: { OR: [{ status: "PUBLISHED" }, { domain: { not: null } }] },
    select: { slug: true, domain: true },
  });
  return NextResponse.json(events, {
    headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" },
  });
}
