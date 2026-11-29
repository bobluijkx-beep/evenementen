import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@lions/ui";
import { CLUB_LOGO_SRC } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Lionsclub Voorschoten",
  description: "Lionsclub Voorschoten — op dit moment staan er geen feesten gepland.",
};

/** Homepage (lionsfeest.nl) zolang er geen feest gepland staat. Komt er weer een feest, vervang
 * deze pagina dan door een `redirect` naar het evenement. */
export default function HomePage() {
  return (
    <main className="mx-auto flex max-w-xl flex-col items-center gap-6 px-4 py-16 text-center">
      {CLUB_LOGO_SRC && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={CLUB_LOGO_SRC} alt="Lions Clubs International" className="h-44 w-auto" />
      )}
      <h1 className="font-heading text-3xl font-bold text-primary">Op dit moment staan er geen feesten gepland</h1>
      <p className="text-muted-foreground">
        Houd deze pagina in de gaten: zodra er een nieuw feest is, lees je het hier. Heb je een vraag? Neem gerust
        contact met ons op.
      </p>
      <Link href="/contact" className={buttonVariants({ size: "lg" })}>
        Contact
      </Link>
    </main>
  );
}
