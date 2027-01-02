"use client";

import { useMemo, useState } from "react";

export type OrderListFilter = "open" | "opgehaald" | "alle";

export interface OrderRow {
  id: string;
  orderNumber: string;
  buyerName: string;
  orderedAt: string;
  pickedUpAt: string | null;
  pickedUpBy: string | null;
  isDelivery: boolean;
  slotStart: string | null;
  slotText: string | null;
  items: string;
  /** E-mail, telefoon (alleen cijfers) en bezorgadres, in kleine letters: alleen om op te zoeken. */
  searchText: string;
}

const TZ = "Europe/Amsterdam";
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: TZ });
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
const shortDate = (iso: string) =>
  new Date(iso).toLocaleString("nl-NL", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  });

/** Wanneer hoort deze bestelling in de lijst: opgehaald = tijdstip van scannen, nog ophalen = het tijdslot
 * (zonder tijdslot: besteldatum). */
const sortTime = (r: OrderRow) => r.pickedUpAt ?? r.slotStart ?? r.orderedAt;

function matches(r: OrderRow, terms: string[]): boolean {
  const hay = `${r.buyerName} ${r.orderNumber} ${r.items} ${r.searchText}`.toLowerCase();
  return terms.every((t) => hay.includes(t));
}

/** Zoekbare lijst webshopbestellingen met filter Nog ophalen / Opgehaald / Alle. */
export function OrderList({
  rows,
  initialFilter,
  truncated,
}: {
  rows: OrderRow[];
  initialFilter: OrderListFilter;
  truncated: boolean;
}) {
  const [filter, setFilter] = useState<OrderListFilter>(initialFilter);
  const [query, setQuery] = useState("");

  const counts = useMemo(
    () => ({
      open: rows.filter((r) => !r.pickedUpAt).length,
      opgehaald: rows.filter((r) => r.pickedUpAt).length,
      alle: rows.length,
    }),
    [rows],
  );

  const shown = useMemo(() => {
    // Cijfergroepen samenvoegen (06 12 34 56 78 → 0612345678), +31 → 0.
    const q = query
      .trim()
      .toLowerCase()
      .replace(/\+31\s*/g, "0")
      .replace(/(?<=\d)[\s\-().]+(?=\d)/g, "");
    const terms = q.split(/\s+/).filter(Boolean);
    const list = rows.filter(
      (r) =>
        (filter === "alle" || (filter === "open" ? !r.pickedUpAt : !!r.pickedUpAt)) &&
        (terms.length === 0 || matches(r, terms)),
    );
    // Opgehaald: laatst gescand bovenaan. Nog ophalen: eerstvolgend tijdslot bovenaan. Alle: nieuwste eerst.
    return list.sort((a, b) => {
      if (filter === "open") return sortTime(a).localeCompare(sortTime(b)) || a.buyerName.localeCompare(b.buyerName);
      return sortTime(b).localeCompare(sortTime(a));
    });
  }, [rows, filter, query]);

  const tabs: { key: OrderListFilter; label: string }[] = [
    { key: "open", label: "Nog ophalen" },
    { key: "opgehaald", label: "Opgehaald" },
    { key: "alle", label: "Alle" },
  ];

  return (
    <>
      <div className="grid shrink-0 grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={filter === t.key}
            onClick={() => setFilter(t.key)}
            className={`flex min-h-11 flex-col items-center justify-center rounded-lg px-1 text-sm leading-tight font-semibold ${
              filter === t.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
            }`}
          >
            {t.label}
            <span className="text-base tabular-nums">{counts[t.key]}</span>
          </button>
        ))}
      </div>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Naam, bestelnummer, e-mail of telefoon"
        aria-label="Zoek"
        className="w-full shrink-0 rounded-xl border border-border bg-background px-3 py-2.5 text-base outline-none focus:border-primary"
      />
      <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pb-2">
        {shown.map((r, i) => {
          const key = dayKey(sortTime(r));
          const newDay = i === 0 || dayKey(sortTime(shown[i - 1])) !== key;
          return (
            <li key={r.id} className="flex flex-col gap-2">
              {newDay && (
                <p className="pt-1 text-sm font-semibold text-muted-foreground capitalize">{dayLabel(sortTime(r))}</p>
              )}
              <div
                className={`rounded-xl border-l-4 border-y border-r border-border bg-card px-3 py-2 ${
                  r.pickedUpAt ? "border-l-green-600" : r.isDelivery ? "border-l-sky-600" : "border-l-amber-500"
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{r.buyerName}</span>
                  {r.pickedUpAt ? (
                    <span className="shrink-0 rounded-md bg-green-100 px-2 py-0.5 text-sm font-bold text-green-900">
                      {r.isDelivery ? "Bezorgd" : "Opgehaald"} {time(r.pickedUpAt)}
                    </span>
                  ) : r.isDelivery ? (
                    <span className="shrink-0 rounded-md bg-sky-100 px-2 py-0.5 text-sm font-bold text-sky-900">
                      Bezorgen
                    </span>
                  ) : (
                    <span className="shrink-0 rounded-md bg-amber-100 px-2 py-0.5 text-sm font-bold text-amber-900">
                      Nog ophalen
                    </span>
                  )}
                </div>
                <p className="text-sm">{r.items}</p>
                <p className="text-xs text-muted-foreground">
                  {r.orderNumber}
                  {r.slotText && !r.pickedUpAt ? ` · tijdslot ${r.slotText}` : ""}
                  {` · besteld ${shortDate(r.orderedAt)}`}
                  {r.pickedUpAt && r.pickedUpBy ? ` · ${r.pickedUpBy}` : ""}
                </p>
              </div>
            </li>
          );
        })}
        {shown.length === 0 && (
          <li className="pt-4 text-center text-sm text-muted-foreground">
            {query
              ? "Niets gevonden."
              : filter === "open"
                ? "Alles is opgehaald."
                : filter === "opgehaald"
                  ? "Nog niets opgehaald."
                  : "Nog geen bestellingen."}
          </li>
        )}
        {truncated && (
          <li className="text-center text-xs text-muted-foreground">Alleen de laatste 3000 bestellingen staan erin.</li>
        )}
      </ul>
    </>
  );
}
