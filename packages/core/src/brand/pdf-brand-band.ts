import "server-only";
import {
  rgb,
  setCharacterSpacing,
  pushGraphicsState,
  popGraphicsState,
  type PDFDocument,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import { CLUB_LOGO_PNG_BASE64 } from "./club-logo-png";

/** Zelfde #0a0a0a als de kopbalk van de e-mail (email/layout.ts). */
export const BRAND_DARK = rgb(0.04, 0.04, 0.04);
const ACCENT_LINE = rgb(0.78, 0.79, 0.82);
const WHITE = rgb(1, 1, 1);

/** Hoogte van de merkbalk bovenaan elke pdf-bijlage. */
export const BRAND_BAND_HEIGHT = 128;
const PADDING_TOP = 20;
const LOGO_HEIGHT = 52;
const NAME = "LIONSCLUB VOORSCHOTEN";
const NAME_SIZE = 13;
const NAME_SPACING = 0.9;

/** Het Lions-logo uit de ingebakken PNG (geen netwerkverzoek nodig). */
export function embedClubLogo(pdf: PDFDocument): Promise<PDFImage> {
  return pdf.embedPng(Buffer.from(CLUB_LOGO_PNG_BASE64, "base64"));
}

/** Tekent de merkbalk zoals in de e-mail: donkere balk over de volle breedte met het logo, daaronder
 * "LIONSCLUB VOORSCHOTEN" in wit en een kort grijs lijntje. `top` is de bovenkant van de balk; geeft
 * de y-coördinaat van de onderkant terug. */
export function drawBrandBand(
  page: PDFPage,
  params: { top: number; width: number; logo: PDFImage; boldFont: PDFFont },
): number {
  const { top, width, logo, boldFont } = params;
  const bottom = top - BRAND_BAND_HEIGHT;
  page.drawRectangle({ x: 0, y: bottom, width, height: BRAND_BAND_HEIGHT, color: BRAND_DARK });

  // Logo passend binnen 52pt hoog en max. 160pt breed (een eventlogo kan een andere verhouding hebben).
  const scale = Math.min(LOGO_HEIGHT / logo.height, 160 / logo.width);
  const logoWidth = logo.width * scale;
  const logoHeight = logo.height * scale;
  const logoBottom = top - PADDING_TOP - LOGO_HEIGHT;
  page.drawImage(logo, {
    x: (width - logoWidth) / 2,
    y: logoBottom + (LOGO_HEIGHT - logoHeight) / 2,
    width: logoWidth,
    height: logoHeight,
  });

  // Clubnaam met wat letterspatiëring, net als de e-mail (letter-spacing: 0.06em).
  const nameWidth = boldFont.widthOfTextAtSize(NAME, NAME_SIZE) + NAME_SPACING * (NAME.length - 1);
  const nameBaseline = logoBottom - 12 - NAME_SIZE * 0.72;
  page.pushOperators(pushGraphicsState(), setCharacterSpacing(NAME_SPACING));
  page.drawText(NAME, { x: (width - nameWidth) / 2, y: nameBaseline, size: NAME_SIZE, font: boldFont, color: WHITE });
  page.pushOperators(popGraphicsState());

  page.drawRectangle({ x: (width - 48) / 2, y: nameBaseline - 13, width: 48, height: 2, color: ACCENT_LINE });

  return bottom;
}
