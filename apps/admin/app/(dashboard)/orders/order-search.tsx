"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Input } from "@lions/ui";

/** Zoekveld boven de bestellingen: zoekt (na een korte pauze in het typen) op naam, e-mail, telefoon, adres,
 * postcode of bestelnummer. Het zoekwoord staat in de url (?zoek=…), zodat filters en terugknop blijven werken. */
export function OrderSearch({ initial }: { initial: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(initial);
  const ref = useRef<HTMLInputElement>(null);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      const q = new URLSearchParams(params.toString());
      const v = value.trim();
      if (v) q.set("zoek", v);
      else q.delete("zoek");
      const qs = q.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- alleen reageren op het zoekwoord zelf
  }, [value]);

  // "/" springt naar het zoekveld (zoals op veel sites), tenzij je al in een veld typt.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.key !== "/" || el.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      ref.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="relative w-full max-w-md">
      <Input
        ref={ref}
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setValue("")}
        placeholder="Zoek op naam, e-mail, telefoon, adres of bestelnummer…"
        aria-label="Zoek een koper"
        autoFocus={!!initial}
        className="h-9"
      />
    </div>
  );
}
