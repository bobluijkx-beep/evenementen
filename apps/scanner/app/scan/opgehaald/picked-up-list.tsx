"use client";

import { useMemo, useState } from "react";

export interface PickedUpRow {
  id: string;
  orderNumber: string;
  buyerName: string;
  pickedUpAt: string;
  pickedUpBy: string | null;
  isDelivery: boolean;
  items: string;
}

const day = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("nl-NL", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Amsterdam",
  });
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });

/** Lijst opgehaalde bestellingen, per dag, met zoeken op naam of bestelnummer. */
export function PickedUpList({ rows, truncated }: { rows: PickedUpRow[]; truncated: boolean }) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => r.buyerName.toLowerCase().includes(q) || r.orderNumber.toLowerCase().includes(q));
  }, [rows, query]);

  return (
    <>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Zoek op naam of bestelnummer"
        aria-label="Zoek"
        className="w-full shrink-0 rounded-xl border border-border bg-background px-3 py-2.5 text-base outline-none focus:border-primary"
      />
      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        {shown.map((r, i) => (
          <li key={r.id} className="flex flex-col gap-2">
            {(i === 0 || day(shown[i - 1].pickedUpAt) !== day(r.pickedUpAt)) && (
              <p className="pt-1 text-sm font-semibold text-muted-foreground capitalize">{dayLabel(r.pickedUpAt)}</p>
            )}
            <div className="rounded-xl border border-border bg-card px-3 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-semibold">{r.buyerName}</span>
                <span className="shrink-0 text-lg font-bold tabular-nums">{time(r.pickedUpAt)}</span>
              </div>
              <p className="text-sm">{r.items}</p>
              <p className="text-xs text-muted-foreground">
                {r.orderNumber}
                {r.isDelivery ? " · bezorgd" : ""}
                {r.pickedUpBy ? ` · ${r.pickedUpBy}` : ""}
              </p>
            </div>
          </li>
        ))}
        {shown.length === 0 && (
          <li className="text-center text-sm text-muted-foreground">
            {rows.length === 0 ? "Nog niets opgehaald." : "Niets gevonden."}
          </li>
        )}
        {truncated && !query && (
          <li className="text-center text-xs text-muted-foreground">Alleen de laatste 1000 staan in de lijst.</li>
        )}
      </ul>
    </>
  );
}
