"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "@lions/ui";
import type { ForecastActionState } from "./actions";

const TZ = "Europe/Amsterdam";

/** Ververst de pagina elke minuut (en bij terugkeren naar het tabblad) en toont het tijdstip. */
export function AutoRefresh({ renderedAt }: { renderedAt: string }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), 60_000);
    const onVisible = () => document.visibilityState === "visible" && router.refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router]);
  const time = new Date(renderedAt).toLocaleTimeString("nl-NL", { timeZone: TZ });
  return (
    <p className="text-xs text-muted-foreground">
      Laatst bijgewerkt om <span className="font-medium tabular-nums text-foreground">{time}</span> · ververst
      automatisch elke minuut
    </p>
  );
}

/** Aftelklok tot een tijdstip. */
export function Countdown({ at }: { at: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (now === null) return <span className="tabular-nums">…</span>;
  const diff = new Date(at).getTime() - now;
  if (diff <= 0) return <span className="font-medium">tijdstip verstreken</span>;
  const s = Math.floor(diff / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    <span className="font-semibold tabular-nums">
      nog {d > 0 ? `${d} d ` : ""}
      {pad(h)}:{pad(m)}:{pad(sec)}
    </span>
  );
}

/** Formulier met een server action die { error | ok } teruggeeft. */
export function StatefulForm({
  action,
  children,
  submitLabel,
  className,
  submitClassName,
}: {
  action: (prev: ForecastActionState, formData: FormData) => Promise<ForecastActionState>;
  children: ReactNode;
  submitLabel: string;
  className?: string;
  submitClassName?: string;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className={className ?? "flex flex-col gap-3"}>
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} className={submitClassName ?? "h-10 px-4"}>
          {pending ? "Bezig…" : submitLabel}
        </Button>
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.ok && <p className="text-sm text-primary">{state.ok}</p>}
      </div>
    </form>
  );
}

/** Knop die eerst om bevestiging vraagt. */
export function ConfirmSubmit({
  message,
  children,
  className,
}: {
  message: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Button
      type="submit"
      variant="outline"
      className={className ?? "h-9"}
      onClick={(e) => {
        if (!confirm(message)) e.preventDefault();
      }}
    >
      {children}
    </Button>
  );
}

export interface OrderListRowView {
  productId: string;
  label: string;
  web: number | null;
  stall: number;
  total: number;
  placed: number;
  toOrder: number;
  over: number;
  packSize: number;
}

function printElement(el: HTMLElement) {
  el.setAttribute("data-print-active", "");
  document.body.classList.add("print-one");
  const done = () => {
    el.removeAttribute("data-print-active");
    document.body.classList.remove("print-one");
    window.removeEventListener("afterprint", done);
  };
  window.addEventListener("afterprint", done);
  window.print();
}

/** Bestellijst bakker voor één levering: web, kraam, totaal, al besteld, nu te bestellen. Met `orderAction`
 * zijn de aantallen aan te passen en kan op "Besteld" geklikt worden. */
