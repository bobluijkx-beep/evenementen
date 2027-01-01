/* Klantgegevens netjes opmaken: namen, e-mail, telefoon, straat en plaats. Zonder imports en zonder "server-only":
 * dezelfde regels draaien in de browser (bij het verlaten van een veld) en op de server (bij het opslaan).
 * Getest in customer-format.test.ts. Postcode en huisnummer: zie address.ts. */

/** Tussenvoegsels die klein blijven (behalve als eerste woord): "Jan van der Berg", "Alphen aan den Rijn". */
const PARTICLES = new Set([
  "van",
  "de",
  "der",
  "den",
  "het",
  "'t",
  "te",
  "ter",
  "ten",
  "in",
  "op",
  "aan",
  "bij",
  "uit",
  "voor",
  "onder",
  "over",
  "'s",
  "d'",
  "la",
  "le",
  "les",
  "du",
  "des",
  "di",
  "da",
  "dos",
  "del",
  "della",
  "von",
  "zu",
  "vom",
  "zum",
  "zur",
  "am",
  "auf",
]);

const isLower = (s: string) => s === s.toLowerCase();
const isUpper = (s: string) => s === s.toUpperCase();

/** Eén woorddeel met een hoofdletter: "jansen" → "Jansen", "ijzerman" → "IJzerman", "o'brien" → "O'Brien",
 * "j.p." → "J.P.". Gemengd geschreven ("McDonald") blijft zoals het is. */
function capitalize(part: string): string {
  if (!part) return part;
  if (!isLower(part) && !isUpper(part)) return part;
  const lower = part.toLowerCase();
  if (/^[a-z]\.([a-z]\.?)*$/.test(lower)) return lower.toUpperCase(); // initialen
  let out = lower.startsWith("ij") ? "IJ" + lower.slice(2) : lower.charAt(0).toUpperCase() + lower.slice(1);
  out = out.replace(/^([A-Z])'([a-z])/, (_, a: string, b: string) => `${a}'${b.toUpperCase()}`); // O'Brien, D'Artagnan
  return out;
}

/**
 * Naam, straat of plaats met hoofdletters volgens de Nederlandse gewoonte: elk woord met een hoofdletter, behalve
 * tussenvoegsels midden in de naam. "piet VAN DER berg" → "Piet van der Berg", "van dijk" → "Van Dijk",
 * "anne-marie de vries-smit" → "Anne-Marie de Vries-Smit", "'s-gravenhage" → "'s-Gravenhage".
 */
export function formatDutchName(input: string): string {
  const words = input.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  return words
    .map((word, wi) => {
      const parts = word.split("-");
      return parts
        .map((part, pi) => {
          const lower = part.toLowerCase();
          const first = wi === 0 && pi === 0;
          const last = wi === words.length - 1 && pi === parts.length - 1;
          // "'s-Gravenhage", "'t Zand": het lidwoord vooraan blijft klein.
          if ((lower === "'s" || lower === "'t") && !last) return lower;
          if (PARTICLES.has(lower) && !first && !last) return lower;
          return capitalize(part);
        })
        .join("-");
    })
    .join(" ");
}

/** E-mailadres: spaties eraf en alles in kleine letters. */
export function normalizeEmail(input: string): string {
  return input.trim().replace(/\s+/g, "").toLowerCase();
}

/** Geldig formaat: iets, een @ en een domein met een punt (bv. naam@voorbeeld.nl). */
export function isValidEmail(input: string): boolean {
  return /^[a-z0-9._%+'-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(normalizeEmail(input));
}

/** Veelgebruikte domeinen, om tikfouten als "gmial.com" of "hotmail.con" te herkennen. */
const COMMON_DOMAINS = [
  "gmail.com",
  "hotmail.com",
  "hotmail.nl",
  "outlook.com",
  "outlook.nl",
  "live.nl",
  "live.com",
  "icloud.com",
  "me.com",
  "yahoo.com",
  "ziggo.nl",
  "kpnmail.nl",
  "planet.nl",
  "xs4all.nl",
  "home.nl",
  "casema.nl",
  "hetnet.nl",
  "chello.nl",
  "upcmail.nl",
  "telfort.nl",
  "online.nl",
  "quicknet.nl",
  "tele2.nl",
  "caiway.nl",
  "solcon.nl",
];

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** "jan@gmial.com" → "jan@gmail.com" (een suggestie, nooit automatisch); null als het er goed uitziet. */
export function suggestEmailFix(input: string): string | null {
  const email = normalizeEmail(input);
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const domain = email.slice(at + 1);
  if (!domain || COMMON_DOMAINS.includes(domain)) return null;
  const best = COMMON_DOMAINS.map((d) => ({ d, n: editDistance(domain, d) }))
    .filter((x) => x.n > 0 && x.n <= 2)
    .sort((a, b) => a.n - b.n)[0];
  return best ? `${email.slice(0, at)}@${best.d}` : null;
}

/**
 * Nederlands telefoonnummer als 10 cijfers die met 0 beginnen, zonder streepjes of spaties:
 * "06-12 34 56 78", "+31 6 12345678" en "0031612345678" → "0612345678". Null als dat niet lukt.
 */
export function normalizeDutchPhone(input: string): string | null {
  let digits = input.trim().replace(/[\s\-().\/]/g, "");
  if (!digits) return null;
  if (digits.startsWith("+31")) digits = "0" + digits.slice(3);
  else if (digits.startsWith("0031")) digits = "0" + digits.slice(4);
  digits = digits.replace(/^0\(?0\)?/, "0"); // "+31 (0)6…" → "06…"
  return /^0[1-9][0-9]{8}$/.test(digits) ? digits : null;
}

/**
 * Telefoonnummer van een klant: een Nederlands nummer als 10 cijfers met een 0 vooraan (zie normalizeDutchPhone), of
 * een buitenlands nummer met + en landcode ("+32 470 12 34 56" of "0032…" → "+32470123456"). Null als het geen van
 * beide is.
 */
export function normalizeCustomerPhone(input: string): string | null {
  const dutch = normalizeDutchPhone(input);
  if (dutch) return dutch;
  let digits = input.trim().replace(/[\s\-().\/]/g, "");
  if (digits.startsWith("00")) digits = "+" + digits.slice(2);
  return /^\+(?!31)[1-9][0-9]{7,14}$/.test(digits) ? digits : null;
}

/** Netnummers van 3 cijfers (incl. de 0); alle andere vaste nummers hebben een netnummer van 4 cijfers. */
const THREE_DIGIT_AREA_CODES = new Set(
  "010 013 015 020 023 024 026 030 033 035 036 038 040 043 045 046 050 053 055 058 070 071 072 073 074 075 076 077 078 079 085 088 091 097".split(
    " ",
  ),
);

/** Voor op het scherm en op papier: "06-12345678", "071-5123456", "0252-123456". Onbekend formaat: ongewijzigd. */
export function formatPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  const n = normalizeDutchPhone(phone);
  if (!n) return phone;
  if (n.startsWith("06")) return `06-${n.slice(2)}`;
  const area = THREE_DIGIT_AREA_CODES.has(n.slice(0, 3)) ? 3 : 4;
  return `${n.slice(0, area)}-${n.slice(area)}`;
}
