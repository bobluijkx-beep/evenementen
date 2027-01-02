"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { openDB, type IDBPDatabase } from "idb";
import { Banknote, CreditCard, FileText } from "lucide-react";
import { DonationIcon } from "@lions/ui";
import { priceCart } from "@lions/core/pricing/cart";
import type { TierGroupConfig } from "@lions/core/pricing/tiers";
import { POS_AUTO_CANCEL_OPEN_MS, posPhase, posSafeToLeave } from "@lions/core/stall/pos-flow";

/* Kassa voor de kraam, in vier schermen: 1. producten, 2. aantal, 3. betaalmethode, 4. bevestigen
 * (plus een scherm om een donatie toe te voegen).
 * Pas bij "Betaling gelukt" wordt de verkoop vastgelegd. Een lopende verkoop (mandje, betaalmethode, lopende
 * pinbetaling) blijft op het apparaat bewaard: zolang hij niet is afgerond of bewust geannuleerd, kan er geen
 * nieuwe klant begonnen worden (ook niet via ← Start, herladen of de app sluiten).
 * Zonder internet blijft de verkoop op het
 * apparaat bewaard (IndexedDB) en gaat hij vanzelf door zodra er weer verbinding is. */

interface KassaProduct {
  id: string;
  name: string;
  priceCents: number;
  imageUrl: string | null;
  tierGroupId: string | null;
}

interface KassaDonation {
  id: string;
  name: string;
  presetsCents: number[];
}

interface QueuedSale {
  clientId: string;
  method: "CASH" | "CARD";
  soldAt: string;
  items: { productId: string; quantity: number }[];
  /** Donatie bij deze verkoop (vrij bedrag); de server controleert product en minimum opnieuw. */
  donation?: { productId: string; amountCents: number };
}

type Screen = "products" | "qty" | "donation" | "pay" | "confirm" | "history";

/** Verkoop uit GET /api/stall/sales (lijst "Laatste verkopen"). */
interface RecentSale {
  clientId: string;
  soldAt: string;
  staffName: string;
  method: "CASH" | "CARD";
  totalCents: number;
  voided: boolean;
  items: { label: string; quantity?: number; amountCents?: number }[];
}

/** Kleinste donatie in de kraam (gelijk aan MIN_STALL_DONATION_CENTS in api/stall/sales). */
const MIN_STALL_DONATION_CENTS = 50;

/** Lopende pinbetaling via de Mollie-koppeling (zie api/stall/pos). */
interface PosState {
  clientId: string;
  status: string;
  amountCents: number;
  registered: boolean;
  error: string | null;
  /** Alleen bij status "queued": wie er nu afrekent op de terminal en wie er nog vóór je wacht. */
  queue?: { busyWith: string | null; ahead: string[]; position: number } | null;
}
const POS_FINAL = ["paid", "mismatch", "failed", "canceled", "expired", "error"];

/** Lopende (nog niet afgeronde) verkoop op dit apparaat, zodat herladen of sluiten hem niet laat verdwijnen. */
const OPEN_SALE_KEY = "kassa-open-sale";
interface OpenSale {
  basket: Record<string, number>;
  donationCents: number;
  method: "CASH" | "CARD" | null;
  manualCard: boolean;
  pos: PosState | null;
}

const euro = (c: number) => `€ ${(c / 100).toFixed(2).replace(".", ",")}`;

let dbPromise: Promise<IDBPDatabase> | null = null;
function db() {
  if (!dbPromise) {
    dbPromise = openDB("kassa-queue", 1, {
      upgrade(d) {
        d.createObjectStore("sales", { keyPath: "clientId" });
      },
    });
  }
  return dbPromise;
}

function newId() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

async function sendSale(sale: QueuedSale): Promise<"ok" | "retry" | "rejected"> {
  try {
    const res = await fetch("/api/stall/sales", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sale),
    });
    if (res.ok) return "ok";
    if (res.status >= 400 && res.status < 500) return "rejected";
    return "retry";
  } catch {
    return "retry";
  }
}

const bigBase =
  "flex items-center rounded-2xl text-2xl font-bold shadow-sm active:scale-[0.98] disabled:opacity-40 select-none";
