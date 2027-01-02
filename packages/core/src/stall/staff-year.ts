import { amsterdamYear } from "../events/next-year-shift";

/* Afspraak: een transactie (kraamverkoop, pinbetaling, factuur, kasregel) hoort altijd bij het evenement van het
 * kalenderjaar waarin hij plaatsvindt (Nederlandse tijd). Een verkopercode werkt alle jaren door (previousStaffId);
 * hier wordt uit die reeks de verkoper van het goede jaar gekozen. Puur, getest in staff-year.test.ts. */

export interface YearStaff {
  event: { startsAt: Date };
}

export function staffEventYear(staff: YearStaff): number {
  return amsterdamYear(staff.event.startsAt);
}

/** De verkoper uit de reeks (alle jaren van dezelfde verkoper) voor het gevraagde jaar. Bestaat dat jaar nog niet
 * (nog niet klaargezet), dan het laatste jaar ervóór, zodat de app wel opent maar niets op het verkeerde jaar
 * vastlegt (zie staffYearProblem). */
export function pickStaffForYear<T extends YearStaff>(chain: T[], year: number): T | null {
  if (chain.length === 0) return null;
  const exact = chain.find((s) => staffEventYear(s) === year);
  if (exact) return exact;
  const earlier = chain.filter((s) => staffEventYear(s) < year);
  if (earlier.length > 0) return earlier.reduce((a, b) => (staffEventYear(b) > staffEventYear(a) ? b : a));
  return chain.reduce((a, b) => (staffEventYear(b) < staffEventYear(a) ? b : a));
}

/** Waarom deze verkoper op dit moment niets mag vastleggen, of null als het jaar klopt. */
export function staffYearProblem(staff: YearStaff, when: Date = new Date()): string | null {
  const year = amsterdamYear(when);
  const eventYear = staffEventYear(staff);
  if (eventYear === year) return null;
  return eventYear < year
    ? `Er is nog geen evenement voor ${year} klaargezet. Vraag de beheerder om in de admin ${year} klaar te zetten; tot die tijd kan hier niets verkocht worden.`
    : `Dit evenement is van ${eventYear}; verkopen in ${year} kunnen hier niet worden vastgelegd.`;
}
