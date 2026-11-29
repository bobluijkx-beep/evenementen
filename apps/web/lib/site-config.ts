/** Het event dat op dit moment als "startpagina" van de site fungeert — waar bv. een
 * afmelding na afloop naar terugstuurt.
 * Er is geen database-vlag voor "dit is hét hoofdevent"; dit is bewust één simpele,
 * makkelijk aan te passen constante. Bijwerken zodra een ander event de rol van
 * flaggschip-/homepagina overneemt. */
export const HOME_EVENT_SLUG = "feest";

/** Pad (onder apps/web/public) van het blauw-gele Lions-logo voor de neutrale clubpagina's;
 * null zolang het bestand er nog niet is, dan staat alleen de clubnaam er. */
export const CLUB_LOGO_SRC: string | null = null;