const big = `${bigBase} justify-center`;
/** Tweede keus (bv. "Andere betaalmethode"): duidelijk een knop, maar rustiger dan de hoofdknoppen. */
const secondaryBtn = `${big} min-h-12 shrink-0 border-2 border-foreground/25 bg-card px-3 text-center text-lg leading-tight text-foreground`;
const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });
/** Datum (JJJJ-MM-DD) in Nederlandse tijd. */
const amsterdamDay = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};
const dayLabel = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("nl-NL", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
type MethodFilter = "ALL" | "CASH" | "CARD";
interface DayTotals {
  CASH: { cents: number; count: number };
  CARD: { cents: number; count: number };
}

export function KassaClient({
  staffName,
  eventName,
  products,
  tierGroups,
  donation = null,
  posLinked = false,
  posDevice = "phone",
  posTerminalName = null,
  yearProblem = null,
}: {
  staffName: string;
  eventName: string;
  products: KassaProduct[];
  tierGroups: TierGroupConfig[];
  /** Donatieproduct van het evenement (kraam aan); null = geen donatieknop. */
  donation?: KassaDonation | null;
  /** Pin gaat via de Mollie-koppeling: het bedrag wordt naar Tap to Pay op de telefoon gestuurd. */
  posLinked?: boolean;
  /** Waar de klant betaalt bij de koppeling: de Tap-terminal of een telefoon met de app Tap to Pay. */
  posDevice?: "terminal" | "phone";
  /** Naam van de gekoppelde terminal (zoals in Mollie), voor in de kop; null = geen pinkoppeling. */
  posTerminalName?: string | null;
  /** Dit evenement is niet van het huidige jaar (volgend jaar nog niet klaargezet): niets nieuws vastleggen. */
  yearProblem?: string | null;
}) {
  const [screen, setScreen] = useState<Screen>("products");
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [current, setCurrent] = useState<string | null>(null);
  const [method, setMethod] = useState<"CASH" | "CARD" | null>(null);
  const [pending, setPending] = useState(0);
  const [lastSale, setLastSale] = useState<{ clientId: string; totalCents: number; at: number } | null>(null);
  // Laatst afgeronde verkoop (ook een betaalde pin), voor de knop "Factuur" in de melding.
  const [invoiceSale, setInvoiceSale] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [donationCents, setDonationCents] = useState(0);
  const [customDonation, setCustomDonation] = useState("");
  const [recent, setRecent] = useState<RecentSale[] | null>(null);
  const [recentError, setRecentError] = useState<string | null>(null);
  const [queued, setQueued] = useState<QueuedSale[]>([]);
  // Overzicht verkopen: dag, filter op betaalmethode en dagtotalen (kascontrole).
  const [historyDay, setHistoryDay] = useState<string>(() => amsterdamDay(new Date()));
  const [historyToday, setHistoryToday] = useState<string>(() => amsterdamDay(new Date()));
  const [methodFilter, setMethodFilter] = useState<MethodFilter>("ALL");
  const [totals, setTotals] = useState<DayTotals | null>(null);
  const [truncated, setTruncated] = useState(false);
  // Pinkoppeling (Mollie / Tap to Pay)
  const [pos, setPos] = useState<PosState | null>(null);
  const [posBusy, setPosBusy] = useState(false);
  const [manualCard, setManualCard] = useState(false);
  const posMode = posLinked && method === "CARD" && !manualCard;
  const [restored, setRestored] = useState(false);

  const items = useMemo(
    () =>
      Object.entries(basket)
        .filter(([, q]) => q > 0)
        .map(([productId, quantity]) => ({ productId, quantity })),
    [basket],
  );
  const cart = useMemo(
    () =>
      priceCart(
        products.map((p) => ({ id: p.id, priceCents: p.priceCents, tierGroupId: p.tierGroupId })),
        tierGroups,
        items,
      ),
    [products, tierGroups, items],
  );
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const totalCents = cart.totalCents + donationCents;
  const hasSale = items.length > 0 || donationCents > 0;
  // Lopende verkoop: eerst afronden ("Betaling gelukt") of bewust annuleren voordat er een nieuwe klant kan.
  const posOpen = pos !== null && !POS_FINAL.includes(pos.status);
  const locked = hasSale || posOpen;

  // Lopende verkoop terugzetten na herladen of opnieuw openen van de app (één keer, na het laden).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(OPEN_SALE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as OpenSale;
        const known = new Set(products.map((p) => p.id));
        const savedBasket = Object.fromEntries(
          Object.entries(saved.basket ?? {}).filter(([id, q]) => known.has(id) && Number(q) > 0),
        );
        if (Object.keys(savedBasket).length > 0 || (saved.donationCents ?? 0) > 0 || saved.pos) {
          setBasket(savedBasket);
          setDonationCents(saved.donationCents ?? 0);
          setMethod(saved.method ?? null);
          setManualCard(Boolean(saved.manualCard));
          setPos(saved.pos ?? null);
          setScreen(saved.method ? "confirm" : "products");
          setMessage("De vorige verkoop is nog niet afgerond: rond hem eerst af.");
        }
      }
    } catch {
      // kapotte of geen opslag: gewoon leeg beginnen
    }
    setRestored(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Bij elke wijziging bewaren (pas na het terugzetten, anders overschrijven we de bewaarde verkoop).
  useEffect(() => {
    if (!restored) return;
    try {
      if (locked) {
        const open: OpenSale = {
          basket,
          donationCents,
          method,
          manualCard,
          pos: pos ? { ...pos, error: null } : null,
        };
        localStorage.setItem(OPEN_SALE_KEY, JSON.stringify(open));
      } else localStorage.removeItem(OPEN_SALE_KEY);
    } catch {
      // geen opslag beschikbaar
    }
  }, [restored, locked, basket, donationCents, method, manualCard, pos]);

  // Waarschuwen bij sluiten/herladen met een lopende verkoop.
  useEffect(() => {
    if (!locked) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [locked]);

  // Wachtrij versturen (bij laden, bij weer online, en elke 20 seconden).
  const flush = useCallback(async () => {
    const d = await db();
    const all = (await d.getAll("sales")) as QueuedSale[];
    for (const sale of all) {
      const result = await sendSale(sale);
      if (result === "ok" || result === "rejected") await d.delete("sales", sale.clientId);
      if (result === "retry") break;
    }
    setPending(await d.count("sales"));
  }, []);

  useEffect(() => {
    void flush();
    const onOnline = () => void flush();
    window.addEventListener("online", onOnline);
    const timer = setInterval(() => void flush(), 20_000);
    return () => {
      window.removeEventListener("online", onOnline);
      clearInterval(timer);
    };
  }, [flush]);

  /** Verkopen van een dag ophalen (standaard vandaag); bij openen vanuit de kassa altijd vandaag. */
  async function openHistory(day: string = amsterdamDay(new Date())) {
    setMessage(null);
    setScreen("history");
    setRecentError(null);
    setHistoryDay(day);
    setHistoryToday(amsterdamDay(new Date()));
    setRecent(null);
    setTotals(null);
    const d = await db();
    setQueued(((await d.getAll("sales")) as QueuedSale[]).sort((a, b) => b.soldAt.localeCompare(a.soldAt)));
    try {
      const res = await fetch(`/api/stall/sales?datum=${day}`, { cache: "no-store" });
      const data = (await res.json()) as {
        ok: boolean;
        sales?: RecentSale[];
        totals?: DayTotals;
        truncated?: boolean;
        error?: string;
      };
      if (!res.ok || !data.sales || !data.totals) throw new Error(data.error ?? "Ophalen lukte niet.");
      setRecent(data.sales);
      setTotals(data.totals);
      setTruncated(Boolean(data.truncated));
    } catch {
      setRecentError("Geen verbinding: de lijst kan nu niet worden opgehaald.");
    }
  }

  function reset() {
    try {
      localStorage.removeItem(OPEN_SALE_KEY);
    } catch {
      // geen opslag beschikbaar
    }
    setPos(null);
    setManualCard(false);
    setBasket({});
    setDonationCents(0);
    setCustomDonation("");
    setCurrent(null);
    setMethod(null);
    setScreen("products");
  }

  async function paymentDone() {
    if (!method || !hasSale) return;
    if (yearProblem) return setMessage(yearProblem);
    const sale: QueuedSale = {
      clientId: newId(),
      method,
      soldAt: new Date().toISOString(),
      items,
      ...(donation && donationCents > 0 ? { donation: { productId: donation.id, amountCents: donationCents } } : {}),
    };
    const d = await db();
    await d.put("sales", sale);
    setLastSale({ clientId: sale.clientId, totalCents, at: Date.now() });
    setInvoiceSale(sale.clientId);
    setMessage(`Verkoop geregistreerd: ${euro(totalCents)} ${method === "CASH" ? "contant" : "per kaart"}`);
    reset();
    void flush();
  }

  async function undoLast() {
    if (!lastSale) return;
    if (!window.confirm(`Vorige verkoop van ${euro(lastSale.totalCents)} ongedaan maken?`)) return;
    const d = await db();
    if (await d.get("sales", lastSale.clientId)) {
      await d.delete("sales", lastSale.clientId);
      setPending(await d.count("sales"));
      setMessage("Vorige verkoop ongedaan gemaakt.");
      setLastSale(null);
      return;
    }
    try {
      const res = await fetch("/api/stall/undo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: lastSale.clientId }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setMessage(res.ok ? "Vorige verkoop ongedaan gemaakt." : (data.error ?? "Ongedaan maken lukte niet."));
      if (res.ok) setLastSale(null);
    } catch {
      setMessage("Geen internet: ongedaan maken lukt nu niet.");
    }
  }

  async function startPos() {
    if (!hasSale || posBusy) return;
    if (yearProblem) return setMessage(yearProblem);
    setPosBusy(true);
    setMessage(null);
    const clientId = newId();
    try {
      const res = await fetch("/api/stall/pos/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId,
          items,
          ...(donation && donationCents > 0
            ? { donation: { productId: donation.id, amountCents: donationCents } }
            : {}),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<PosState> & { error?: string };
      setPos({
        clientId,
        // Geweigerd (bv. terminal bezig met een betaling van een ander): als fout tonen, met "opnieuw".
        status: !res.ok && !POS_FINAL.includes(data.status ?? "") ? "error" : (data.status ?? "error"),
        amountCents: data.amountCents ?? totalCents,
        registered: Boolean(data.registered),
        error: data.error ?? (res.ok ? null : "Versturen naar Tap to Pay lukte niet."),
        queue: data.queue ?? null,
      });
    } catch {
      setPos({
        clientId,
        status: "error",
        amountCents: totalCents,
        registered: false,
        error: "Geen internet: het bedrag is niet verstuurd.",
      });
    } finally {
      setPosBusy(false);
    }
  }

  async function cancelPos() {
    if (!pos) return;
    setPosBusy(true);
    try {
      const res = await fetch("/api/stall/pos/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: pos.clientId }),
      });
      const data = (await res.json().catch(() => ({}))) as Partial<PosState>;
      if (data.status) setPos((p) => (p ? { ...p, status: data.status!, registered: Boolean(data.registered) } : p));
    } catch {
      setMessage("Geen internet: afbreken lukte niet. Breek de betaling af in Tap to Pay.");
    } finally {
      setPosBusy(false);
    }
  }

  /** Zeker weten dat de lopende pinbetaling niet (meer) betaald kan worden voordat de kassa iets anders doet
   * (opnieuw sturen, handmatig pinnen, andere betaalmethode). Staat hij nog open, dan eerst afbreken bij Mollie;
   * lukt dat niet (de klant betaalt al) of is hij betaald, dan false en blijft het pinscherm staan. */
  async function settlePos(): Promise<boolean> {
    if (!pos) return true;
    if (posSafeToLeave(pos.status) && pos.status !== "error") return true;
    try {
      const res = await fetch("/api/stall/pos/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: pos.clientId }),
      });
      if (res.status === 404) return true; // nooit bij de server aangekomen: er staat niets open
      const data = (await res.json().catch(() => ({}))) as Partial<PosState>;
      if (!data.status) throw new Error("geen status");
      setPos((p) =>
        p && p.clientId === pos.clientId ? { ...p, status: data.status!, registered: Boolean(data.registered) } : p,
      );
      if (posSafeToLeave(data.status)) return true;
      setMessage(
        data.status === "paid" || data.status === "mismatch"
          ? "De klant heeft al betaald: laat niet opnieuw betalen."
          : data.status === "pending" || data.status === "authorized"
            ? "De klant is al aan het betalen: wacht op de uitkomst."
            : "Afbreken lukte nog niet. Probeer het over een paar seconden opnieuw.",
      );
      return false;
    } catch {
      setMessage("Geen internet: kijk eerst in Tap to Pay of de klant betaald heeft, en probeer het dan opnieuw.");
      return false;
    }
  }

  /** Bedrag komt niet aan: oude betaling afbreken (en dat laten bevestigen), dan pas opnieuw sturen. */
  async function resendPos() {
    setPosBusy(true);
    const safe = await settlePos();
    setPosBusy(false);
    if (!safe) return;
    setPos(null);
    await startPos();
  }

  // Status van de lopende pinbetaling volgen (elke 2 seconden) tot Mollie een eindstand meldt.
  useEffect(() => {
    if (!pos || POS_FINAL.includes(pos.status)) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/stall/pos/status?clientId=${encodeURIComponent(pos.clientId)}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as Partial<PosState>;
        if (data.status)
          setPos((p) =>
            p && p.clientId === pos.clientId
              ? {
                  ...p,
                  status: data.status!,
                  registered: Boolean(data.registered),
                  error: data.error ?? null,
                  queue: data.queue ?? null,
                }
              : p,
          );
      } catch {
        // geen verbinding: volgende ronde opnieuw
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [pos]);

  // Betaald en vastgelegd: melden en door naar de volgende klant.
  useEffect(() => {
    if (pos?.status === "paid" && pos.registered) {
      setMessage(`Pin betaald en geregistreerd: ${euro(pos.amountCents)}`);
      setInvoiceSale(pos.clientId);
      setLastSale(null); // een betaalde pin maak je niet ongedaan in de kassa (terugbetalen gaat via Mollie)
      reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos?.status, pos?.registered]);

  const qty = current ? (basket[current] ?? 0) : 0;
  const setQty = (value: number) =>
    current && setBasket((b) => ({ ...b, [current]: Math.max(0, Math.min(999, value)) }));
  const summary = [
    ...cart.lines.map((l) => `${l.quantity}× ${byId.get(l.productId)?.name ?? "?"}`),
    ...(donationCents > 0 ? [`Donatie ${euro(donationCents)}`] : []),
  ].join(" · ");
  const customCents = Math.round(Number(customDonation.replace(",", ".")) * 100);
  const customValid =
    customDonation.trim() !== "" && Number.isFinite(customCents) && customCents >= MIN_STALL_DONATION_CENTS;
  const donationPresets = donation && donation.presetsCents.length > 0 ? donation.presetsCents : [200, 500, 1000];
  const chooseDonation = (cents: number) => {
    setDonationCents(cents);
    setCustomDonation("");
    setScreen("products");
  };

  return (
    // Precies één scherm hoog (h-dvh): de knoppen verdelen de beschikbare ruimte, zodat er niet gescrold
    // hoeft te worden (alleen bij heel veel producten scrolt de lijst).
    <main className="mx-auto flex h-dvh max-w-lg flex-col gap-3 overflow-y-auto p-3">
      {yearProblem && (
        <p className="shrink-0 rounded-xl bg-red-600 px-3 py-2 text-center text-sm font-semibold text-white">
          {yearProblem}
        </p>
      )}
      <div className="flex shrink-0 items-center justify-between gap-2 text-sm">
        {locked ? (
          <button
            type="button"
            onClick={() =>
              setMessage(
                posOpen
                  ? "Er loopt nog een pinbetaling: wacht op de uitkomst of tik op Betaling afbreken."
                  : "Rond eerst deze verkoop af met Betaling gelukt, of annuleer hem als er niet betaald is.",
              )
            }
            className="rounded-lg bg-muted px-3 py-1.5 font-semibold text-muted-foreground shadow-sm"
          >
            ← Start
          </button>
        ) : (
          <Link href="/" className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground shadow-sm">
            ← Start
          </Link>
        )}
        {screen !== "history" && screen !== "confirm" && !locked && (
          <button
            type="button"
            onClick={() => void openHistory()}
            className="rounded-lg bg-amber-400 px-3 py-1.5 font-semibold text-black shadow-sm"
          >
            Laatste verkopen
          </button>
        )}
        {screen !== "history" && screen !== "confirm" && !locked && (
          <Link
            href="/kassa/factuur"
            className="flex items-center gap-1 rounded-lg border border-border bg-background px-3 py-1.5 font-semibold shadow-sm"
          >
            <FileText aria-hidden className="size-4" />
            Factuur
          </Link>
        )}
        <div className="text-right">
          <p className="font-semibold">{staffName}</p>
          <p className="text-xs text-muted-foreground">
            {posLinked
              ? `Pin via ${posTerminalName ?? (posDevice === "terminal" ? "Tap-terminal" : "telefoon")}`
              : "Pin zonder koppeling"}
          </p>
          <p className="text-xs text-muted-foreground">{eventName}</p>
        </div>
      </div>
      {pending > 0 && (
        <p className="shrink-0 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900">
          {pending} verkoop{pending === 1 ? "" : "en"} wacht{pending === 1 ? "" : "en"} op internet — wordt vanzelf
          verstuurd.
        </p>
      )}

      {/* Mandje: altijd zichtbaar zolang er iets in zit. */}
      {hasSale && screen !== "confirm" && screen !== "history" && (
        <div className="flex shrink-0 items-center justify-between gap-3 rounded-2xl border border-border bg-card px-3 py-2">
          <p className="text-sm">{summary}</p>
          <p className="shrink-0 text-2xl font-bold">{euro(totalCents)}</p>
        </div>
      )}

      {screen === "products" && (
        <>
          {message && (
            <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl bg-green-100 px-3 py-2 text-sm text-green-900">
              <span>{message}</span>
              <span className="flex shrink-0 gap-2">
                {invoiceSale && (
                  <Link
                    prefetch={false}
                    href={`/kassa/factuur?verkoop=${encodeURIComponent(invoiceSale)}`}
                    className="rounded-lg border border-green-700 px-2 py-1 font-medium"
                  >
                    Factuur
                  </Link>
                )}
                {lastSale && Date.now() - lastSale.at < 15 * 60 * 1000 && (
                  <button
                    type="button"
                    onClick={undoLast}
                    className="rounded-lg border border-green-700 px-2 py-1 font-medium"
                  >
                    Ongedaan maken
                  </button>
                )}
              </span>
            </div>
          )}
          <div className="grid min-h-0 flex-1 auto-rows-[minmax(4rem,1fr)] grid-cols-1 gap-2">
            {products.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setCurrent(p.id);
                  setMessage(null);
                  setScreen("qty");
                }}
                className={`${bigBase} justify-between gap-3 overflow-hidden bg-primary py-2 pr-4 pl-2 text-left text-xl text-primary-foreground`}
              >
                <span className="flex min-w-0 items-center gap-3">
                  {p.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.imageUrl}
                      alt=""
                      className="size-14 shrink-0 rounded-xl bg-white/20 object-cover"
                      loading="eager"
                    />
                  ) : (
                    <span className="w-2 shrink-0" />
                  )}
                  <span className="leading-tight">{p.name}</span>
                </span>
                <span className="shrink-0 text-base font-semibold whitespace-nowrap opacity-90">
                  {basket[p.id] ? `${basket[p.id]}× · ` : ""}
                  {euro(p.priceCents)}
                </span>
              </button>
            ))}
            {products.length === 0 && (
              <p className="text-center text-sm text-muted-foreground">
                Er zijn geen producten voor de kraam. Zet bij een product &quot;Kraam&quot; aan in de admin.
              </p>
            )}
            {donation && (
              <button
                type="button"
                onClick={() => {
                  setMessage(null);
                  setScreen("donation");
                }}
                className={`${bigBase} justify-between gap-3 bg-rose-600 py-2 pr-4 pl-2 text-left text-xl text-white`}
              >
                <span className="flex items-center gap-3">
                  <span className="flex size-14 shrink-0 items-center justify-center">
                    <DonationIcon className="size-10" />
                  </span>
                  Donatie
                </span>
                <span className="shrink-0 text-base font-semibold whitespace-nowrap opacity-90">
                  {donationCents > 0 ? euro(donationCents) : "bedrag kiezen"}
                </span>
              </button>
            )}
          </div>
          {hasSale && (
            <div className="grid shrink-0 grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  if (
                    window.confirm(
                      "Mandje leegmaken? Doe dit alleen als de klant NIET betaald heeft: er wordt niets geregistreerd.",
                    )
                  )
                    reset();
                }}
                className={`${big} min-h-16 border border-border bg-background text-lg`}
              >
                Leegmaken
              </button>
              <button
                type="button"
                onClick={() => setScreen("pay")}
                className={`${big} min-h-16 bg-green-600 text-white`}
              >
                Afrekenen
              </button>
            </div>
          )}
        </>
      )}

      {screen === "qty" && current && (
        <>
          <div className="shrink-0 text-center">
            <p className="text-xl font-semibold">{byId.get(current)?.name}</p>
            <p className="text-7xl font-bold tabular-nums">{qty}</p>
          </div>
          <div className="grid min-h-0 flex-1 auto-rows-[minmax(3.5rem,1fr)] grid-cols-2 gap-2">
            <button type="button" onClick={() => setQty(qty + 5)} className={`${big} min-h-20 bg-secondary`}>
              +5
            </button>
            <button type="button" onClick={() => setQty(qty + 10)} className={`${big} min-h-20 bg-secondary`}>
              +10
            </button>
            <button type="button" onClick={() => setQty(qty + 1)} className={`${big} min-h-20 bg-secondary`}>
              +1
            </button>
            <button
              type="button"
              onClick={() => setQty(qty - 1)}
              disabled={qty === 0}
              className={`${big} min-h-20 bg-secondary`}
            >
              −1
            </button>
            <button
              type="button"
              onClick={() => setScreen("products")}
              className={`${big} min-h-20 border border-border bg-background`}
            >
              Producten
            </button>
            <button
              type="button"
              onClick={() => setScreen("pay")}
              disabled={!hasSale}
              className={`${big} min-h-20 bg-green-600 text-white`}
            >
              Afrekenen
            </button>
          </div>
        </>
      )}

      {screen === "donation" && donation && (
        <>
          <p className="text-center text-xl font-semibold">Donatie voor het goede doel</p>
          <div className="grid grid-cols-2 gap-3">
            {donationPresets.map((cents) => (
              <button
                key={cents}
                type="button"
                onClick={() => chooseDonation(cents)}
                className={`${big} min-h-20 ${donationCents === cents ? "bg-rose-600 text-white" : "bg-secondary"}`}
              >
                {euro(cents)}
              </button>
            ))}
          </div>
          <div className="rounded-2xl border border-border bg-card p-3">
            <label htmlFor="custom-donation" className="text-sm font-medium">
              Ander bedrag (minimaal {euro(MIN_STALL_DONATION_CENTS)})
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="custom-donation"
                type="text"
                inputMode="decimal"
                placeholder="bv. 7,50"
                value={customDonation}
                onChange={(e) => setCustomDonation(e.target.value.replace(/[^0-9.,]/g, ""))}
                className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-2xl font-bold"
              />
              <button
                type="button"
                disabled={!customValid}
                onClick={() => chooseDonation(customCents)}
                className={`${big} min-h-16 bg-rose-600 px-5 text-lg text-white`}
              >
                Toevoegen
              </button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => chooseDonation(0)}
              disabled={donationCents === 0}
              className={`${big} min-h-16 border border-border bg-background text-lg`}
            >
              Geen donatie
            </button>
            <button
              type="button"
              onClick={() => setScreen("products")}
              className={`${big} min-h-16 border border-border bg-background text-lg`}
            >
              ← Producten
            </button>
          </div>
        </>
      )}

      {screen === "pay" && (
        <>
          <p className="text-center text-lg font-semibold">Hoe wordt er betaald?</p>
          <div className="grid min-h-0 flex-1 auto-rows-[minmax(5rem,1fr)] grid-cols-1 gap-3">
            <button
              type="button"
              onClick={() => {
                setMethod("CARD");
                setScreen("confirm");
              }}
              className={`${big} min-h-28 gap-4 bg-sky-600 text-3xl text-white`}
            >
              <CreditCard aria-hidden className="size-12" strokeWidth={1.75} />
              Kaart
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod("CASH");
                setScreen("confirm");
              }}
              className={`${big} min-h-28 gap-4 bg-emerald-600 text-3xl text-white`}
            >
              <Banknote aria-hidden className="size-12" strokeWidth={1.75} />
              Contant
            </button>
          </div>
          <button
            type="button"
            onClick={() => setScreen("products")}
            className={`${big} min-h-14 border border-border bg-background text-lg`}
          >
            ← Terug naar producten
          </button>
        </>
      )}

      {(screen === "pay" || screen === "qty" || screen === "donation") && message && (
        <p className="shrink-0 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900">{message}</p>
      )}
      {screen === "confirm" && message && (
        <p className="shrink-0 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900">{message}</p>
      )}
      {screen === "confirm" && posMode && (
        <PosConfirm
          device={posDevice}
          terminalName={posTerminalName}
          pos={pos}
          busy={posBusy}
          totalCents={totalCents}
          summary={summary}
          big={big}
          onStart={startPos}
          onCancelPayment={cancelPos}
          onRetry={() => void resendPos()}
          onResend={() => void resendPos()}
          onManual={async () => {
            if (!(await settlePos())) return;
            setPos(null);
            setManualCard(true);
          }}
          onOtherMethod={async () => {
            if (!(await settlePos())) return;
            setPos(null);
            setScreen("pay");
          }}
          onAbort={() => {
            if (
              window.confirm(
                "Verkoop annuleren? Doe dit alleen als de klant NIET betaald heeft: er wordt niets geregistreerd.",
              )
            )
              reset();
          }}
          onDone={reset}
        />
      )}

      {screen === "confirm" && method && !posMode && (
        <>
          {/* Opvallende opdracht in hetzelfde formaat als de knoppen eronder, geel met zwarte letters. */}
          <div className={`${big} min-h-16 shrink-0 bg-yellow-400 px-4 text-center text-2xl text-black shadow-md`}>
            {method === "CASH" ? "Ontvang contant" : "Laat betalen met de kaartlezer"}
          </div>
          <div className="shrink-0 rounded-2xl border border-border bg-card p-3 text-center">
            <p className="my-1 text-5xl font-bold tabular-nums">{euro(totalCents)}</p>
            <p className="text-sm text-muted-foreground">{summary}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setMessage(null);
              void paymentDone();
            }}
            className={`${big} min-h-16 flex-1 bg-green-600 text-3xl text-white`}
          >
            Betaling gelukt
          </button>
          <button
            type="button"
            onClick={() => {
              if (
                window.confirm(
                  "Verkoop annuleren? Doe dit alleen als de klant NIET betaald heeft: er wordt niets geregistreerd.",
                )
              )
                reset();
            }}
            className={`${big} min-h-12 shrink-0 bg-red-600 text-xl text-white`}
          >
            Annuleren
          </button>
          <button type="button" onClick={() => setScreen("pay")} className={secondaryBtn}>
            Andere betaalmethode
          </button>
        </>
      )}

      {screen === "history" &&
        (() => {
          const matches = (m: "CASH" | "CARD") => methodFilter === "ALL" || methodFilter === m;
          const queuedToday = queued.filter((q) => amsterdamDay(new Date(q.soldAt)) === historyDay);
          const queuedCents = (m: "CASH" | "CARD") =>
            queuedToday
              .filter((q) => q.method === m)
              .reduce(
                (sum, q) =>
                  sum +
                  // Zelfde prijsberekening (met staffels) als de kassa en de server.
                  priceCart(
                    products.map((p) => ({ id: p.id, priceCents: p.priceCents, tierGroupId: p.tierGroupId })),
                    tierGroups,
                    q.items,
                  ).totalCents +
                  (q.donation?.amountCents ?? 0),
                0,
              );
          const shownQueued = queuedToday.filter((q) => matches(q.method));
          const shownRecent = recent?.filter((r) => matches(r.method)) ?? null;
          const totalRow = (label: string, m: "CASH" | "CARD") =>
            totals && (
              <div className={`flex items-baseline justify-between gap-2 ${matches(m) ? "" : "opacity-40"}`} key={m}>
                <span>
                  {label} <span className="text-sm text-muted-foreground">({totals[m].count})</span>
                </span>
                <span className="font-bold tabular-nums">{euro(totals[m].cents)}</span>
              </div>
            );
          const filterButton = (value: MethodFilter, label: string) => (
            <button
              key={value}
              type="button"
              onClick={() => setMethodFilter(value)}
              className={`flex-1 rounded-lg px-3 py-2 text-base font-semibold ${methodFilter === value ? "bg-primary text-primary-foreground" : "bg-background"}`}
            >
              {label}
            </button>
          );
          return (
            <>
              <div className="flex shrink-0 items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Vorige dag"
                    onClick={() => void openHistory(addDays(historyDay, -1))}
                    className="rounded-lg border border-border px-3 py-1.5 text-lg font-bold"
                  >
                    ‹
                  </button>
                  <p className="min-w-28 text-center text-lg font-semibold">
                    {historyDay === historyToday ? "Vandaag" : dayLabel(historyDay)}
                  </p>
                  <button
                    type="button"
                    aria-label="Volgende dag"
                    disabled={historyDay >= historyToday}
                    onClick={() => void openHistory(addDays(historyDay, 1))}
                    className="rounded-lg border border-border px-3 py-1.5 text-lg font-bold disabled:opacity-30"
                  >
                    ›
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => void openHistory(historyDay)}
                  className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium"
                >
                  Vernieuwen
                </button>
              </div>

              {/* Filter op betaalmethode */}
              <div className="flex shrink-0 gap-1 rounded-xl border border-border bg-muted p-1">
                {filterButton("ALL", "Alles")}
                {filterButton("CASH", "Contant")}
                {filterButton("CARD", "Kaart")}
              </div>

              {/* Dagtotalen (zonder ongedaan gemaakte verkopen): om de kas te controleren. */}
              {totals && (
                <div className="flex shrink-0 flex-col gap-1 rounded-xl border-2 border-primary/40 bg-card px-3 py-2 text-lg">
                  {totalRow("Contant", "CASH")}
                  {totalRow("Kaart", "CARD")}
                  {methodFilter === "ALL" && (
                    <div className="flex items-baseline justify-between gap-2 border-t border-border pt-1">
                      <span>Totaal</span>
                      <span className="font-bold tabular-nums">{euro(totals.CASH.cents + totals.CARD.cents)}</span>
                    </div>
                  )}
                  {(["CASH", "CARD"] as const).some((m) => matches(m) && queuedCents(m) > 0) && (
                    <p className="text-sm text-amber-700">
                      Nog niet verstuurd (wacht op internet):{" "}
                      {(["CASH", "CARD"] as const)
                        .filter((m) => matches(m) && queuedCents(m) > 0)
                        .map((m) => `${euro(queuedCents(m))} ${m === "CASH" ? "contant" : "kaart"}`)
                        .join(" · ")}
                      . Telt pas mee als het verstuurd is.
                    </p>
                  )}
                </div>
              )}

              <ul className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
                {shownQueued.map((s) => (
                  <li
                    key={s.clientId}
                    className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950"
                  >
                    <div className="flex justify-between gap-2 text-sm font-semibold">
                      <span>
                        {time(s.soldAt)} · {staffName}
                      </span>
                      <span>Wacht op internet</span>
                    </div>
                    <p className="text-sm">
                      {[
                        ...s.items.map((i) => `${i.quantity}× ${byId.get(i.productId)?.name ?? "?"}`),
                        ...(s.donation ? [`Donatie ${euro(s.donation.amountCents)}`] : []),
                      ].join(" · ")}{" "}
                      — {s.method === "CASH" ? "contant" : "kaart"}
                    </p>
                  </li>
                ))}
                {shownRecent?.map((s) => (
                  <li
                    key={s.clientId}
                    className={`rounded-xl border px-3 py-2 ${s.voided ? "border-border bg-muted text-muted-foreground line-through" : "border-border bg-card"}`}
                  >
                    <div className="flex justify-between gap-2 text-sm font-semibold">
                      <span>
                        {time(s.soldAt)} · {s.staffName}
                      </span>
                      <span className="shrink-0">
                        {euro(s.totalCents)} {s.method === "CASH" ? "contant" : "kaart"}
                      </span>
                    </div>
                    <p className="text-sm">
                      {s.items
                        .map((i) =>
                          i.amountCents !== undefined
                            ? `${i.label} ${euro(i.amountCents)}`
                            : `${i.quantity}× ${i.label}`,
                        )
                        .join(" · ")}
                      {s.voided ? " — ongedaan gemaakt" : ""}
                    </p>
                    {!s.voided && (
                      <Link
                        prefetch={false}
                        href={`/kassa/factuur?verkoop=${encodeURIComponent(s.clientId)}`}
                        className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-primary underline underline-offset-2"
                      >
                        <FileText aria-hidden className="size-3.5" />
                        Factuur
                      </Link>
                    )}
                  </li>
                ))}
                {shownRecent && shownRecent.length === 0 && shownQueued.length === 0 && (
                  <li className="text-center text-sm text-muted-foreground">Geen verkopen op deze dag.</li>
                )}
                {truncated && (
                  <li className="text-center text-sm text-muted-foreground">
                    Alleen de laatste 500 verkopen staan in de lijst; de totalen hierboven tellen alles mee.
                  </li>
                )}
                {!recent && !recentError && <li className="text-center text-sm text-muted-foreground">Laden…</li>}
                {recentError && <li className="text-center text-sm text-destructive">{recentError}</li>}
              </ul>
              <button
                type="button"
                onClick={() => setScreen("products")}
                className={`${big} min-h-14 shrink-0 border border-border bg-background text-lg`}
              >
                ← Terug naar de kassa
              </button>
            </>
          );
        })()}
    </main>
  );
}

