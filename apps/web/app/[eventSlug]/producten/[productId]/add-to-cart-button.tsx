"use client";

import { useEventHref } from "../../event-path-context";
import Link from "next/link";
import { useState } from "react";
import { Button, buttonVariants } from "@lions/ui";
import { useCart, type CartItem } from "../../cart-context";
import { QuantityInput } from "../../quantity-input";

export function AddToCartButton({
  product,
  available,
  eventSlug,
}: {
  product: Omit<CartItem, "quantity">;
  available: number;
  eventSlug: string;
}) {
  const { addItem } = useCart();
  const href = useEventHref(eventSlug);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);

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
