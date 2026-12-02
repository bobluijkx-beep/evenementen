/* Pagina's die per evenement met de paginabouwer (EventPage) te ontwerpen zijn. Zonder imports en
 * zonder "server-only": ook de admin (client) gebruikt de lijsten.
 *
 * - "" (startpagina) en "contact" zijn volledige pagina's.
 * - Paden met een "_" ervoor zijn aanvullende secties bij een vaste pagina die moet blijven werken
 *   (productoverzicht, winkelwagen, afrekenen); die secties staan boven resp. onder het vaste deel.
 * - Eigen pagina's (bv. "zakelijk", "over-ons") staan op <evenement>/<pad>. */

export interface FixedEventPage {
  path: string;
  label: string;
  description: string;
}

export const FIXED_EVENT_PAGES: FixedEventPage[] = [
  { path: "", label: "Startpagina", description: "De eerste pagina die bezoekers zien." },
  { path: "contact", label: "Contact", description: "Contactpagina met formulier; zonder eigen ontwerp een standaardpagina." },
  { path: "_producten", label: "Producten — secties bovenaan", description: "Boven het productoverzicht, bv. een intro of staffelkorting." },
  { path: "_winkelwagen", label: "Winkelwagen — secties onderaan", description: "Onder de winkelwagen, bv. ophaalinformatie of vragen." },
  { path: "_afrekenen", label: "Afrekenen — secties onderaan", description: "Onder het afrekenformulier, bv. veilig betalen of vragen." },
];

/** Paden die al een vaste route hebben of gedeeld zijn; daar kan geen eigen pagina komen. */
export const RESERVED_PAGE_PATHS = [
  "producten",
  "winkelwagen",
  "afrekenen",
  "bedankt",
  "annulering",
  "contact",
  "afmelden",
  "tickets",
  "verzoeken",
  "dj",
  "api",
  "brand",
  "icons",
];

/** "Over ons!" -> "over-ons"; null bij leeg of gereserveerd. */
export function normalizePagePath(input: string): string | null {
  const path = input
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  if (!path || RESERVED_PAGE_PATHS.includes(path)) return null;
  return path;
}

export function isFixedPagePath(path: string): boolean {
  return FIXED_EVENT_PAGES.some((p) => p.path === path);
}

/** Geldig pad voor een EventPage: een vaste pagina of een eigen pagina met een net adres. */
export function isValidPagePath(path: string): boolean {
  return isFixedPagePath(path) || normalizePagePath(path) === path;
}
