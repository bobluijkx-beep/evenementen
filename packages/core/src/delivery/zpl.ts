/* Etiketten als ZPL (de printertaal van Zebra, bv. GK420d, 203 dpi = 8 punten per mm) voor een rol met een
 * vast etiketformaat. Puur, getest in zpl.test.ts. Eén ^XA…^XZ-blok per etiket. */

export interface ZplLabel {
  name: string;
  /** Bv. "BEZORGEN · stop 3" of "AFHALEN". */
  kind: string;
  number: string;
  addressLines: string[];
  contents: string;
  eventName: string;
  /** Inhoud van de QR-code (de ondertekende afhaalcode); null = geen QR. */
  qr: string | null;
  /** Doosnummer, bv. "2/3": groot rechtsboven. */
  box?: string | null;
}

/** Grootste afdrukbreedte van een 4-inch Zebra (GK420d): 104 mm. */
export const ZPL_MAX_WIDTH_MM = 104;
const DOTS_PER_MM = 8;
/** Modules van een QR-code met de afhaalcode (±71 tekens, foutcorrectie M → versie 5). */
const QR_MODULES = 37;

/** ^ en ~ zijn stuurtekens in ZPL; regeleinden horen niet in een veld. */
function field(text: string): string {
  return text
    .replace(/[\^~\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Ruwe schatting van de breedte (lettertype 0 is proportioneel, ±0,5 × de hoogte per teken). */
const CHAR = 0.5;
function linesNeeded(text: string, fontDots: number, widthDots: number): number {
  return Math.max(1, Math.ceil((text.length * fontDots * CHAR) / widthDots));
}

/** Inkorten tot het op `lines` regels past: ZPL drukt anders de rest over de laatste regel heen. */
function fit(text: string, fontDots: number, widthDots: number, lines: number): string {
  const max = Math.max(4, Math.floor((widthDots / (fontDots * CHAR)) * lines) - (lines > 1 ? 4 : 0));
  return text.length <= max ? text : `${text.slice(0, max - 2).trimEnd()}..`;
}

export function zplLabel(label: ZplLabel, size: { widthMm: number; heightMm: number }): string {
  const W = Math.round(Math.min(size.widthMm, ZPL_MAX_WIDTH_MM) * DOTS_PER_MM);
  const H = Math.round(size.heightMm * DOTS_PER_MM);
  // Klein (< 28 mm hoog): alles kort op één regel. Smal (< 45 mm, bv. 102 × 38 mm): naam op één regel, geen
  // evenementnaam onderaan.
  const tiny = H < 28 * DOTS_PER_MM;
  const compact = !tiny && H < 45 * DOTS_PER_MM;
  const m = (tiny || compact ? 2 : 3) * DOTS_PER_MM;
  // QR rechts: zo groot als past, maar hooguit ±35% van de breedte.
  const qrRoom = Math.min(H - 2 * m, Math.round(W * 0.35));
  const mag = Math.max(2, Math.min(10, Math.floor(qrRoom / QR_MODULES)));
  const qrDots = label.qr ? mag * QR_MODULES : 0;
  const textW = W - 2 * m - (label.qr ? qrDots + 2 * DOTS_PER_MM : 0);

  // Letterhoogte in punten (8 = 1 mm): zo groot als het etiket toelaat, goed leesbaar op de thermische printer.
  const nameFont = tiny ? 34 : compact ? 58 : H >= 70 * DOTS_PER_MM ? 64 : 56;
  const kindFont = tiny ? 26 : compact ? 36 : 36;
  const lineFont = tiny ? 24 : compact ? 32 : 32;
  const out: string[] = ["^XA", "^CI28", `^PW${W}`, `^LL${H}`, "^LH0,0"];
  // Bovenaan 2 mm extra: de printer begint een etiket vaak net iets te hoog, waardoor de naam tegen de rand kwam.
  let y = m + 2 * DOTS_PER_MM;
  const name = field(label.name);
  // Doosnummer rechtsboven, even groot als de naam; de naam krijgt dan minder breedte.
  const boxText = label.box ? field(label.box) : "";
  const boxW = boxText ? Math.round(boxText.length * nameFont * 0.6) + 2 * DOTS_PER_MM : 0;
  if (boxText) {
    out.push(`^FO${W - m - boxW},${y}^A0N,${nameFont},${nameFont}^FB${boxW},1,0,R^FD${boxText}^FS`);
  }
  const nameW = textW - (label.qr ? 0 : boxW);
  const nameLines = Math.min(tiny || compact ? 1 : 2, linesNeeded(name, nameFont, nameW));
  out.push(
    `^FO${m},${y}^A0N,${nameFont},${nameFont}^FB${nameW},${nameLines},0,L^FD${fit(name, nameFont, nameW, nameLines)}^FS`,
  );
  y += nameLines * nameFont + 6;
  out.push(
    `^FO${m},${y}^A0N,${kindFont},${kindFont}^FB${textW},1,0,L^FD${fit(field(`${label.kind} · ${label.number}`), kindFont, textW, 1)}^FS`,
  );
  y += kindFont + 8;
  const address = tiny ? [label.addressLines.join(", ")].filter(Boolean) : label.addressLines;
  for (const line of address) {
    out.push(`^FO${m},${y}^A0N,${lineFont},${lineFont}^FB${textW},1,0,L^FD${fit(field(line), lineFont, textW, 1)}^FS`);
    y += lineFont + 4;
  }
  // Inhoud onderaan, zoveel regels als er nog ruimte is (minstens één).
  const footer = tiny || compact ? 0 : 24 + 6;
  const room = Math.floor((H - m - footer - y - 6) / (lineFont + 4));
  const contentLines = Math.max(1, Math.min(room, linesNeeded(label.contents, lineFont, textW)));
  const contentY = H - m - footer - contentLines * (lineFont + 4);
  out.push(
    `^FO${m},${tiny || compact ? y + 4 : Math.max(y, contentY)}^A0N,${lineFont},${lineFont}^FB${textW},${contentLines},4,L^FD${fit(field(label.contents), lineFont, textW, contentLines)}^FS`,
  );
  if (footer > 0)
    out.push(`^FO${m},${H - m - 24}^A0N,24,24^FB${textW},1,0,L^FD${fit(field(label.eventName), 24, textW, 1)}^FS`);
  if (label.qr) {
    // ^BQ tekent vanaf de bovenkant een paar punten lager dan ^FO; verticaal gecentreerd.
    const qrY = Math.max(m - 10, Math.round((H - qrDots) / 2) - 10);
    out.push(`^FO${W - m - qrDots},${qrY}^BQN,2,${mag}^FDMA,${label.qr.replace(/[\^~]/g, "")}^FS`);
  }
  out.push("^PQ1", "^XZ");
  return out.join("\n");
}

export function zplLabels(labels: ZplLabel[], size: { widthMm: number; heightMm: number }): string {
  return labels.map((l) => zplLabel(l, size)).join("\n") + "\n";
}
