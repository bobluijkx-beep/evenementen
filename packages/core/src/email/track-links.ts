/* Links naar de eigen website in een mailing meetbaar maken: https://www.oliebollenlions.nl/producten in
 * de mail wordt <ticketlink>?naar=/producten, zodat de klik (net als {{ticketlink}}) de mailing onthoudt
 * (feest_ref-cookie, admin → Campagnelinks) en daarna gewoon op die pagina uitkomt. Zonder imports:
 * puur en los te testen. */

/** Pad binnen het evenement dat /tickets/<code>?naar=... mag openen: begint met één "/", zonder
 * protocol of vreemde tekens (geen open redirect). */
export function isSafeTrackedPath(path: string): boolean {
  return /^\/(?!\/)[A-Za-z0-9\-._~/?=&%#+]*$/.test(path) && path.length <= 300;
}

/** Paden die niet via de meetlink mogen (afmelden, de meetlinks zelf, songverzoeken, API). */
const SKIP_PATH = /^\/(afmelden|tickets|k|verzoeken|dj|meten|api)(\/|$|\?)/;

export function trackOwnSiteLinks(
  html: string,
  opts: { ticketlink: string; eventDomain: string | null; webBaseUrl: string; eventSlug: string },
): string {
  const ownHosts = new Set<string>();
  if (opts.eventDomain) {
    const host = opts.eventDomain.toLowerCase();
    ownHosts.add(host);
    ownHosts.add(host.startsWith("www.") ? host.slice(4) : `www.${host}`);
  }
  let mainHost = "";
  try {
    mainHost = new URL(opts.webBaseUrl).host.toLowerCase();
  } catch {
    // geen geldige basis-URL: alleen het eigen domein herkennen
  }

  return html.replace(/href="(https?:\/\/[^"]+)"/gi, (match, raw: string) => {
    let url: URL;
    try {
      url = new URL(raw.replace(/&amp;/g, "&"));
    } catch {
      return match;
    }
    const host = url.host.toLowerCase();
    let path: string;
    if (ownHosts.has(host)) {
      path = url.pathname;
    } else if (mainHost && (host === mainHost || host === `www.${mainHost}` || `www.${host}` === mainHost)) {
      // Hoofddomein: alleen links binnen dit evenement (/<slug>/...), zonder de slug.
      const prefix = `/${opts.eventSlug}`;
      if (url.pathname !== prefix && !url.pathname.startsWith(`${prefix}/`)) return match;
      path = url.pathname.slice(prefix.length) || "/";
    } else {
      return match;
    }
    if (SKIP_PATH.test(path)) return match;
    const target = `${path || "/"}${url.search}${url.hash}`;
    if (!isSafeTrackedPath(target)) return match;
    return `href="${opts.ticketlink}?naar=${encodeURIComponent(target)}"`;
  });
}
