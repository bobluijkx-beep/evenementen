import { NextResponse, type NextRequest } from "next/server";
import { prisma, scopeEventsForActor, getCampaignReport, campaignReportCsv } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";

/** Het campagne-overzicht als CSV (opent in Excel). */
export async function GET(request: NextRequest) {
  const actor = await requireStaffRole(["ADMIN", "EDITOR", "FINANCE"]);
  const eventId = request.nextUrl.searchParams.get("eventId") ?? "";
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) return new NextResponse("Niet gevonden", { status: 404 });

  const csv = campaignReportCsv(await getCampaignReport(event.id));
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="campagnes-${event.slug}.csv"`,
    },
  });
}
