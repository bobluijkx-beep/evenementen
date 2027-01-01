"use client";

import { useEventHref } from "../event-path-context";
import { Fragment, useState } from "react";
import Link from "next/link";
import { AddressFields, Button, Card, CardContent, Label, buttonVariants } from "@lions/ui";
import { useCart } from "../cart-context";
import { deliveryFeeFor, isPostcodeInDeliveryArea, normalizePostcode } from "@lions/core/utils/address";
import { lookupAddress, startCheckout } from "../actions";
import { ClosedMessage } from "../closed-message";
import { EmailInput, NameInput, PhoneInput } from "../../customer-inputs";
import { formatDutchName } from "@lions/core/utils/customer-format";

export interface CheckoutPowderedSugar {
  perUnits: number;
  priceCents: number;
  /** Winkelwagenregel (product-id of bundle-<id>) → meetellende stuks per 1 besteld. */
  units: Record<string, number>;
}

export interface CheckoutPickupSlots {
  /** "donderdag 31 december" */
  dayLabel: string;
  /** Alleen slots met nog plek. */
  slots: { start: string; label: string; remaining: number }[];
}

const euro = (cents: number) => `€${(cents / 100).toFixed(2).replace(".", ",")}`;

export function CheckoutForm({
  eventId,
  eventSlug,
  error,
  deliveryEnabled = false,
  pickupInfo = "",
  deliveryFeeCents = 0,
  deliveryFreeFromCents = null,
  deliveryPostcodes = "",
  closedMessage = null,
  minOrderCents = null,
  powderedSugar = null,
  pickupSlots = null,
}: {
  eventId: string;
  eventSlug: string;
  error?: string;
  /** Thuisbezorgen staat aan voor dit evenement (admin → Evenementen). */
  deliveryEnabled?: boolean;
  /** Waar en wanneer ophalen (admin → Website), getoond bij de keuze "Afhalen". */
  pickupInfo?: string;
  /** Bezorgkosten per bestelling (0 = gratis). */
  deliveryFeeCents?: number;
  /** Gratis bezorgen vanaf dit bestelbedrag (zonder donaties); null = nooit gratis. */
  deliveryFreeFromCents?: number | null;
  /** Bezorggebied als tekst, bv. "2251-2253, 2235"; leeg = overal. */
  deliveryPostcodes?: string;
  /** Gezet als online bestellen gesloten is: dan kan alleen een losse donatie nog worden afgerekend. */
  closedMessage?: string | null;
  /** Minimaal bestelbedrag (producten, zonder donaties en bezorgkosten); null = geen. */
  minOrderCents?: number | null;
  /** Poedersuiker aanbieden (admin → Instellingen); null = uit. */
  powderedSugar?: CheckoutPowderedSugar | null;
  /** Tijdslots voor afhalen (admin → Tijdslots); null = uit. */
  pickupSlots?: CheckoutPickupSlots | null;
}) {
  const { items, totalCents, tierSummaries } = useCart();
  const href = useEventHref(eventSlug);
  const [method, setMethod] = useState<"pickup" | "delivery">("pickup");
  // Alleen een donatie: niets af te halen of te bezorgen, dus geen keuze en geen adres.
  const donationOnly = items.length > 0 && items.every((item) => item.kind === "DONATION");
  const delivery = deliveryEnabled && !donationOnly && method === "delivery";
  const [postcode, setPostcode] = useState("");
  const outsideArea =
    delivery && !!normalizePostcode(postcode) && !isPostcodeInDeliveryArea(postcode, deliveryPostcodes);
  // Bestelbedrag zonder donaties (de drempel voor gratis bezorgen telt alleen producten).
  const donationCents = items
    .filter((item) => item.kind === "DONATION")
    .reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
  const productsCents = totalCents - donationCents;
  const belowMinimum = !donationOnly && !!minOrderCents && productsCents < minOrderCents;
  const feeSettings = { deliveryFeeCents, deliveryFreeFromCents };
  const feeCents = delivery ? deliveryFeeFor(productsCents, feeSettings) : 0;
  const freeFromApplies = deliveryFeeCents > 0 && deliveryFreeFromCents != null;
  const missingForFree = freeFromApplies ? Math.max(0, deliveryFreeFromCents! - productsCents) : 0;

  // Poedersuiker: "nee" of een aantal zakjes, maximaal 1 per x oliebollen (naar boven afgerond); de server
  // begrenst het bij het bestellen opnieuw.
  const [sugarChoice, setSugarChoice] = useState(0);
  const sugarUnits = powderedSugar
    ? items.reduce((sum, item) => sum + (powderedSugar.units[item.productId] ?? 0) * item.quantity, 0)
    : 0;
  const maxSugarBags = powderedSugar && sugarUnits > 0 ? Math.ceil(sugarUnits / powderedSugar.perUnits) : 0;
  // Minder oliebollen in de winkelwagen dan bij het kiezen: nooit boven het maximum.
  const sugarBags = Math.min(sugarChoice, maxSugarBags);
  const sugarCents = sugarBags * (powderedSugar?.priceCents ?? 0);

  // Afhaaltijdslot: bij afhalen kiest de klant zelf; volle slots komen niet in de lijst.
  // Alleen voor iets om op te halen (producten); tickets en donaties hebben geen afhaaltijd.
  const pickup = !delivery && items.some((item) => item.kind === "MERCHANDISE" || item.kind === "BUNDLE");
  const slotsShown = pickup && !!pickupSlots;
  const [slot, setSlot] = useState("");
  const noSlotsLeft = slotsShown && pickupSlots!.slots.length === 0;
  const slotMissing = slotsShown && !pickupSlots!.slots.some((s) => s.start === slot);

  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12 text-center md:max-w-4xl lg:max-w-6xl">
        <p className="text-sm text-muted-foreground">De winkelwagen is leeg.</p>
        <Link href={href("/producten")} className={buttonVariants({ className: "mt-4" })}>
          Bekijk producten
        </Link>
      </main>
    );
  }

  // Online bestellen gesloten: producten kunnen niet meer (createOrder weigert ze hoe dan ook), een
  // losse donatie wel.
  if (closedMessage && !donationOnly) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12 text-center">
        <p className="rounded-2xl bg-amber-300 px-6 py-5 text-base font-semibold whitespace-pre-line text-neutral-900 sm:text-lg">
          <ClosedMessage text={closedMessage} />
        </p>
        <Link href={href("/winkelwagen")} className={buttonVariants({ variant: "outline", className: "mt-6" })}>
          Terug naar de winkelwagen
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 md:max-w-4xl lg:max-w-6xl">
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-2xl">Afrekenen</h1>

        <form action={startCheckout} className="mt-6 flex flex-col gap-6">
          <input type="hidden" name="eventId" value={eventId} />
          <input type="hidden" name="eventSlug" value={eventSlug} />
          {items.map((item) => (
            <Fragment key={item.productId}>
              <input type="hidden" name={`qty_${item.productId}`} value={item.quantity} />
              {item.kind === "DONATION" && (
                <input type="hidden" name={`amount_${item.productId}`} value={item.priceCents} />
              )}
            </Fragment>
          ))}

          {/* Eerst de keuze afhalen/bezorgen, daarna het overzicht (met eventuele bezorgkosten). */}
          {deliveryEnabled && !donationOnly && (
            <Card>
              <CardContent className="flex flex-col gap-4">
                <h2 className="font-heading text-base font-medium">Afhalen of bezorgen</h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ["pickup", "Afhalen", pickupInfo || "Je haalt de bestelling zelf op."],
                      [
                        "delivery",
                        "Thuisbezorgen",
                        [
                          `We bezorgen de bestelling bij je thuis (${
                            deliveryFeeCents > 0
                              ? `bezorgkosten ${euro(deliveryFeeCents)}${freeFromApplies ? `, gratis vanaf ${euro(deliveryFreeFromCents!)}` : ""}`
                              : "gratis"
                          }).`,
                          freeFromApplies && missingForFree === 0 ? "Jouw bestelling wordt gratis bezorgd!" : "",
                          deliveryPostcodes.trim() ? `Alleen in postcodegebied ${deliveryPostcodes.trim()}.` : "",
                        ]
                          .filter(Boolean)
                          .join("\n"),
                      ],
                    ] as const
                  ).map(([value, label, info]) => (
                    <label
                      key={value}
                      className={`flex cursor-pointer gap-3 rounded-xl border p-3 text-sm transition ${
                        method === value ? "border-primary bg-primary/10" : "border-border"
                      }`}
                    >
                      <input
                        type="radio"
                        name="deliveryMethod"
                        value={value}
                        checked={method === value}
                        onChange={() => setMethod(value)}
                        className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
                      />
                      <span>
                        <span className="block font-medium">{label}</span>
                        <span className="block whitespace-pre-line text-muted-foreground">{info}</span>
                      </span>
                    </label>
                  ))}
                </div>
                {delivery && (
                  <div className="flex flex-col gap-2">
                    <h3 className="text-sm font-medium">Bezorgadres</h3>
                    <AddressFields
                      lookup={lookupAddress}
                      required
                      onPostcodeChange={setPostcode}
                      formatName={formatDutchName}
                    />
                    {outsideArea && (
                      <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                        Op deze postcode bezorgen we helaas niet. Kies voor afhalen.
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {slotsShown && (
            <Card>
              <CardContent className="flex flex-col gap-3">
                <h2 className="font-heading text-base font-medium">Kies een afhaaltijd</h2>
                {noSlotsLeft ? (
                  <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                    Alle afhaaltijden zijn vol.{deliveryEnabled ? " Kies voor thuisbezorgen." : ""} Heb je eerder al een
                    bestelling geplaatst om af te halen? Dan kun je gewoon bestellen: deze komt in hetzelfde tijdslot.
                  </p>
                ) : (
                  <>
                    <p className="text-sm text-muted-foreground">
                      Afhalen op <span className="font-medium text-foreground">{pickupSlots!.dayLabel}</span>. Kies het
                      tijdvak waarin je de bestelling ophaalt. Heb je eerder al besteld? Dan komt deze bestelling
                      automatisch in hetzelfde tijdslot als je eerdere bestelling.
                    </p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {pickupSlots!.slots.map((s) => (
                        <label
                          key={s.start}
                          className={`flex cursor-pointer flex-col items-center rounded-xl border px-2 py-2 text-sm transition ${
                            slot === s.start ? "border-primary bg-primary/10" : "border-border"
                          }`}
                        >
                          <input
                            type="radio"
                            name="pickupSlot"
                            value={s.start}
                            checked={slot === s.start}
                            onChange={() => setSlot(s.start)}
                            required
                            className="sr-only"
                          />
                          <span className="font-medium tabular-nums">{s.label}</span>
                          {s.remaining <= 3 && (
                            <span className="text-xs text-muted-foreground">
                              nog {s.remaining} {s.remaining === 1 ? "plek" : "plekken"}
                            </span>
                          )}
                        </label>
                      ))}
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          )}

          {powderedSugar && maxSugarBags > 0 && (
            <Card>
              <CardContent className="flex flex-col gap-3 text-sm">
                <div>
                  <h2 className="font-heading text-base font-medium">Poedersuiker erbij?</h2>
                  <p className="text-muted-foreground">
                    {powderedSugar.priceCents === 0 ? "Gratis" : `${euro(powderedSugar.priceCents)} per zakje`},
                    maximaal 1 zakje per {powderedSugar.perUnits} oliebollen.
                  </p>
                </div>
                <input type="hidden" name="powderedSugarBags" value={sugarBags} />
                <div className="flex flex-wrap gap-2">
                  {Array.from({ length: maxSugarBags + 1 }, (_, n) => n).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setSugarChoice(n)}
                      aria-pressed={sugarBags === n}
                      className={`min-w-12 rounded-xl border px-3 py-2 font-medium tabular-nums transition ${
                        sugarBags === n ? "border-primary bg-primary/10" : "border-border"
                      }`}
                    >
                      {n === 0 ? "Nee" : `${n} ${n === 1 ? "zakje" : "zakjes"}`}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="flex flex-col gap-2">
              <h2 className="font-heading text-base font-medium">Overzicht</h2>
              {items.map((item) => (
                <div key={item.productId} className="flex items-center justify-between text-sm">
                  {/* Een donatie heeft geen zinvolle "aantal x"-weergave — het is altijd
                      quantity 1 tegen een zelfgekozen bedrag, geen aantal keer eenzelfde
                      vaste prijs. */}
                  <span>{item.kind === "DONATION" ? item.name : `${item.quantity}x ${item.name}`}</span>
                  <span>€{((item.priceCents * item.quantity) / 100).toFixed(2)}</span>
                </div>
              ))}
              {tierSummaries.map((summary) => (
                <div key={summary.name} className="flex items-center justify-between text-sm text-primary">
                  <span>Korting {summary.name}</span>
                  <span>−€{(summary.discountCents / 100).toFixed(2)}</span>
                </div>
              ))}
              {delivery && (
                <div className="flex items-center justify-between text-sm">
                  <span>Bezorgkosten</span>
                  <span>{feeCents > 0 ? `€${(feeCents / 100).toFixed(2)}` : "gratis"}</span>
                </div>
              )}
              {delivery && freeFromApplies && missingForFree > 0 && (
                <p className="text-xs text-muted-foreground">
                  Bestel nog voor {euro(missingForFree)} en we bezorgen gratis.
                </p>
              )}
              {sugarBags > 0 && (
                <div className="flex items-center justify-between text-sm">
                  <span>{sugarBags}x Zakje poedersuiker</span>
                  <span>{sugarCents > 0 ? `€${(sugarCents / 100).toFixed(2)}` : "gratis"}</span>
                </div>
              )}
              {slotsShown && !slotMissing && (
                <div className="flex items-center justify-between text-sm">
                  <span>Afhalen</span>
                  <span>
                    {pickupSlots!.dayLabel}, {pickupSlots!.slots.find((s) => s.start === slot)?.label}
                  </span>
                </div>
              )}
              <div className="mt-2 flex items-center justify-between border-t border-border pt-2 text-sm font-medium">
                <span>Totaal</span>
                <span>€{((totalCents + feeCents + sugarCents) / 100).toFixed(2)}</span>
              </div>
            </CardContent>
          </Card>

          {error === "stock" && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Helaas, er zijn niet meer genoeg artikelen van (één van) de gekozen soorten beschikbaar. Pas jouw
              winkelwagen aan.
            </p>
          )}
          {error === "cancelled" && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Dit evenement is helaas geannuleerd; bestellen is niet meer mogelijk.
            </p>
          )}
          {error === "phone" && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Vul een geldig telefoonnummer in: 10 cijfers die beginnen met 0, bijvoorbeeld 0612345678 (een buitenlands
              nummer met + en de landcode).
            </p>
          )}
          {error === "email" && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Vul een geldig e-mailadres in, bijvoorbeeld naam@voorbeeld.nl.
            </p>
          )}
          {error === "address" && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Vul het volledige bezorgadres in: postcode, huisnummer, straat en plaats.
            </p>
          )}
          {error === "area" && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Op dit adres bezorgen we helaas niet. Kies voor afhalen of een ander adres.
            </p>
          )}
          {error === "closed" && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Online bestellen is gesloten; alleen een donatie kan nog worden afgerekend.
            </p>
          )}
          {(belowMinimum || error === "minimum") && minOrderCents && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Het minimale bestelbedrag is {euro(minOrderCents)} (zonder donatie en bezorgkosten).{" "}
              <Link href={href("/winkelwagen")} className="font-semibold underline">
                Pas jouw winkelwagen aan
              </Link>
              .
            </p>
          )}
          {error === "slot" && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Het gekozen afhaaltijdslot is niet (meer) beschikbaar. Kies een ander tijdslot
              {deliveryEnabled ? " of thuisbezorgen" : ""}.
            </p>
          )}
          {error === "unknown" && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              Er ging iets mis bij het starten van de betaling. Probeer het opnieuw.
            </p>
          )}

          <Card>
            <CardContent className="flex flex-col gap-4">
              <h2 className="font-heading text-base font-medium">Jouw gegevens</h2>
              <div className="flex flex-col gap-2">
                <Label htmlFor="buyerName">Naam</Label>
                <NameInput id="buyerName" name="buyerName" required />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="buyerEmail">E-mailadres</Label>
                <EmailInput id="buyerEmail" name="buyerEmail" required />
              </div>
              <div className="flex flex-col gap-2">
                {/* Bij alleen een donatie is er niets af te halen of te bezorgen: telefoonnummer optioneel. */}
                <Label htmlFor="buyerPhone">Telefoonnummer{donationOnly ? " (optioneel)" : ""}</Label>
                <PhoneInput id="buyerPhone" name="buyerPhone" required={!donationOnly} />
              </div>
              <div className="flex items-start gap-2">
                <input
                  id="marketingOptIn"
                  name="marketingOptIn"
                  type="checkbox"
                  defaultChecked
                  className="mt-1 size-4 shrink-0 rounded border-input"
                />
                <Label htmlFor="marketingOptIn" className="text-sm font-normal text-muted-foreground">
                  Ja, ik wil op de hoogte blijven van nieuws, acties en evenementen van Lionsclub Voorschoten via
                  e-mail. Je kunt je op elk moment weer afmelden.
                </Label>
              </div>
            </CardContent>
          </Card>

          {/* bg-primary/text-primary-foreground i.p.v. de eerdere accent-kleuren: --accent
              wordt per event overschreven (bv. dit event zet 'm op een licht zilver) maar
              --accent-foreground niet mee, wat hier op donkere thema's een nauwelijks
              leesbare lichte-op-lichte combinatie opleverde. primary/primary-foreground is
              wél altijd als bij elkaar passend paar ontworpen (zie de toelichting in
              layout.tsx over donkere thema's). */}
          {slotsShown && slotMissing && !noSlotsLeft && (
            <p className="text-center text-sm text-muted-foreground">Kies eerst een afhaaltijd.</p>
          )}
          <Button
            type="submit"
            size="lg"
            disabled={outsideArea || belowMinimum || (slotsShown && slotMissing && !noSlotsLeft)}
          >
            {donationOnly ? "Doneren met iDeal" : "Afrekenen met iDeal"}
          </Button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/payment-badges/ideal-wero.jpg"
            alt="Betalen kan via iDEAL of Wero"
            className="mx-auto h-9 w-auto rounded-md"
          />
        </form>
      </div>
    </main>
  );
}