export function OrderList({
  title,
  heading,
  rows,
  isExtra,
  note,
  orderAction,
  hidden,
  fixedQuantities,
}: {
  title: string;
  heading: string;
  rows: OrderListRowView[];
  isExtra: boolean;
  note?: string;
  orderAction?: (prev: ForecastActionState, formData: FormData) => Promise<ForecastActionState>;
  hidden?: Record<string, string>;
  /** Al besteld: vaste aantallen in plaats van invoervelden. */
  fixedQuantities?: Record<string, number>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [quantities, setQuantities] = useState<Record<string, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.productId, String(fixedQuantities?.[r.productId] ?? r.toOrder)])),
  );
  // Na het automatisch verversen de nieuwe adviezen overnemen, zolang niemand de aantallen heeft aangepast.
  const [dirty, setDirty] = useState(false);
  const rowsKey = rows.map((r) => `${r.productId}:${r.toOrder}`).join("|");
  useEffect(() => {
    if (dirty || fixedQuantities) return;
    setQuantities(Object.fromEntries(rows.map((r) => [r.productId, String(r.toOrder)])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rowsKey]);
  const [copied, setCopied] = useState(false);
  const [state, formAction, pending] = useActionState(orderAction ?? (async () => ({}) as ForecastActionState), {});
  const showWeb = rows.some((r) => r.web !== null);
  const fmt = (n: number) => Math.round(n).toLocaleString("nl-NL");

  const text = () => {
    const lines = [
      `${title} — ${heading}`,
      isExtra ? "Extra bovenop de eerdere bestelling:" : "Bestelling:",
      ...rows.map((r) => `- ${r.label}: ${quantities[r.productId] || "0"}`),
    ];
    if (note?.trim()) lines.push("", note.trim());
    return lines.join("\n");
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      prompt("Kopieer de tekst:", text());
    }
  };

  const editable = Boolean(orderAction) && !fixedQuantities;
  const body = (
    <div ref={ref} className="flex flex-col gap-2">
      <p className="hidden text-lg font-semibold print:block">
        {title} — {heading}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full sm:min-w-[440px] text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-1.5 pr-2 font-medium">Product</th>
              {showWeb && (
                <th className="hidden px-2 py-1.5 text-right font-medium sm:table-cell print:table-cell">Web</th>
              )}
              <th className="hidden px-2 py-1.5 text-right font-medium sm:table-cell print:table-cell">Kraam</th>
              <th className="px-2 py-1.5 text-right font-medium">Totaal</th>
              <th className="px-2 py-1.5 text-right font-medium">Al besteld</th>
              <th className="py-1.5 pl-2 text-right font-medium">{fixedQuantities ? "Besteld" : "Nu bestellen"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.productId} className="border-b last:border-0">
                <td className="py-2 pr-2">
                  {r.label}
                  {r.packSize > 1 && <span className="ml-1 text-xs text-muted-foreground">per {r.packSize}</span>}
                  {r.over > 0 && !fixedQuantities && (
                    <span className="mt-0.5 block text-xs font-medium text-destructive">
                      ⚠ {r.over} te veel besteld
                    </span>
                  )}
                </td>
                {showWeb && (
                  <td className="hidden px-2 py-2 text-right tabular-nums sm:table-cell print:table-cell">
                    {r.web === null ? "–" : fmt(r.web)}
                  </td>
                )}
                <td className="hidden px-2 py-2 text-right tabular-nums sm:table-cell print:table-cell">
                  {fmt(r.stall)}
                </td>
                <td className="px-2 py-2 text-right font-medium tabular-nums">{fmt(r.total)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{fmt(r.placed)}</td>
                <td className="py-1.5 pl-2 text-right">
                  {editable ? (
                    <Input
                      name={`qty_${r.productId}`}
                      inputMode="numeric"
                      value={quantities[r.productId]}
                      onChange={(e) => {
                        setDirty(true);
                        setQuantities((q) => ({ ...q, [r.productId]: e.target.value.replace(/\D/g, "") }));
                      }}
                      className="ml-auto h-9 w-20 text-right text-base font-semibold tabular-nums print:border-0"
                    />
                  ) : (
                    <span className="font-semibold tabular-nums">{quantities[r.productId]}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {note && <p className="text-xs text-muted-foreground">Notitie: {note}</p>}
    </div>
  );

  return (
    <form action={formAction} className="flex flex-col gap-3">
      {hidden && Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {body}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Button type="button" variant="outline" className="h-9" onClick={copy}>
          {copied ? "Gekopieerd ✓" : "Kopieer als tekst"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-9"
          onClick={() => ref.current && printElement(ref.current)}
        >
          Printen
        </Button>
        {editable && (
          <Button
            type="submit"
            disabled={pending}
            className="h-9 px-4"
            onClick={(e) => {
              if (!confirm("Vastleggen als besteld bij de bakker? Pas dan telt deze bestelling als geplaatst."))
                e.preventDefault();
            }}
          >
            {pending ? "Bezig…" : "Besteld"}
          </Button>
        )}
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.ok && <p className="text-sm text-primary">{state.ok}</p>}
      </div>
    </form>
  );
}
