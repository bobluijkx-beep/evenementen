import type { Metadata } from "next";
import { prisma, verifyUnsubscribeToken } from "@lions/core";

export const metadata: Metadata = { title: "Afmelden — Lionsclub Voorschoten" };

/** Afmelden voor wervende mailings (link onderaan elke mailing en {{afmeldlink}}). Bewust in de
 * neutrale clubopmaak ((club)/layout.tsx) en met een bevestiging op deze pagina zelf: de link
 * komt uit mail van elk evenement (feest, oliebollen, ...), dus geen doorsturen naar één
 * evenement. Het afmelden geldt voor alle evenementen (EmailOptOut is gedeeld). */
export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  const verified = token ? verifyUnsubscribeToken(token) : null;

  if (verified) {
    await prisma.emailOptOut.upsert({
      where: { email: verified.email },
      create: { email: verified.email },
      update: {},
    });
  }

  return (
    <main className="mx-auto flex max-w-xl flex-col items-center gap-4 px-4 py-16 text-center">
      {verified ? (
        <>
          <h1 className="font-heading text-2xl font-bold text-primary">Je bent afgemeld</h1>
          <p className="text-muted-foreground">
            {verified.email} ontvangt geen mailings meer van Lionsclub Voorschoten. Over je eigen bestellingen
            (bevestigingen en belangrijke wijzigingen) blijven we je wel mailen.
          </p>
        </>
      ) : (
        <>
          <h1 className="font-heading text-2xl font-bold text-destructive">Ongeldige afmeldlink</h1>
          <p className="text-muted-foreground">
            Deze link is ongeldig of onvolledig. Neem contact op als je toch geen mailings meer wilt ontvangen.
          </p>
        </>
      )}
    </main>
  );
}
