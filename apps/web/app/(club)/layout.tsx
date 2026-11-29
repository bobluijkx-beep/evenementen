import Link from "next/link";
import { CLUB_LOGO_SRC } from "@/lib/site-config";

// Officiële Lions-kleuren (blauw en geel), los van de huisstijl van welk evenement dan ook.
const CLUB_THEME = {
  "--background": "#ffffff",
  "--primary": "#00338d",
  "--ring": "#00338d",
} as React.CSSProperties;

/** Neutrale opmaak voor de clubpagina's die aan geen evenement hangen (homepage en contact):
 * geen kopbalk, winkelwagen of thema van een feest of verkoopactie. */
export default function ClubLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground" style={CLUB_THEME}>
      <div className="h-2 bg-[#ebb700]" />
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3">
          <Link href="/" className="flex items-center gap-3 font-heading text-lg font-bold text-primary">
            {CLUB_LOGO_SRC && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={CLUB_LOGO_SRC} alt="" className="h-14 w-auto" />
            )}
            Lionsclub Voorschoten
          </Link>
          <Link href="/contact" className="text-sm font-medium text-primary hover:underline">
            Contact
          </Link>
        </div>
      </header>
      <div className="flex-1">{children}</div>
      <footer className="border-t border-border py-4 text-center text-xs text-muted-foreground">
        Lionsclub Voorschoten
      </footer>
    </div>
  );
}
