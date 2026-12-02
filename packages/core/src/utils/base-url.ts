import "server-only";

/** Basis-URL van de publieke website — gebruikt om absolute links te bouwen buiten de
 * request-cyclus om (afmeldlink, songverzoek-link, Mollie's redirect-/webhook-URL), waar
 * geen inkomend request beschikbaar is om het domein uit af te leiden. Valt terug op
 * localhost voor lokale ontwikkeling zonder deze variabele. */
export function getWebBaseUrl(): string {
  return process.env.NEXT_PUBLIC_WEB_URL ?? "http://localhost:3000";
}

/** Basis-URL voor links die bij één evenement horen (afmeldlink in een order-/eventmail, ticketlink,
 * keuzelink, terugkeer na betalen): het eigen domein van het evenement als dat is ingesteld, anders
 * het hoofddomein. Paden blijven gelijk (/<slug>/...), zodat beide domeinen dezelfde links bedienen.
 * Lokaal (localhost) altijd het hoofddomein, anders zou een test naar het live domein springen. */
/** Volledige publieke URL van een evenement, zonder afsluitende slash: het eigen domein
 * (https://www.oliebollenlions.nl — daar staat alles zonder /<slug>) of het hoofddomein met de
 * slug (https://lionsfeest.nl/feest). Lokaal altijd het hoofddomein + slug. Paden binnen het
 * evenement plak je erachter: `${getEventPublicUrl(event)}/producten`. */
export function getEventPublicUrl(event: { slug: string; domain: string | null }): string {
  const base = getWebBaseUrl();
  if (event.domain && !base.includes("localhost")) return `https://${event.domain}`;
  return `${base}/${event.slug}`;
}

export function getEventBaseUrl(event: { domain: string | null } | null | undefined): string {
  const base = getWebBaseUrl();
  if (!event?.domain || base.includes("localhost")) return base;
  return `https://${event.domain}`;
}
