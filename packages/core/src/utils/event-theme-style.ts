import { fontStyleVars } from "./event-site";

export interface EventThemeStyle {
  /** CSS-vars om als inline style op de themawrapper te zetten (zie theme.css). */
  style: Record<string, string>;
  isDark: boolean;
  logoUrl?: string;
  /** Bewegende achtergrond bovenop de sterrenhemel, bv. vuurwerk bij het thema "Oud en nieuw". */
  decoration?: "fireworks";
}

/** Kant-en-klare thema's (Event.theme.preset) die de héle kleurenset zetten — niet alleen
 * primary/background/accent zoals de losse kleurvelden, want bv. kaarten en randen van het
 * standaard donkere thema (theme.css .dark) zijn groenblauw en vloeken met middernachtblauw. */
const PRESETS: Record<string, { style: Record<string, string>; decoration?: "fireworks" }> = {
  // Oud en nieuw: middernachtblauw met goud, sterrenhemel en rustig vuurwerk.
  "oud-en-nieuw": {
    decoration: "fireworks",
    style: {
      "--background": "oklch(0.17 0.045 268)",
      "--foreground": "oklch(0.95 0.012 85)",
      "--card": "oklch(0.22 0.05 268)",
      "--card-foreground": "oklch(0.95 0.012 85)",
      "--popover": "oklch(0.22 0.05 268)",
      "--popover-foreground": "oklch(0.95 0.012 85)",
      "--primary": "oklch(0.83 0.13 85)",
      "--primary-foreground": "oklch(0.2 0.045 268)",
      "--secondary": "oklch(0.28 0.055 268)",
      "--secondary-foreground": "oklch(0.9 0.06 85)",
      "--muted": "oklch(0.26 0.045 268)",
      "--muted-foreground": "oklch(0.74 0.03 260)",
      "--accent": "oklch(0.3 0.06 268)",
      "--accent-foreground": "oklch(0.9 0.08 85)",
      "--border": "oklch(0.83 0.13 85 / 22%)",
      "--input": "oklch(1 0 0 / 16%)",
      "--ring": "oklch(0.83 0.13 85)",
    },
  },
};

export const THEME_PRESET_NAMES = Object.keys(PRESETS);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function str(value: unknown): string | undefined {
  return typeof value === "string" && value ? value : undefined;
}

/** Eigen kleur van het donatieblok (Event.theme.donationColor, hex): zet de --donation-*-variabelen die
 * .donation-card-light (apps/web/app/globals.css) gebruikt. Zonder kleur blijft het blok standaard groenblauw.
 * Tekst op de knoppen wordt donker op een lichte kleur (bv. geel) en wit op een donkere. */
function donationStyleVars(themeRaw: Record<string, unknown>): Record<string, string> {
  const hex = str(themeRaw.donationColor);
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return {};
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const light = luminance > 0.4;
  const dark = "oklch(0.22 0.03 260)";
  return {
    "--donation-primary": hex,
    "--donation-primary-foreground": light ? dark : "oklch(1 0 0)",
    "--donation-soft": `color-mix(in oklch, ${hex} 18%, white)`,
    // Het blok zelf in de donatiekleur; tekst en hoofdknoppen in contrast (donker op geel, wit op donker),
    // met de donatiekleur als knoptekst.
    "--donation-card": hex,
    "--donation-card-foreground": light ? dark : "oklch(1 0 0)",
    "--donation-card-muted": light ? `color-mix(in oklch, ${dark} 75%, ${hex})` : "oklch(0.92 0 0)",
    "--donation-button": light ? dark : "oklch(1 0 0)",
    "--donation-button-foreground": light ? hex : dark,
    // Tekst op het blok (bv. "Dank je wel!").
    "--donation-text": light ? dark : "oklch(1 0 0)",
  };
}

/** Leidt de per-event huisstijl (Event.theme, vrije-vorm JSON) af tot toepasbare
 * CSS-vars — gedeeld door [eventSlug]/layout.tsx en (site)/layout.tsx (de laatste past
 * 'm toe op HOME_EVENT_SLUG, zie lib/site-config.ts, zodat de niet-event-gebonden
 * pagina's — /contact, / — er precies zo uitzien als "de" homepage-event-pagina). */
export function getEventThemeStyle(theme: unknown): EventThemeStyle {
  const themeRaw = isRecord(theme) ? theme : {};
  const preset = PRESETS[str(themeRaw.preset) ?? ""];
  if (preset) {
    // Een preset bepaalt alle kleuren en is altijd donker; de losse kleurvelden tellen dan niet.
    return {
      style: { ...preset.style, ...fontStyleVars(themeRaw), ...donationStyleVars(themeRaw) },
      isDark: true,
      logoUrl: str(themeRaw.logoUrl),
      decoration: preset.decoration,
    };
  }
  const style: Record<string, string> = {};
  const primaryColor = str(themeRaw.primaryColor);
  const backgroundColor = str(themeRaw.backgroundColor);
  const accentColor = str(themeRaw.accentColor);
  if (primaryColor) style["--primary"] = primaryColor;
  if (backgroundColor) style["--background"] = backgroundColor;
  if (accentColor) style["--accent"] = accentColor;
  Object.assign(style, fontStyleVars(themeRaw), donationStyleVars(themeRaw));

  return {
    style,
    isDark: themeRaw.dark === "true",
    logoUrl: str(themeRaw.logoUrl),
  };
}
