/** Het Lions Voorschoten-logo: staat op elke e-mail (zwarte kopbalk), elke pdf-bijlage en elke pagina
 * van de website, zodat altijd duidelijk is dat de actie van de Lionsclub is. Client-safe (geen
 * server-only): ook de admin-voorbeeldweergave van e-mails gebruikt dit. Het bestand zelf staat in
 * apps/web/public/brand en wordt door de website geserveerd (op elk domein, ook de eventdomeinen). */
export const CLUB_LOGO_PATH = "/brand/lions-voorschoten.png";
export const CLUB_LOGO_WIDTH = 231;
export const CLUB_LOGO_HEIGHT = 218;

/** Absolute URL van het logo, voor in e-mails (mailclients hebben een volledige URL nodig). */
export function clubLogoUrl(baseUrl?: string): string {
  const base = baseUrl || process.env.NEXT_PUBLIC_WEB_URL || "https://lionsfeest.nl";
  return `${base.replace(/\/$/, "")}${CLUB_LOGO_PATH}`;
}

/** <img> voor de zwarte kopbalk van de e-mail (boven "Lionsclub Voorschoten"), met expliciete
 * width/height-attributen voor Outlook (zie event-branding.ts). */
export function clubLogoEmailHtml(height = 64, baseUrl?: string): string {
  const width = Math.round((CLUB_LOGO_WIDTH / CLUB_LOGO_HEIGHT) * height);
  return `<img src="${clubLogoUrl(baseUrl)}" alt="Lionsclub Voorschoten" width="${width}" height="${height}" style="display:block;width:${width}px;height:${height}px;margin:0 auto 14px auto;border:0;" />`;
}
