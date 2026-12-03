import { NextResponse, type NextRequest } from "next/server";
import { prisma, scopeEventsForActor, getEventBaseUrl, campaignQrPng, campaignQrSvg } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";

/** QR-code van een campagnelink als download: PNG (scherm, social) of SVG (drukwerk, scherp op elk formaat). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaffRole(["ADMIN", "EDITOR", "FINANCE"]);
  const { id } = await params;
  const link = await prisma.campaignLink.findUnique({ where: { id }, include: { event: true } });
  const [event] =
    link && link.event.organizationId === actor.organizationId ? await scopeEventsForActor(actor, [link.event]) : [];
  if (!link || !event) return new NextResponse("Niet gevonden", { status: 404 });

  const url = `${getEventBaseUrl(event)}/k/${link.code}`;
  const filename = `qr-${link.code}`;
  if (request.nextUrl.searchParams.get("format") === "svg") {
    const svg = await campaignQrSvg(url);
    return new NextResponse(svg, {
      headers: {
        "content-type": "image/svg+xml",
        "content-disposition": `attachment; filename="${filename}.svg"`,
      },
    });
  }
  const png = await campaignQrPng(url);
  return new NextResponse(new Uint8Array(png), {
    headers: {
      "content-type": "image/png",
      "content-disposition": `attachment; filename="${filename}.png"`,
    },
  });
}
