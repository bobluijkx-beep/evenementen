"use server";

import { redirect } from "next/navigation";
import {
  prisma,
  sendEmail,
  getContactFormRecipients,
  formatDutchName,
  isValidEmail,
  normalizeEmail,
} from "@lions/core";
import { HOME_EVENT_SLUG } from "@/lib/site-config";

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Verstuurt een ingevuld contactformulier naar het clubadres (RESEND_FROM_EMAIL — hetzelfde
 * adres dat nu al als afzender van alle andere mail gebruikt wordt) plus eventuele extra
 * ontvangers die het bestuur zelf heeft ingesteld (/settings, getContactFormRecipients),
 * met de bezoeker als reply-to zodat het bestuur er direct op kan reageren. Geen
 * database-opslag van het bericht zelf: dit is puur een doorgeefluik, net als de rest van
 * de mailflow (sendEmail in packages/core).
 *
 * Na een geslaagde verzending blijft de bezoeker op de contactpagina (los van elk evenement)
 * en verschijnt daar de bevestiging.
 */
export async function submitContactForm(formData: FormData): Promise<void> {
  const naam = formatDutchName(String(formData.get("naam") ?? "")).slice(0, 200);
  const email = normalizeEmail(String(formData.get("email") ?? ""));
  const bericht = String(formData.get("bericht") ?? "").trim();
  // Honeypot: onzichtbaar voor mensen (zie page.tsx), bots die elk veld invullen tuinen
  // er vaak in. Doe alsof het gelukt is — geen signaal teruggeven dat dit gedetecteerd is.
  const honeypot = String(formData.get("website") ?? "").trim();
  if (honeypot) redirect("/contact?verzonden=1");

  if (!naam || !email || !bericht || !isValidEmail(email)) {
    redirect("/contact?fout=ontbrekend");
  }

  const from = process.env.RESEND_FROM_EMAIL;
  if (!from) {
    console.error("Contactformulier: RESEND_FROM_EMAIL ontbreekt, kan niet versturen.");
    redirect("/contact?fout=onbekend");
  }

  // Het contactformulier hangt niet onder een specifiek event (geen [eventSlug] in de
  // route), maar organizationId is nodig om de zelf-ingestelde extra ontvangers op te
  // halen — HOME_EVENT_SLUG dient hier alleen om de organisatie te vinden.
  const homeEvent = await prisma.event.findUnique({
    where: { slug: HOME_EVENT_SLUG },
    select: { organizationId: true },
  });
  const extraRecipients = homeEvent ? await getContactFormRecipients(homeEvent.organizationId) : [];
  const to = [from, ...extraRecipients.filter((addr) => addr !== from)];

  const html = `
    <p><strong>Naam:</strong> ${escapeHtml(naam)}</p>
    <p><strong>E-mailadres:</strong> ${escapeHtml(email)}</p>
    <p><strong>Bericht:</strong></p>
    <p>${escapeHtml(bericht).replace(/\n/g, "<br />")}</p>
  `;

  const result = await sendEmail({
    to,
    subject: `Nieuw bericht via het contactformulier — ${naam}`,
    html,
    replyTo: email,
  });

  if (!result.ok) {
    console.error("Contactformulier versturen mislukt", result.error);
    redirect("/contact?fout=onbekend");
  }

  redirect("/contact?verzonden=1");
}
