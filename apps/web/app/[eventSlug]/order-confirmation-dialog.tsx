"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { CheckIcon, XIcon } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@lions/ui";
import { useCart } from "./cart-context";

/** Zelfde titel/tekst als voorheen op de losse /bedankt-pagina (bedankt/page.tsx) — die
 * pagina bestaat nog steeds (Mollie's redirectUrl wijst er nog naartoe, en de
 * PENDING-status moet daar blijven pollen), maar stuurt bij een terminale status nu door
 * naar de eventpagina zelf met ?bestelling=<key>, waar deze pop-up 'm toont. */
const STATUS_COPY: Record<string, { title: string; description: string }> = {
  paid: { title: "Bedankt voor jouw bestelling!", description: "Jouw tickets zijn onderweg naar je e-mailadres." },
  paid_no_tickets: {
    title: "Bedankt voor jouw bestelling!",
    description: "Je ontvangt zo een bevestiging per e-mail.",
  },
  failed: { title: "Betaling mislukt", description: "Er ging iets mis met de betaling. Probeer het opnieuw." },
  cancelled: { title: "Betaling geannuleerd", description: "Je hebt de betaling geannuleerd." },
  expired: { title: "Betaling verlopen", description: "De betaaltermijn is verlopen. Probeer het opnieuw." },
  refunded: { title: "Bestelling terugbetaald", description: "Deze bestelling is terugbetaald." },
};

/** Toont de bestelbevestiging (elke uitkomst: betaald, mislukt, geannuleerd, …) als pop-up
 * op de eventpagina zelf, i.p.v. de vroegere losse /bedankt-pagina — zelfde patroon als
 * ContactSuccessDialog/UnsubscribeSuccessDialog. */
export function OrderConfirmationDialog() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { clear, hydrated } = useCart();
  const [open, setOpen] = useState(false);

  const statusKey = searchParams.get("bestelling");
  const copy = statusKey ? STATUS_COPY[statusKey] : undefined;

  useEffect(() => {
    if (copy) setOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusKey]);

  // Winkelwagen leegmaken zodra een bestelbevestiging in beeld komt (elke uitkomst, niet
  // alleen "paid" — ook na een mislukte/geannuleerde betaling hoort de oude inhoud niet
  // te blijven hangen). Wacht op `hydrated`, net als de vroegere ClearCartOnMount
  // (bedankt/clear-cart.tsx): deze pagina en CartProvider mounten tegelijk vanaf Mollie's
  // redirect, dus clear() vóór CartProvider's eigen hydratie-effect zou meteen weer
  // overschreven worden door de net-ingelezen (oude, volle) cart uit localStorage.
  useEffect(() => {
    if (copy && hydrated) clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [copy, hydrated]);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) router.replace(pathname);
  }

  if (!copy) return null;
  const success = statusKey === "paid" || statusKey === "paid_no_tickets";

  // Groot, effen wit venster met donkere tekst op een bijna dichte achtergrond: goed leesbaar op elk
  // thema (ook het donkere oud-en-nieuw-thema met sterren en vuurwerk erachter).
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        overlayClassName="bg-black/80 supports-backdrop-filter:backdrop-blur-sm"
        className="gap-6 bg-white p-8 text-center text-neutral-900 shadow-2xl ring-0 sm:max-w-lg sm:p-10 [&_[data-slot=dialog-close]]:text-neutral-600 [&_[data-slot=dialog-close]]:hover:bg-neutral-100 [&_[data-slot=dialog-close]]:hover:text-neutral-900"
      >
        <div
          className={`mx-auto flex size-20 items-center justify-center rounded-full ${
            success ? "bg-green-600 text-white" : "bg-red-600 text-white"
          }`}
          aria-hidden
        >
          {success ? <CheckIcon className="size-11" strokeWidth={3} /> : <XIcon className="size-11" strokeWidth={3} />}
        </div>
        <DialogHeader className="items-center gap-3">
          <DialogTitle className="text-3xl leading-tight font-bold text-neutral-900 sm:text-4xl">
            {copy.title}
          </DialogTitle>
          <DialogDescription className="text-lg leading-relaxed text-neutral-700 sm:text-xl">
            {copy.description}
          </DialogDescription>
        </DialogHeader>
        <button
          type="button"
          onClick={() => handleOpenChange(false)}
          className="mx-auto rounded-full bg-neutral-900 px-8 py-3 text-lg font-semibold text-white transition hover:bg-neutral-700 focus-visible:ring-4 focus-visible:ring-neutral-400 focus-visible:outline-none"
        >
          {success ? "Verder" : "Sluiten"}
        </button>
      </DialogContent>
    </Dialog>
  );
}
