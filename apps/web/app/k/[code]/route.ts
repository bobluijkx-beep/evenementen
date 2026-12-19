import { NextResponse, type NextRequest } from "next/server";
import { prisma, getEventPublicUrl, recordCampaignClick } from "@lions/core";
import {
  ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
  CAMPAIGN_LINK_COOKIE,
  MAILING_REF_COOKIE,
  isValidCampaignCode,
} from "@lions/core/utils/campaign";
import { linkPreviewHtml } from "@/lib/seo";
import { getClickVisitor, setVisitorCookie } from "@/lib/click-visitor";

// Linkvoorvertoningen (WhatsApp, Facebook, ...) en zoekmachines: geen klik tellen en geen redirect, maar
// een minimale pagina met de Open Graph-tags (zie de uitleg in app/tickets/[code]/route.ts).
const CRAWLER_UA_PATTERN =
  /whatsapp|facebookexternalhit|facebot|meta-externalagent|twitterbot|slackbot|telegrambot|linkedinbot|discordbot|redditbot|viber|line\/|skypeuripreview|pinterest|bot\b|crawler|spider|preview/i;

/** Campagnelink (admin → Campagnelinks): telt de klik, onthoudt de link in een cookie (laatste klik telt,
 * dus een eerder mailingcookie vervalt) en stuurt door naar de ingestelde pagina van het evenement. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ code: string }> },
): Promise<NextResponse> {
  const { code } = await params;
  const normalized = code.toLowerCase();
  const link = isValidCampaignCode(normalized)
    ? await prisma.campaignLink.findUnique({
        where: { code: normalized },
        select: {
          id: true,
          eventId: true,
          destination: true,
          event: {
            select: {
              slug: true,
              name: true,
              description: true,
              theme: true,
              domain: true,
              site: true,
              isVisible: true,
            },
          },
        },
      })
    : null;
  if (!link) return NextResponse.redirect(new URL("/", request.url));

  const base = getEventPublicUrl(link.event);
  const destination = new URL(`${base}${link.destination === "/" ? "" : link.destination}`);

  const userAgent = request.headers.get("user-agent") ?? "";
  if (CRAWLER_UA_PATTERN.test(userAgent)) {
    const html = await linkPreviewHtml(link.event, destination.toString(), `/k/${normalized}`);
    return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  }

  // Klik registreren (eigen, uitgesloten apparaten niet); een telfout mag de bezoeker nooit tegenhouden.
  const visitor = getClickVisitor(request);
  await recordCampaignClick({
    eventId: link.eventId,
    campaignLinkId: link.id,
    visitorId: visitor.visitorId,
    ipHash: visitor.ipHash,
  }).catch(() => undefined);

  const response = NextResponse.redirect(destination);
  if (visitor.isNew) setVisitorCookie(response, visitor.visitorId);
  response.headers.set("cache-control", "no-store");
  response.cookies.set(CAMPAIGN_LINK_COOKIE, link.id, {
    maxAge: ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
  });
  response.cookies.delete(MAILING_REF_COOKIE);
  return response;
}
