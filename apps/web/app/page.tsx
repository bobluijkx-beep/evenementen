import Link from "next/link";
import { cn, Starfield, buttonVariants } from "@lions/ui";
import { getPublicEvent } from "@/lib/get-event";
import { getEventThemeStyle } from "@/lib/event-theme-style";
import { HOME_EVENT_SLUG } from "@/lib/site-config";

// getPublicEvent doet een databasequery; die is tijdens `next build` niet beschikbaar.
export const dynamic = "force-dynamic";

/** Homepage (lionsfeest.nl) zolang er geen feest gepland staat. Bewust buiten de "(site)"-
 * routegroep: die zet de kopbalk met winkelwagen van HOME_EVENT_SLUG boven de pagina. Van dat
 * event lenen we alleen de huisstijl en het logo. Komt er weer een feest, vervang deze pagina dan
 * door `redirect(`/${HOME_EVENT_SLUG}`)`. */
export default async function HomePage() {
  const event = await getPublicEvent(HOME_EVENT_SLUG);
  const { style, isDark, logoUrl } = getEventThemeStyle(event?.theme);

  return (
    <div className={cn("min-h-screen bg-background text-foreground", isDark && "dark")} style={style}>
      {isDark && <Starfield />}
      <main className="relative z-0 mx-auto flex min-h-screen max-w-xl flex-col items-center justify-center gap-6 px-4 py-12 text-center">
        {logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="Lionsclub Voorschoten" className="h-40 w-auto" />
        )}
        <h1 className="font-display text-3xl sm:text-4xl">Op dit moment staan er geen feesten gepland</h1>
        <p className="text-muted-foreground">
          Houd deze pagina in de gaten: zodra er een nieuw feest is, lees je het hier. Heb je een vraag? Neem gerust
          contact met ons op.
        </p>
        <Link href="/contact" className={buttonVariants({ size: "lg" })}>
          Contact
        </Link>
        <p className="text-xs text-muted-foreground">Lionsclub Voorschoten</p>
      </main>
    </div>
  );
}
