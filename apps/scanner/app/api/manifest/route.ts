import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/** Web-app-manifest (beginscherm-app). Met ?m=<verkoperscode> start de app op /?m=<code>, zodat de
 * verkoper ook in de beginscherm-app (eigen cookies op een iPhone) meteen is ingelogd; zie middleware. */
export function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("m");
  const validCode = code && /^[A-Za-z0-9_-]{20,100}$/.test(code) ? code : null;
  const manifest = {
    id: "/",
    name: "Lionsclub Voorschoten — Kraam & scanner",
    short_name: "Lions kraam",
    description: "Scanner en kraamverkoop van Lionsclub Voorschoten",
    start_url: validCode ? `/?m=${validCode}` : "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#ffffff",
    theme_color: "#2f7d78",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  };
  return NextResponse.json(manifest, {
    headers: { "content-type": "application/manifest+json; charset=utf-8", "cache-control": "private, no-store" },
  });
}
