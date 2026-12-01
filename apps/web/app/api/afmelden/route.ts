import { NextResponse, type NextRequest } from "next/server";
import { prisma, verifyUnsubscribeToken } from "@lions/core";

export const dynamic = "force-dynamic";

/** Doel van de List-Unsubscribe-kop in mailings (bulk-campaign.ts). Gmail/Outlook tonen daarmee een
 * eigen "Afmelden"-knop en sturen bij een klik een POST (RFC 8058 one-click) — die meldt direct af,
 * zonder pagina. Een GET (oudere mailprogramma's die de URL gewoon openen) gaat naar de gewone
 * afmeldpagina. */
export async function POST(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  const verified = token ? verifyUnsubscribeToken(token) : null;
  if (!verified) return NextResponse.json({ ok: false }, { status: 400 });

  await prisma.emailOptOut.upsert({
    where: { email: verified.email },
    create: { email: verified.email },
    update: {},
  });
  return NextResponse.json({ ok: true });
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token") ?? "";
  return NextResponse.redirect(new URL(`/afmelden?token=${encodeURIComponent(token)}`, request.url));
}
