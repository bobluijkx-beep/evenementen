/* Hulpjes voor "Zet <jaar> klaar" (events/next-year.ts): datums een jaar opschuiven en id's van het oude
 * evenement vervangen door die van de kopie. Puur, getest in next-year-shift.test.ts. */

/** Jaar van een datum in Nederlandse tijd (een evenement op 31-12 om 23:30 hoort bij dat jaar). */
export function amsterdamYear(date: Date): number {
  return Number(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Amsterdam", year: "numeric" }).format(date));
}

/** Zelfde moment, een jaar later (29 februari wordt 1 maart). */
export function shiftYear(date: Date): Date;
export function shiftYear(date: Date | null): Date | null;
export function shiftYear(date: Date | null): Date | null {
  if (!date) return null;
  const d = new Date(date);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d;
}

/** Webadressen (foto's in de opslag staan onder het id van het oude evenement of product): blijven ongewijzigd. */
const URL_PATTERN = /https?:\/\/[^\s"'<>)\\]+/g;

function shiftPart(text: string, ids: Map<string, string>): string {
  let out = text.replace(
    /(?<!\d)(19|20)(\d{2})-(\d{2})-(\d{2})(?!\d)/g,
    (_, c: string, y: string, m: string, d: string) => {
      const year = Number(`${c}${y}`) + 1;
      // 29 februari bestaat niet elk jaar.
      if (m === "02" && d === "29") return `${year}-03-01`;
      return `${year}-${m}-${d}`;
    },
  );
  for (const [from, to] of ids) out = out.split(from).join(to);
  return out;
}

/** In een tekst (JSON, HTML): elke datum als 2026-12-30 (ook in 2026-12-30T14:00:00.000Z) een jaar later, en de
 * id's uit `ids` vervangen door hun kopie. Losse jaartallen ("sinds 1926", "2026") en webadressen blijven staan. */
export function shiftText(text: string, ids: Map<string, string> = new Map()): string {
  let out = "";
  let last = 0;
  for (const m of text.matchAll(URL_PATTERN)) {
    out += shiftPart(text.slice(last, m.index), ids) + m[0];
    last = m.index + m[0].length;
  }
  return out + shiftPart(text.slice(last), ids);
}

/** Zelfde als shiftText, voor een JSON-waarde (null blijft null). */
export function shiftJson<T>(value: T, ids: Map<string, string> = new Map()): T {
  if (value === null || value === undefined) return value;
  return JSON.parse(shiftText(JSON.stringify(value), ids)) as T;
}

/** "oliebol" of "oliebol-2026" → "oliebol-2027". */
export function nextSlug(slug: string, year: number): string {
  return `${slug.replace(/-(19|20)\d{2}$/, "")}-${year}`;
}

/** Een jaartal in de naam wordt het nieuwe jaar ("Oliebollen 2026" → "Oliebollen 2027"); anders blijft de naam. */
export function nextName(name: string, year: number): string {
  return name.replace(/\b(19|20)\d{2}\b/, String(year));
}
