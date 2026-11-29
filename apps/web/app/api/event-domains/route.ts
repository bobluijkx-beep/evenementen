import { NextResponse } from "next/server";
import { prisma } from "@lions/core";

// Een minuut gecachet: middleware.ts vraagt dit bij (bijna) elk verzoek op, en een gewijzigd domein
// in de admin mag best even duren voordat het meetelt.
export const revalidate = 60;

/** Welke evenementen een eigen domein hebben (Event.domain), voor de domeinrouting in
 * middleware.ts. Alleen slug + domein — beide zijn toch al openbaar. */
export async function GET() {
  const events = await prisma.event.findMany({
    where: { domain: { not: null } },
    select: { slug: true, domain: true },
  });
  return NextResponse.json(events);
}