/** Pinscherm bij de Mollie-koppeling: bedrag naar Tap to Pay sturen, wachten op de klant, uitkomst tonen. */
function PosConfirm({
  device,
  terminalName,
  pos,
  busy,
  totalCents,
  summary,
  big,
  onStart,
  onCancelPayment,
  onRetry,
  onResend,
  onManual,
  onOtherMethod,
  onAbort,
  onDone,
}: {
  device: "terminal" | "phone";
  terminalName: string | null;
  pos: PosState | null;
  busy: boolean;
  totalCents: number;
  summary: string;
  big: string;
  onStart: () => void;
  onCancelPayment: () => void;
  onRetry: () => void;
  onResend: () => void;
  onManual: () => void;
  onOtherMethod: () => void;
  onAbort: () => void;
  onDone: () => void;
}) {
  const waiting = pos !== null && !POS_FINAL.includes(pos.status);
  // In de wachtrij: een andere verkoper rekent nu af op dezelfde terminal; het bedrag gaat er vanzelf heen.
  const queued = pos?.status === "queued";
  const paying = waiting && !queued;
  // Er is wel geld ontvangen maar de verkoop staat (nog) niet goed: nooit opnieuw laten betalen.
  const paidProblem = pos !== null && (pos.status === "mismatch" || (pos.status === "paid" && !pos.registered));
  const failed = pos !== null && POS_FINAL.includes(pos.status) && pos.status !== "paid" && !paidProblem;
  // Hoe lang er al gewacht wordt: na 20 s zonder reactie "Opnieuw sturen", na 90 s breekt de server hem zelf af.
  const [waitedS, setWaitedS] = useState(0);
  useEffect(() => {
    if (!paying) {
      setWaitedS(0);
      return;
    }
    const startedAt = Date.now();
    const t = setInterval(() => setWaitedS(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(t);
  }, [paying, pos?.clientId]);
  // Na afbreken/mislukken heeft Tap to Pay een paar seconden nodig; direct opnieuw sturen mislukt dan meteen.
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (!failed) return;
    setCooldown(5);
    const t = setInterval(() => setCooldown((c) => (c <= 1 ? (clearInterval(t), 0) : c - 1)), 1000);
    return () => clearInterval(t);
  }, [failed, pos?.clientId]);
  const phase = pos ? posPhase(pos.status, pos.registered, pos.status === "open" ? waitedS : 0) : null;
  const notArriving = phase === "notArriving";
  const customerPaying = phase === "customerPaying";
  const autoCancelS = Math.max(0, Math.round(POS_AUTO_CANCEL_OPEN_MS / 1000) - waitedS);
  const where =
    device === "terminal"
      ? `de Tap-terminal${terminalName ? ` (${terminalName})` : ""}`
      : "de app Mollie Tap to Pay op deze telefoon";
  const q = queued ? pos?.queue : null;
  // In de wachtrij gaat het om het gedeelde apparaat, niet per se om deze telefoon.
  const queueWhere = device === "terminal" ? where : `de gedeelde telefoon${terminalName ? ` (${terminalName})` : ""}`;
  const failText: Record<string, string> = {
    failed: "Betaling mislukt of geweigerd",
    canceled: "Betaling afgebroken",
    expired: "Betaling verlopen: er is niet betaald",
    error: "Versturen naar Tap to Pay lukte niet",
    paid: "Betaald, maar nog niet vastgelegd",
    mismatch: "Betaald, maar het bedrag klopt niet",
  };
  return (
    <>
      <div
        className={`${big} min-h-16 shrink-0 px-4 text-center text-2xl shadow-md ${
          failed || paidProblem
            ? "bg-red-600 text-white"
            : queued || customerPaying
              ? "bg-sky-600 text-white"
              : notArriving
                ? "bg-orange-500 text-white"
                : "bg-yellow-400 text-black"
        }`}
      >
        {!pos
          ? `Pin via ${terminalName ?? (device === "terminal" ? "de Tap-terminal" : "Tap to Pay")}`
          : queued
            ? "Even geduld a.u.b."
            : phase === "sending"
              ? "Versturen…"
              : customerPaying
                ? "De klant is aan het betalen…"
                : notArriving
                  ? "Komt het bedrag niet aan?"
                  : waiting
                    ? device === "terminal"
                      ? "Laat de klant betalen op de Tap-terminal"
                      : "Laat de klant betalen in Tap to Pay"
                    : (failText[pos.status] ?? pos.status)}
      </div>
      <div className="shrink-0 rounded-2xl border border-border bg-card p-3 text-center">
        <p className="my-1 text-5xl font-bold tabular-nums">{euro(pos?.amountCents ?? totalCents)}</p>
        <p className="text-sm text-muted-foreground">{summary}</p>
        {queued && (
          <div className="mt-2 text-left text-sm">
            <p>
              {q?.busyWith ? (
                <>
                  <strong>{q.busyWith}</strong> is nu aan het afrekenen op {queueWhere}.
                </>
              ) : (
                <>Er wordt nu afgerekend op {queueWhere}.</>
              )}{" "}
              Zodra die betaling klaar is, gaat jouw bedrag vanzelf naar de terminal. Je hoeft niets te doen.
            </p>
            {q && (q.ahead.length > 0 || q.busyWith) && (
              <ol className="mt-2 list-decimal rounded-lg bg-sky-50 py-2 pr-2 pl-7 text-sky-950">
                {q.busyWith && <li>{q.busyWith} — nu bezig</li>}
                {q.ahead.map((name, i) => (
                  <li key={`${name}-${i}`}>{name} — wacht</li>
                ))}
                <li className="font-semibold">Jij</li>
              </ol>
            )}
          </div>
        )}
        {paying && !customerPaying && (
          <p className="mt-2 text-sm">
            Het bedrag staat klaar op <strong>{where}</strong>.{" "}
            {device === "terminal"
              ? "Tik op het scherm van de terminal als het bedrag niet verschijnt."
              : "Open die app als het bedrag niet vanzelf verschijnt."}{" "}
            Deze kassa ziet vanzelf wanneer er betaald is ({waitedS} s).
          </p>
        )}
        {notArriving && (
          <div className="mt-2 rounded-lg bg-orange-100 p-2 text-left text-sm text-orange-950">
            <p>
              Staat het bedrag niet op {where}?{" "}
              {device === "terminal"
                ? "Tik op het scherm van de terminal (slaapstand) en controleer of hij internet heeft."
                : "Open de app Mollie Tap to Pay, of tik op de melding van Mollie bovenin het scherm."}
            </p>
            <p className="mt-1">
              Nog steeds niets? Tik op <strong>Opnieuw sturen</strong>. De kassa breekt de oude betaling eerst af, zodat
              de klant nooit twee keer betaalt.
              {autoCancelS > 0 ? ` Over ${autoCancelS} s breekt de kassa hem anders zelf af.` : ""}
            </p>
          </div>
        )}
        {customerPaying && (
          <p className="mt-2 rounded-lg bg-sky-50 p-2 text-sm text-sky-950">
            De klant houdt de kaart of telefoon tegen {device === "terminal" ? "de terminal" : "deze telefoon"}. Wacht
            op de uitkomst; afbreken of opnieuw sturen kan nu niet.
          </p>
        )}
        {failed && pos?.status === "expired" && (
          <p className="mt-2 text-sm text-red-800">
            Het bedrag is niet op tijd betaald op {where}. Stuur het opnieuw, of kies een andere betaalmethode.
          </p>
        )}
        {(failed || paidProblem) && pos?.error && <p className="mt-2 text-sm text-red-800">{pos.error}</p>}
        {paidProblem && (
          <p className="mt-2 text-sm font-semibold text-red-800">
            De klant heeft betaald: laat niet opnieuw betalen. Geef de bestelling mee en meld dit bij de beheerder.
          </p>
        )}
      </div>

      {!pos && (
        <button
          type="button"
          onClick={onStart}
          disabled={busy}
          className={`${big} min-h-16 flex-1 bg-green-600 text-3xl text-white disabled:opacity-60`}
        >
          {busy ? "Versturen…" : device === "terminal" ? "Stuur naar de Tap-terminal" : "Stuur naar Tap to Pay"}
        </button>
      )}
      {notArriving && (
        <button
          type="button"
          onClick={onResend}
          disabled={busy}
          className={`${big} min-h-16 flex-1 bg-green-600 text-2xl text-white disabled:opacity-60`}
        >
          {busy ? "Bezig…" : "Opnieuw sturen"}
        </button>
      )}
      {customerPaying && (
        <div className={`${big} min-h-14 shrink-0 bg-muted text-xl text-muted-foreground`}>Even wachten…</div>
      )}
      {waiting && !customerPaying && (
        <button
          type="button"
          onClick={onCancelPayment}
          disabled={busy || phase === "sending"}
          className={`${big} min-h-12 shrink-0 bg-red-600 text-xl text-white disabled:opacity-60`}
        >
          {busy ? "Afbreken…" : queued ? "Uit de wachtrij (niet pinnen)" : "Betaling afbreken"}
        </button>
      )}
      {failed && (
        <button
          type="button"
          onClick={onRetry}
          disabled={cooldown > 0}
          className={`${big} min-h-16 flex-1 bg-green-600 text-2xl text-white disabled:opacity-60`}
        >
          {cooldown > 0
            ? `Even wachten… ${cooldown}`
            : device === "terminal"
              ? "Opnieuw naar de terminal"
              : "Opnieuw naar Tap to Pay"}
        </button>
      )}
      {paidProblem && (
        <button
          type="button"
          onClick={onDone}
          className={`${big} min-h-16 shrink-0 bg-primary text-xl text-primary-foreground`}
        >
          Volgende klant
        </button>
      )}
      {!waiting && !paidProblem && (
        <>
          <button type="button" onClick={onAbort} className={`${big} min-h-12 shrink-0 bg-red-600 text-xl text-white`}>
            Annuleren
          </button>
          <div className="grid shrink-0 grid-cols-2 gap-2">
            <button type="button" onClick={onOtherMethod} className={secondaryBtn}>
              Andere betaalmethode
            </button>
            <button type="button" onClick={onManual} className={secondaryBtn}>
              Kaart zonder koppeling
            </button>
          </div>
        </>
      )}
    </>
  );
}
