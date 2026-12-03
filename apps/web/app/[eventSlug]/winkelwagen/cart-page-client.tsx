"use client";

import { useEventHref } from "../event-path-context";
import Link from "next/link";
import { Button, Card, CardContent, DonationIcon, buttonVariants } from "@lions/ui";
import { useCart } from "../cart-context";
import { QuantityInput } from "../quantity-input";
import { DonationModule } from "../producten/donation-module";
import { ClosedMessage } from "../closed-message";

export interface CartDonationProduct {
  id: string;
  name: string;
  imageUrl: string | null;
  donationPresetsCents: number[];
}

const euro = (cents: number) => `€${(cents / 100).toFixed(2).replace(".", ",")}`;

/** Standaardbedragen als er bij het donatieproduct (admin → Producten) geen zijn ingevuld. */
const DEFAULT_PRESETS_CENTS = [500, 1000, 2500];

export function CartPageClient({
  eventSlug,
  hasMerchandise,
  reminderText,
  closedMessage = null,
  donation = null,
  minOrderCents = null,
}: {
  eventSlug: string;
  hasMerchandise: boolean;
  reminderText: string;
  /** Gezet als online bestellen gesloten is: dan geen knop naar afrekenen maar dit bericht. */
  closedMessage?: string | null;
  /** Donatieproduct van het evenement: dan het blok "Wil je het goede doel extra steunen?". */
  donation?: CartDonationProduct | null;
  /** Minimaal bestelbedrag (producten, zonder donaties); null = geen. */
  minOrderCents?: number | null;
}) {
  const { items, updateQuantity, removeItem, totalCents, tierSummaries } = useCart();
  const href = useEventHref(eventSlug);

  const donationBlock = donation ? (
    <section className="mt-8 text-left">
      <h2 className="mb-1 flex items-center gap-3 font-display text-xl">
        <DonationIcon className="size-10 shrink-0 text-[var(--donation-primary,var(--primary))]" />
        Wil je het goede doel extra steunen?
      </h2>
      <p className="mb-3 text-sm text-muted-foreground">
        Kies een bedrag of vul zelf een bedrag in. De hele opbrengst gaat naar de goede doelen van de Lionsclub.
      </p>
      <DonationModule
        productId={donation.id}
        name={donation.name}
        imageUrl={donation.imageUrl}
        descriptionHtml={null}
        presetsCents={donation.donationPresetsCents.length > 0 ? donation.donationPresetsCents : DEFAULT_PRESETS_CENTS}
        eventSlug={eventSlug}
        showCartLink={false}
      />
    </section>
  ) : null;

  if (items.length === 0) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12 text-center md:max-w-4xl lg:max-w-6xl">
        <p className="text-sm text-muted-foreground">De winkelwagen is leeg.</p>
        <Link href={href("/producten")} className={buttonVariants({ className: "mt-4" })}>
          Bekijk producten
        </Link>
        {donationBlock && <div className="mx-auto max-w-2xl">{donationBlock}</div>}
      </main>
    );
  }

  // Na sluiting van online bestellen kan een losse donatie nog wel worden afgerekend.
  const donationOnly = items.every((item) => item.kind === "DONATION");
  // Minimaal bestelbedrag: telt de producten (na staffelkorting), niet de donatie; een losse donatie mag altijd.
  const productsCents =
    totalCents -
    items.filter((item) => item.kind === "DONATION").reduce((sum, item) => sum + item.priceCents * item.quantity, 0);
  const belowMinimum = !donationOnly && !!minOrderCents && productsCents < minOrderCents;

  // Alleen relevant zolang de koper uitsluitend tickets heeft — zodra er al een
  // feestartikel in de winkelwagen ligt (of het event er geen heeft) is de melding
  // overbodig en verdwijnt hij vanzelf.
  const onlyTickets = hasMerchandise && items.every((item) => item.kind === "TICKET");

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 md:max-w-4xl lg:max-w-6xl">
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-2xl">Winkelwagen</h1>

        {onlyTickets && (
          // donation-card-light (globals.css): zelfde geforceerde zwart-op-wit + rand/gloed
          // als het donatieblok (producten/donation-module.tsx), zodat deze melding er
          // net zo duidelijk uitspringt tegen het (vaak donkere) thema van het event.
          <Card className="donation-card-light mt-4 border-2 border-[var(--donation-primary,var(--primary))] shadow-[0_0_32px_-8px_var(--donation-primary,var(--primary))]">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span>{reminderText}</span>
              <Link
                href={href("/producten#feestartikelen")}
                className={buttonVariants({ size: "sm", variant: "outline" })}
              >
                Bekijk feestartikelen
              </Link>
            </CardContent>
          </Card>
        )}

        <div className="mt-6 flex flex-col gap-3">
          {items.map((item) => (
            <Card key={item.productId}>
              <CardContent className="flex items-center gap-3">
                <div className="size-14 shrink-0 overflow-hidden rounded-md bg-muted">
                  {item.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.imageUrl} alt="" className="size-full object-cover" />
                  )}
                </div>
                <div className="flex-1">
                  <p className="text-sm font-medium">{item.name}</p>
                  <p className="text-sm text-muted-foreground">€{(item.priceCents / 100).toFixed(2)}</p>
                </div>
                {/* Een donatie heeft altijd quantity 1 tegen een zelfgekozen bedrag — een
                    stapper zou dat bedrag alleen maar vermenigvuldigen, verwarrender dan
                    nuttig. Bedrag wijzigen kan via de donatiemodule op /producten. */}
                {item.kind !== "DONATION" && (
                  <QuantityInput value={item.quantity} onChange={(q) => updateQuantity(item.productId, q)} min={0} />
                )}
                <Button variant="ghost" size="sm" onClick={() => removeItem(item.productId)}>
                  Verwijderen
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>

        {tierSummaries.map((summary) => (
          <div key={summary.name} className="mt-4 flex items-center justify-between text-sm text-primary">
            <span>Korting {summary.name}</span>
            <span>−€{(summary.discountCents / 100).toFixed(2)}</span>
          </div>
        ))}

        <div className="mt-4 flex items-center justify-between text-sm font-medium">
          <span>Subtotaal</span>
          <span>€{(totalCents / 100).toFixed(2)}</span>
        </div>

        {donationBlock}

        <Link
          href={href("/producten")}
          className={buttonVariants({ variant: "outline", size: "lg", className: "mt-6 w-full" })}
        >
          Verder winkelen
        </Link>
        {closedMessage && !donationOnly ? (
          <p className="mt-3 rounded-xl bg-amber-300 px-4 py-3 text-sm font-semibold whitespace-pre-line text-neutral-900">
            <ClosedMessage text={closedMessage} />
            {donation && (
              <span className="mt-2 block font-normal">
                Een donatie kan nog wel: verwijder de producten uit de winkelwagen en reken alleen de donatie af.
              </span>
            )}
          </p>
        ) : belowMinimum ? (
          <p className="mt-3 rounded-xl bg-amber-300 px-4 py-3 text-sm font-semibold text-neutral-900">
            Het minimale bestelbedrag is {euro(minOrderCents!)}. Voeg nog voor {euro(minOrderCents! - productsCents)}{" "}
            aan producten toe om af te rekenen.
          </p>
        ) : (
          <Link href={href("/afrekenen")} className={buttonVariants({ size: "lg", className: "mt-3 w-full" })}>
            Verder naar afrekenen
          </Link>
        )}
      </div>
    </main>
  );
}
