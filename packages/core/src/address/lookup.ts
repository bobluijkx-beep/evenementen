import "server-only";
import { normalizeHouseNumber, normalizePostcode } from "../utils/address";

/* Straat en plaats opzoeken bij postcode + huisnummer via de PDOK Locatieserver (de gratis, open
 * adressendienst van de overheid op basis van de BAG; geen sleutel nodig). */

const PDOK_URL = "https://api.pdok.nl/bzk/locatieserver/search/v3_1/free";

export interface AddressLookupResult {
  street: string;
  city: string;
  postcode: string;
  houseNumber: string;
  /** Bekende toevoegingen op dit nummer (bv. ["A", "B"] of ["1", "2"]); leeg = geen. */
  additions: string[];
}

interface PdokDoc {
  straatnaam?: string;
  woonplaatsnaam?: string;
  huisletter?: string;
  huisnummertoevoeging?: string;
}

/** null = adres niet gevonden (of ongeldige invoer); gooit bij een storing van PDOK zelf, zodat de
 * aanroeper het verschil kan tonen ("niet gevonden" tegenover "vul zelf in"). */
export async function lookupDutchAddress(
  postcodeInput: string,
  houseNumberInput: string,
): Promise<AddressLookupResult | null> {
  const postcode = normalizePostcode(postcodeInput);
  const houseNumber = normalizeHouseNumber(houseNumberInput);
  if (!postcode || !houseNumber) return null;

  const params = new URLSearchParams({
    q: "*",
    fl: "straatnaam,woonplaatsnaam,huisletter,huisnummertoevoeging",
    rows: "50",
  });
  params.append("fq", `postcode:${postcode}`);
  params.append("fq", `huisnummer:${houseNumber}`);
  params.append("fq", "type:adres");

  const res = await fetch(`${PDOK_URL}?${params}`, {
    signal: AbortSignal.timeout(5000),
    next: { revalidate: 86400 },
  } as RequestInit);
  if (!res.ok) throw new Error(`PDOK gaf ${res.status}`);
  const json = (await res.json()) as { response?: { docs?: PdokDoc[] } };
  const docs = json.response?.docs ?? [];
  const first = docs.find((d) => d.straatnaam && d.woonplaatsnaam);
  if (!first) return null;

  const additions = [
    ...new Set(
      docs
        .map((d) =>
          [d.huisletter, d.huisnummertoevoeging]
            .filter(Boolean)
            .join(d.huisletter && d.huisnummertoevoeging ? "-" : ""),
        )
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b, "nl", { numeric: true }));

  return { street: first.straatnaam!, city: first.woonplaatsnaam!, postcode, houseNumber, additions };
}
