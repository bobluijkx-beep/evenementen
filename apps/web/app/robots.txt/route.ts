import { siteForRequest } from "@/lib/seo-host";

export const dynamic = "force-dynamic";

/** robots.txt per domein: alles mag in Google behalve de bestel-, betaal- en persoonlijke pagina's;
 * testadressen (*.vercel.app) helemaal niet. Met verwijzing naar de sitemap van dit domein. */
export async function GET() {
  const site = await siteForRequest();
  const body = site.indexable
    ? [
        "User-agent: *",
        "Allow: /",
        ...[
          "/api/",
          "/winkelwagen",
          "/afrekenen",
          "/bedankt",
          "/annulering",
          "/tickets/",
          "/k/",
          "/afmelden",
          "/verzoeken",
          "/dj",
          "/meten",
        ].map((p) => `Disallow: ${p}`),
        "",
        `Sitemap: ${site.origin}/sitemap.xml`,
        "",
      ].join("\n")
    : "User-agent: *\nDisallow: /\n";
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, s-maxage=3600" },
  });
}
