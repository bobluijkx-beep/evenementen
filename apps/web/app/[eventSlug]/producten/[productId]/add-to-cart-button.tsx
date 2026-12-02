"use client";

import { useEventHref } from "../../event-path-context";
import Link from "next/link";
import { useState } from "react";
import { priceTierGroup, type TierGroupConfig } from "@lions/core/pricing/tiers";
import { Button, buttonVariants } from "@lions/ui";
import { useCart, type CartItem } from "../../cart-context";
import { QuantityInput } from "../../quantity-input";

export function AddToCartButton({
  product,
  available,
  eventSlug,
  tierGroup,
  groupProductNames = [],
}: {
  product: Omit<CartItem, "quantity">;
  available: number;
  eventSlug: string;
  tierGroup?: TierGroupConfig | null;
  groupProductNames?: string[];
}) {
  const { addItem } = useCart();
  const href = useEventHref(eventSlug);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

  // Korting bij het gekozen aantal (alleen dit product; met andere producten uit dezelfde groep erbij
  // wordt het in de winkelwagen nog voordeliger).
  const euro = (c: number) => `€${(c / 100).toFixed(2).replace(".", ",")}`;
  const priced = tierGroup
    ? priceTierGroup(tierGroup, [{ key: "p", quantity, unitPriceCents: product.priceCents }])
    : null;
  const saving = priced ? priced.undiscountedCents - priced.totalCents : 0;
  const every = tierGroup && tierGroup.mode !== "TIER_TABLE" ? (tierGroup.freeEvery ?? 0) : 0;
  const nextTier =
    tierGroup?.mode === "TIER_TABLE"
      ? tierGroup.tiers
          .map((t) => t.quantity)
          .sort((a, b) => a - b)
          .find((q) => q > quantity)
      : undefined;
  const moreForDiscount = every >= 2 ? every - (quantity % every) : nextTier ? nextTier - quantity : 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <QuantityInput value={quantity} onChange={setQuantity} min={1} max={available} />
        <Button
          size="lg"
          className="h-12 flex-1 rounded-xl text-base font-semibold"
          onClick={() => {
            addItem(product, quantity);
            setAdded(true);
          }}
        >
          In winkelwagen
        </Button>
      </div>
      {tierGroup && (
        <div className="rounded-xl bg-primary/10 px-4 py-3 text-sm">
          <p>
            {quantity} stuks: <span className="font-semibold">{euro(priced!.totalCents)}</span>
            {saving > 0 && <span className="ml-2 font-semibold text-primary">(korting {euro(saving)})</span>}
          </p>
          {moreForDiscount > 0 && moreForDiscount <= 20 && (
            <p className="mt-1 text-muted-foreground">
              Nog {moreForDiscount} stuk{moreForDiscount === 1 ? "" : "s"} erbij voor {saving > 0 ? "extra " : ""}
              korting.
            </p>
          )}
          {groupProductNames.length > 0 && (
            <p className="mt-1 text-muted-foreground">Telt samen met: {groupProductNames.join(", ")}.</p>
          )}
        </div>
      )}
      {added && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-primary">Toegevoegd!</span>
          <Link href={href("/winkelwagen")} className={buttonVariants({ variant: "outline" })}>
            Naar de winkelwagen
          </Link>
        </div>
      )}
    </div>
  );
}
