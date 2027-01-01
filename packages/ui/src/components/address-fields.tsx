"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "./input";
import { Label } from "./label";

export type AddressLookupResponse =
  { status: "found"; street: string; city: string; additions: string[] } | { status: "notfound" } | { status: "error" };

export interface AddressFieldValues {
  postcode?: string | null;
  houseNumber?: string | null;
  houseNumberAddition?: string | null;
  street?: string | null;
  city?: string | null;
}

const PC_RE = /^[1-9][0-9]{3}\s?[A-Za-z]{2}$/;

/** Tijdens het typen: "2251ab" → "2251 AB" (vier cijfers, spatie, twee hoofdletters). */
function formatPostcodeInput(value: string): string {
  const c = value.replace(/\s/g, "").toUpperCase().slice(0, 6);
  return /^[0-9]{4}[A-Z]/.test(c) ? `${c.slice(0, 4)} ${c.slice(4)}` : c;
}

/** Toevoeging: een of twee letters als hoofdletter ("a" → "A"); "bis" en "2-hoog" blijven staan. */
function formatAddition(value: string): string {
  const v = value.trim();
  return /^[a-z]{1,2}$/i.test(v) ? v.toUpperCase() : v;
}
const NR_RE = /^[1-9][0-9]{0,4}$/;

/** Adresvelden (postcode, huisnummer, toevoeging, straat, plaats). Zodra postcode en huisnummer
 * geldig zijn, worden straat en plaats opgezocht en ingevuld; die blijven daarna aanpasbaar (bv.
 * voor een nieuwbouwadres dat nog niet bekend is). De velden heten postcode, houseNumber,
 * houseNumberAddition, street en city (met `namePrefix` ervoor indien opgegeven). */
export function AddressFields({
  lookup,
  defaults,
  required = false,
  namePrefix = "",
  onPostcodeChange,
  formatName,
}: {
  lookup: (postcode: string, houseNumber: string) => Promise<AddressLookupResponse>;
  defaults?: AddressFieldValues;
  required?: boolean;
  namePrefix?: string;
  /** Krijgt elke wijziging van het postcodeveld (bv. om het bezorggebied te controleren). */
  onPostcodeChange?: (postcode: string) => void;
  /** Maakt straat en plaats netjes op bij het verlaten van het veld (bv. formatDutchName uit @lions/core). */
  formatName?: (value: string) => string;
}) {
  const [postcode, setPostcode] = useState(formatPostcodeInput(defaults?.postcode ?? ""));
  const [houseNumber, setHouseNumber] = useState(defaults?.houseNumber ?? "");
  const [addition, setAddition] = useState(defaults?.houseNumberAddition ?? "");
  const [street, setStreet] = useState(defaults?.street ?? "");
  const [city, setCity] = useState(defaults?.city ?? "");
  const [status, setStatus] = useState<"idle" | "busy" | AddressLookupResponse["status"]>("idle");
  const [additions, setAdditions] = useState<string[]>([]);
  const lastKey = useRef(
    `${(defaults?.postcode ?? "").replace(/\s/g, "").toUpperCase()}|${defaults?.houseNumber ?? ""}`,
  );

  useEffect(() => {
    const pc = postcode.replace(/\s/g, "").toUpperCase();
    const nr = houseNumber.trim();
    if (!PC_RE.test(pc) || !NR_RE.test(nr)) return;
    const key = `${pc}|${nr}`;
    if (key === lastKey.current) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      lastKey.current = key;
      setStatus("busy");
      try {
        const result = await lookup(pc, nr);
        if (cancelled) return;
        setStatus(result.status);
        if (result.status === "found") {
          setStreet(result.street);
          setCity(result.city);
          setAdditions(result.additions);
        } else {
          setAdditions([]);
        }
      } catch {
        if (!cancelled) setStatus("error");
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [postcode, houseNumber, lookup]);

  const n = (field: string) => `${namePrefix}${field}`;
  const id = (field: string) => `${namePrefix || "addr-"}${field}`;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor={id("postcode")}>Postcode</Label>
          <Input
            id={id("postcode")}
            name={n("postcode")}
            value={postcode}
            onChange={(e) => {
              const v = formatPostcodeInput(e.target.value);
              setPostcode(v);
              onPostcodeChange?.(v);
            }}
            placeholder="1234 AB"
            autoComplete="postal-code"
            required={required}
            maxLength={7}
            className="w-32 uppercase"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={id("houseNumber")}>Huisnummer</Label>
          <Input
            id={id("houseNumber")}
            name={n("houseNumber")}
            value={houseNumber}
            onChange={(e) => setHouseNumber(e.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            required={required}
            maxLength={5}
            className="w-28"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={id("houseNumberAddition")}>Toevoeging</Label>
          <Input
            id={id("houseNumberAddition")}
            name={n("houseNumberAddition")}
            value={addition}
            onChange={(e) => setAddition(e.target.value)}
            onBlur={() => setAddition(formatAddition(addition))}
            list={additions.length > 0 ? id("additions") : undefined}
            placeholder={additions.length > 0 ? additions.slice(0, 3).join(", ") : "bv. A"}
            maxLength={10}
            className="w-28"
          />
          {additions.length > 0 && (
            <datalist id={id("additions")}>
              {additions.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          )}
        </div>
      </div>

      {status === "busy" && <p className="text-xs text-muted-foreground">Adres opzoeken…</p>}
      {status === "notfound" && (
        <p className="text-xs text-destructive">
          Dit adres is niet gevonden. Controleer postcode en huisnummer, of vul straat en plaats zelf in.
        </p>
      )}
      {status === "error" && (
        <p className="text-xs text-muted-foreground">Het adres opzoeken lukt nu niet; vul straat en plaats zelf in.</p>
      )}

      <div className="flex flex-wrap gap-3">
        <div className="flex min-w-48 flex-1 flex-col gap-2">
          <Label htmlFor={id("street")}>Straat</Label>
          <Input
            id={id("street")}
            name={n("street")}
            value={street}
            onChange={(e) => setStreet(e.target.value)}
            onBlur={() => formatName && setStreet(formatName(street))}
            autoComplete="address-line1"
            required={required}
            maxLength={100}
          />
        </div>
        <div className="flex min-w-40 flex-1 flex-col gap-2">
          <Label htmlFor={id("city")}>Plaats</Label>
          <Input
            id={id("city")}
            name={n("city")}
            value={city}
            onChange={(e) => setCity(e.target.value)}
            onBlur={() => formatName && setCity(formatName(city))}
            autoComplete="address-level2"
            required={required}
            maxLength={80}
          />
        </div>
      </div>
    </div>
  );
}
