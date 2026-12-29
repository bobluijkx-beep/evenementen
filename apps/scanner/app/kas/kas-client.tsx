"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CASH_DENOMINATIONS_CENTS,
  denominationLabel,
  describeDenominations,
  type CashSummary,
  type DenominationCounts,
} from "@lions/core/stall/cash-summary";

type Kind = "OPENING" | "SKIM" | "CLOSING";

interface Entry {
  id: string;
  kind: Kind;
  amountCents: number;
  denominations: DenominationCounts | null;
  note: string | null;
  staffName: string;
  createdAt: string;
  voidedAt: string | null;
  voidReason: string | null;
  voidedByName: string | null;
}

interface CashData {
  days: string[];
  today: string;
  day: string;
  summary: CashSummary;
  entries: Entry[];
}

const euro = (c: number) =>
  `€ ${(c / 100).toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dayLabel = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short" });
const timeLabel = (iso: string) =>
  new Date(iso).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });

const KIND_LABEL: Record<Kind, string> = { OPENING: "Wisselgeld start", SKIM: "Afgeroomd", CLOSING: "Eindtelling" };

/** Kas van de kraam per dag: wisselgeld, afromen en eindtelling, met wat er volgens de kassa in moet zitten. */
export function KasClient({ staffName, eventName }: { staffName: string; eventName: string }) {
  const [data, setData] = useState<CashData | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [form, setForm] = useState<Kind | null>(null);
  /** Aantal per munt-/biljetsoort zoals getypt (sleutel = centen). */
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (d: string | null) => {
    try {
      const res = await fetch(`/api/stall/cash${d ? `?datum=${d}` : ""}`, { cache: "no-store" });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error ?? "Laden mislukt.");
      setData(json);
      setDay(json.day);
      setError(null);
    } catch (e) {
      setError(
        e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Geen verbinding. Probeer het zo opnieuw.",
      );
    }
  }, []);

  useEffect(() => {
    void load(null);
  }, [load]);
  // Contante verkopen lopen door: elke 30 seconden bijwerken zolang er geen formulier open staat.
  useEffect(() => {
    if (form) return;
    const t = setInterval(() => void load(day), 30_000);
    return () => clearInterval(t);
  }, [day, form, load]);

  function open(kind: Kind) {
    setForm(kind);
    setCounts({});
    setNote("");
    setError(null);
  }

  async function save() {
    if (!form || !day) return;
    if (formCents === 0 && form === "SKIM") {
      setError("Vul in hoeveel je van elke munt en elk biljet uit de kas haalt.");
      return;
    }
    if (formCents === 0 && !window.confirm("Alles staat op 0. Wil je € 0,00 opslaan?")) return;
    setBusy(true);
    try {
      const res = await fetch("/api/stall/cash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ day, kind: form, denominations: countsToSend, note }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error ?? "Opslaan mislukt.");
      setForm(null);
      await load(day);
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Geen verbinding: niet opgeslagen.");
    } finally {
      setBusy(false);
    }
  }

  async function undo(entry: Entry) {
    const reason = window.prompt(`${KIND_LABEL[entry.kind]} van ${euro(entry.amountCents)} ongedaan maken. Reden?`);
    if (!reason?.trim()) return;
    setBusy(true);
    try {
      const res = await fetch("/api/stall/cash/void", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: entry.id, reason }),
      });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error ?? "Mislukt.");
      await load(day);
    } catch (e) {
      setError(
        e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Geen verbinding: niet ongedaan gemaakt.",
      );
    } finally {
      setBusy(false);
    }
  }

  const countsToSend: DenominationCounts = Object.fromEntries(
    Object.entries(counts)
      .map(([k, v]) => [k, Number(v)] as const)
      .filter(([, n]) => Number.isInteger(n) && n > 0),
  );
  const formCents = Object.entries(countsToSend).reduce((sum, [k, n]) => sum + Number(k) * n, 0);
  const coins = CASH_DENOMINATIONS_CENTS.filter((d) => d < 500);
  const notes = CASH_DENOMINATIONS_CENTS.filter((d) => d >= 500);

  const s = data?.summary;
  const diff = s?.differenceCents ?? null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Link href="/" className="text-sm text-muted-foreground underline underline-offset-2">
            ← Terug
          </Link>
          <h1 className="text-2xl font-bold">Kas</h1>
          <p className="text-xs text-muted-foreground">
            {eventName} · {staffName}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load(day)}
          className="rounded-full border border-border px-3 py-1.5 text-sm"
          disabled={busy}
        >
          Vernieuwen
        </button>
      </div>

      {data && data.days.length > 1 && (
        <div className="flex gap-2" role="tablist" aria-label="Dag">
          {data.days.map((d) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={d === day}
              onClick={() => {
                setForm(null);
                void load(d);
              }}
              className={`flex-1 rounded-full px-3 py-2 text-sm font-semibold ${
                d === day ? "bg-primary text-primary-foreground" : "border border-border"
              }`}
            >
              {dayLabel(d)}
              {d === data.today ? " (vandaag)" : ""}
            </button>
          ))}
        </div>
      )}

      {error && <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-900">{error}</p>}

      {s && (
        <section className="rounded-2xl border border-border p-4">
          <dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-base tabular-nums">
            <dt>Wisselgeld start</dt>
            <dd className="text-right">
              {s.openingCents === null ? <span className="text-amber-700">nog invullen</span> : euro(s.openingCents)}
            </dd>
            <dt>+ Contant verkocht</dt>
            <dd className="text-right">{euro(s.cashSalesCents)}</dd>
            <dt>− Afgeroomd{s.skimCount > 0 ? ` (${s.skimCount}×)` : ""}</dt>
            <dd className="text-right">{euro(s.skimCents)}</dd>
            <dt className="border-t border-border pt-2 text-lg font-bold">Verwacht in de kas</dt>
            <dd className="border-t border-border pt-2 text-right text-lg font-bold">{euro(s.expectedCents)}</dd>
            {s.closingCents !== null && (
              <>
                <dt>Eindtelling</dt>
                <dd className="text-right">{euro(s.closingCents)}</dd>
                <dt className="font-semibold">Verschil</dt>
                <dd
                  className={`text-right font-semibold ${
                    diff === 0 ? "text-green-700" : Math.abs(diff ?? 0) <= 500 ? "text-amber-700" : "text-red-700"
                  }`}
                >
                  {diff === 0 ? "klopt" : `${(diff ?? 0) > 0 ? "+" : "−"} ${euro(Math.abs(diff ?? 0))}`}
                </dd>
              </>
            )}
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">
            Contant verkocht = de contante verkopen in de kassa-app van alle verkopers die al zijn doorgekomen (geen
            pin).
          </p>
        </section>
      )}

      {s && !form && (
        <div className="grid grid-cols-3 gap-2">
          {(["OPENING", "SKIM", "CLOSING"] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => open(k)}
              className={`rounded-2xl p-3 text-sm font-bold shadow ${
                k === "SKIM" ? "bg-amber-500 text-black" : "bg-primary text-primary-foreground"
              }`}
            >
              {k === "OPENING"
                ? s.openingCents === null
                  ? "Wisselgeld invoeren"
                  : "Wisselgeld aanpassen"
                : k === "SKIM"
                  ? "Afromen"
                  : s.closingCents === null
                    ? "Eindtelling"
                    : "Opnieuw tellen"}
            </button>
          ))}
        </div>
      )}

      {form && (
        <section className="flex flex-col gap-3 rounded-2xl border-2 border-primary p-4">
          <h2 className="text-lg font-bold">
            {form === "OPENING"
              ? "Wisselgeld bij de start"
              : form === "SKIM"
                ? "Afromen: uit de kas gehaald"
                : "Eindtelling: wat zit er nu in de kas?"}
            {day ? ` · ${dayLabel(day)}` : ""}
          </h2>
          <p className="text-sm text-muted-foreground">
            Vul per munt en biljet het aantal in; het bedrag wordt vanzelf opgeteld.
          </p>
          <div className="grid grid-cols-2 gap-x-4">
            {[
              { title: "Munten", list: coins },
              { title: "Biljetten", list: notes },
            ].map((group) => (
              <div key={group.title} className="flex flex-col gap-1.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.title}</p>
                {group.list.map((d) => {
                  const key = String(d);
                  return (
                    <label key={key} className="grid grid-cols-[3.25rem_1fr] items-center gap-2 text-sm tabular-nums">
                      <span className="text-right font-semibold">€ {denominationLabel(d)}</span>
                      <input
                        inputMode="numeric"
                        pattern="[0-9]*"
                        aria-label={`Aantal van € ${denominationLabel(d)}`}
                        value={counts[key] ?? ""}
                        onChange={(e) => {
                          const v = e.target.value.replace(/\D/g, "").slice(0, 5);
                          setCounts((c) => ({ ...c, [key]: v }));
                        }}
                        placeholder="0"
                        className="h-11 w-full min-w-0 rounded-lg border border-border bg-background px-2 text-center text-lg"
                      />
                    </label>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="flex items-baseline justify-between rounded-xl bg-muted px-3 py-2 text-lg font-bold tabular-nums">
            <span>Totaal</span>
            <span>{euro(formCents)}</span>
          </p>
          <label className="flex flex-col gap-1 text-sm">
            Notitie (optioneel)
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={200}
              placeholder={form === "SKIM" ? "bv. naar kluis, envelop 1" : ""}
              className="h-11 rounded-xl border border-border bg-background px-3"
            />
          </label>
          {form !== "SKIM" && (
            <p className="text-xs text-muted-foreground">
              Vul je dit opnieuw in, dan telt alleen de laatste. De oude blijft in de lijst staan.
            </p>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setForm(null)}
              className="flex-1 rounded-xl border border-border py-3"
              disabled={busy}
            >
              Annuleren
            </button>
            <button
              type="button"
              onClick={() => void save()}
              className="flex-1 rounded-xl bg-primary py-3 font-bold text-primary-foreground"
              disabled={busy}
            >
              {busy ? "Opslaan…" : "Opslaan"}
            </button>
          </div>
        </section>
      )}

      {data && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-muted-foreground">Regels van {dayLabel(data.day)}</h2>
          {data.entries.length === 0 && <p className="text-sm text-muted-foreground">Nog niets ingevuld.</p>}
          {data.entries.map((e) => {
            const superseded = !e.voidedAt && !data.summary.countedIds.includes(e.id);
            return (
              <div key={e.id} className="flex items-start justify-between gap-3 rounded-xl border border-border p-3">
                <div className={e.voidedAt ? "opacity-60" : ""}>
                  <p className="font-semibold">
                    <span className={e.voidedAt ? "line-through" : ""}>
                      {KIND_LABEL[e.kind]} {euro(e.amountCents)}
                    </span>
                    {superseded && <span className="ml-2 text-xs font-normal text-muted-foreground">vervangen</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {e.denominations && Object.keys(e.denominations).length > 0 && (
                      <span className="block">{describeDenominations(e.denominations)}</span>
                    )}
                    {timeLabel(e.createdAt)} · {e.staffName}
                    {e.note ? ` · ${e.note}` : ""}
                  </p>
                  {e.voidedAt && (
                    <p className="text-xs text-red-800">
                      Ongedaan door {e.voidedByName}: {e.voidReason}
                    </p>
                  )}
                </div>
                {!e.voidedAt && (
                  <button
                    type="button"
                    onClick={() => void undo(e)}
                    className="shrink-0 text-xs underline"
                    disabled={busy}
                  >
                    Ongedaan maken
                  </button>
                )}
              </div>
            );
          })}
        </section>
      )}
    </main>
  );
}
