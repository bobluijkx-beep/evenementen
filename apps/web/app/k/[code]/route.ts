import { NextResponse, type NextRequest } from "next/server";
import { prisma, getEventPublicUrl, readEventThemeAssets } from "@lions/core";
import {
  ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
  CAMPAIGN_LINK_COOKIE,
  MAILING_REF_COOKIE,
  isValidCampaignCode,
} from "@lions/core/utils/campaign";
import { stripHtml } from "@/lib/strip-html";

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
          destination: true,
          event: { select: { slug: true, name: true, description: true, theme: true, domain: true } },
        },
      })
    : null;
  if (!link) return NextResponse.redirect(new URL("/", request.url));

  const base = getEventPublicUrl(link.event);
  const destination = new URL(`${base}${link.destination === "/" ? "" : link.destination}`);

  const userAgent = request.headers.get("user-agent") ?? "";
  if (CRAWLER_UA_PATTERN.test(userAgent)) {
    const { heroImageUrl } = readEventThemeAssets(link.event.theme);
    const description = link.event.description
      ? stripHtml(link.event.description).slice(0, 160)
      : `Bestel bij ${link.event.name}!`;
    const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
    const html = `<!doctype html>
<html lang="nl">
  <head>
    <meta charset="utf-8" />
    <title>${escape(link.event.name)}</title>
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${escape(link.event.name)}" />
    <meta property="og:description" content="${escape(description)}" />
    ${heroImageUrl ? `<meta property="og:image" content="${escape(heroImageUrl)}" />` : ""}
    <meta property="og:url" content="${escape(destination.toString())}" />
  </head>
  <body>
    <a href="${escape(destination.toString())}">${escape(link.event.name)}</a>
    <script>location.replace(${JSON.stringify(destination.toString())});</script>
  </body>
</html>`;
    return new NextResponse(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  }

  await prisma.campaignLink.update({ where: { id: link.id }, data: { clickCount: { increment: 1 } } });

  const response = NextResponse.redirect(destination);
  response.headers.set("cache-control", "no-store");
  response.cookies.set(CAMPAIGN_LINK_COOKIE, link.id, {
    maxAge: ATTRIBUTION_COOKIE_MAX_AGE_SECONDS,
    path: "/",
    sameSite: "lax",
  });
  response.cookies.delete(MAILING_REF_COOKIE);
  return response;
}
