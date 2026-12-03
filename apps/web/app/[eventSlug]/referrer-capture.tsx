"use client";

import { useEffect } from "react";
import { ATTRIBUTION_COOKIE_MAX_AGE_SECONDS, REFERRER_COOKIE, usableReferrerHost } from "@lions/core/utils/campaign";

/** Onthoudt bij het eerste bezoek van welke website iemand kwam (bv. google.com of facebook.com), voor
 * het overzicht in admin → Campagnelinks bij bestellingen zonder campagnelink. Alleen de hostnaam, geen
 * persoonsgegevens; het eerste herkenbare bezoek telt (terugkomst van de betaalpagina telt niet). */
export function ReferrerCapture() {
  useEffect(() => {
    try {
      if (document.cookie.split("; ").some((c) => c.startsWith(`${REFERRER_COOKIE}=`))) return;
      const host = usableReferrerHost(document.referrer, window.location.hostname);
      if (!host) return;
      document.cookie = `${REFERRER_COOKIE}=${host}; max-age=${ATTRIBUTION_COOKIE_MAX_AGE_SECONDS}; path=/; samesite=lax`;
    } catch {
      // Cookies geblokkeerd: dan telt het als "rechtstreeks".
    }
  }, []);
  return null;
}
