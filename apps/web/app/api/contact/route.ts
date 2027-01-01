import { NextResponse, type NextRequest } from "next/server";
import {
  prisma,
  sendEmail,
  getContactFormRecipients,
  eventSender,
  formatDutchName,
  isValidEmail,
  normalizeEmail,
} from "@lions/core";

export const dynamic = "force-dynamic";

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Doel van de contactformulier-sectie uit de paginabouwer (gewoon HTML-formulier, geen JS). Mailt
 * het bericht naar de club (RESEND_FROM_EMAIL + ingestelde extra ontvangers + het antwoordadres
 * van het evenement) met de bezoeker als reply-to, en stuurt terug naar de pagina waar het
 * formulier stond met ?verzonden=1 of ?fout=... */
export async function POST(request: NextRequest) {
  const form = await request.formData();
  const naam = formatDutchName(String(form.get("naam") ?? "")).slice(0, 200);
  const email = normalizeEmail(String(form.get("email") ?? "")).slice(0, 200);
  const bericht = String(form.get("bericht") ?? "")
    .trim()
    .slice(0, 5000);
  const eventId = String(form.get("eventId") ?? "");
  const honeypot = String(form.get("website") ?? "").trim();

  // Alleen terug naar een pad op dezelfde site (geen open redirect naar elders).
  const returnRaw = String(form.get("return") ?? "/");
  const returnPath = returnRaw.startsWith("/") && !returnRaw.startsWith("//") ? returnRaw : "/";
  const back = (query: string) => {
    const url = new URL(returnPath, request.url);
    for (const key of ["verzonden", "fout"]) url.searchParams.delete(key);
    const [k, v] = query.split("=");
    url.searchParams.set(k, v);
    return NextResponse.redirect(url, 303);
  };

  if (honeypot) return back("verzonden=1");
  if (!naam || !email || !bericht || !isValidEmail(email)) return back("fout=ontbrekend");

  const event = eventId
    ? await prisma.event.findUnique({
        where: { id: eventId },
        select: {
          name: true,
          organizationId: true,
          senderName: true,
          senderEmail: true,
          replyToEmail: true,
          status: true,
        },
      })
    : null;
  if (!event || event.status !== "PUBLISHED") return back("fout=onbekend");

  const from = process.env.RESEND_FROM_EMAIL;
  if (!from) return back("fout=onbekend");
  const fromAddress = from.match(/<([^>]+)>/)?.[1] ?? from;
  const extra = await getContactFormRecipients(event.organizationId);
  const to = [...new Set([fromAddress, ...extra, ...(event.replyToEmail ? [event.replyToEmail] : [])])];

  const result = await sendEmail({
    to,
    subject: `Nieuw bericht via ${event.name} — ${naam}`,
    html: `
      <p><strong>Evenement:</strong> ${escapeHtml(event.name)}</p>
      <p><strong>Naam:</strong> ${escapeHtml(naam)}</p>
      <p><strong>E-mailadres:</strong> ${escapeHtml(email)}</p>
      <p><strong>Bericht:</strong></p>
      <p>${escapeHtml(bericht).replace(/\n/g, "<br />")}</p>
    `,
    replyTo: email,
    from: { ...eventSender({ ...event, replyToEmail: null }) },
  });
  if (!result.ok) {
    console.error("Contactformulier versturen mislukt", result.error);
    return back("fout=onbekend");
  }
  return back("verzonden=1");
}
