import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants, cn } from "@lions/ui";
import { CLUB_LOGO_SRC } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "Lionsclub Voorschoten",
  description: "Lionsclub Voorschoten — op dit moment staan er geen feesten gepland.",
};

// De pagina wordt elke 10 minuten opnieuw opgebouwd, zodat de tijdelijke oliebollenknop hieronder
// kort na de einddatum vanzelf verdwijnt zonder nieuwe deploy.
export const revalidate = 600;

/** Tijdelijke knop naar de oliebollenverkoop, zichtbaar tot 1 januari 2027 00:00 (Nederlandse tijd).
 * Zodra oliebollenlions.nl bestaat kan `href` daarheen; nu wijst hij naar de werkende winkel. */
const OLIEBOLLEN_PROMO = {
  href: "/oliebol",
  label: "Naar de oliebollenverkoop",
  until: new Date("2027-01-01T00:00:00+01:00"),
};

/** Homepage (lionsfeest.nl) zolang er geen feest gepland staat. Komt er weer een feest, vervang
 * deze pagina dan door een `redirect` naar het evenement. */
export default function HomePage() {
  const showOliebollen = Date.now() < OLIEBOLLEN_PROMO.until.getTime();

  return (
    <main className="mx-auto flex max-w-xl flex-col items-center gap-6 px-4 py-16 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={CLUB_LOGO_SRC} alt="Lionsclub Voorschoten" className="h-44 w-auto" />
      <h1 className="font-heading text-3xl font-bold text-primary">Op dit moment staan er geen feesten gepland</h1>
      <p className="text-muted-foreground">
        Houd deze pagina in de gaten: zodra er een nieuw feest is, lees je het hier. Heb je een vraag? Neem gerust
        contact met ons op.
      </p>
      <div className="flex flex-col items-center gap-3 sm:flex-row">
        {showOliebollen && (
          <Link
            href={OLIEBOLLEN_PROMO.href}
            className={cn(
              buttonVariants({ size: "lg" }),
              "bg-[#ebb700] font-semibold text-[#00338d] hover:bg-[#ebb700]/85",
            )}
          >
            {OLIEBOLLEN_PROMO.label}
          </Link>
        )}
        <Link href="/contact" className={buttonVariants({ size: "lg" })}>
          Contact
        </Link>
      </div>
    </main>
  );
}
