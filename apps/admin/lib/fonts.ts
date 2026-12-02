import {
  Anton,
  Baloo_2,
  Bebas_Neue,
  DM_Serif_Display,
  Fraunces,
  Geist_Mono,
  Inter,
  Lora,
  Manrope,
  Montserrat,
  Nunito,
  Playfair_Display,
} from "next/font/google";

/* Lettertypen van de site. Manrope (--font-sans) en Anton (--font-display) zijn de standaard;
 * de overige zijn per evenement te kiezen (admin → Evenementen → Huisstijl, zie
 * packages/core/src/utils/event-site.ts HEADING_FONTS/BODY_FONTS) en worden pas gedownload als een
 * pagina ze echt gebruikt (preload: false). Zelfde lijst in apps/web/lib/fonts.ts (de publieke site); hier voor de voorvertoning
 * in de paginabouwer. */

const manrope = Manrope({ variable: "--font-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"], preload: false });
const anton = Anton({ variable: "--font-display", subsets: ["latin"], weight: "400" });

const fontManrope = Manrope({ variable: "--font-manrope", subsets: ["latin"], preload: false });
const fontAnton = Anton({ variable: "--font-anton", subsets: ["latin"], weight: "400", preload: false });
const fontFraunces = Fraunces({ variable: "--font-fraunces", subsets: ["latin"], preload: false });
const fontPlayfair = Playfair_Display({ variable: "--font-playfair", subsets: ["latin"], preload: false });
const fontDmSerif = DM_Serif_Display({ variable: "--font-dmserif", subsets: ["latin"], weight: "400", preload: false });
const fontBebas = Bebas_Neue({ variable: "--font-bebas", subsets: ["latin"], weight: "400", preload: false });
const fontMontserrat = Montserrat({ variable: "--font-montserrat", subsets: ["latin"], preload: false });
const fontBaloo = Baloo_2({ variable: "--font-baloo", subsets: ["latin"], preload: false });
const fontInter = Inter({ variable: "--font-inter", subsets: ["latin"], preload: false });
const fontNunito = Nunito({ variable: "--font-nunito", subsets: ["latin"], preload: false });
const fontLora = Lora({ variable: "--font-lora", subsets: ["latin"], preload: false });

export const fontVariables = [
  manrope,
  geistMono,
  anton,
  fontManrope,
  fontAnton,
  fontFraunces,
  fontPlayfair,
  fontDmSerif,
  fontBebas,
  fontMontserrat,
  fontBaloo,
  fontInter,
  fontNunito,
  fontLora,
]
  .map((f) => f.variable)
  .join(" ");
