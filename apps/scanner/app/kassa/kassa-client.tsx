"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { openDB, type IDBPDatabase } from "idb";
import { priceCart } from "@lions/core/pricing/cart";
import type { TierGroupConfig } from "@lions/core/pricing/tiers";

/* Kassa voor de kraam, in vier schermen: 1. producten, 2. aantal, 3. betaalmethode, 4. bevestigen.
 * Pas bij "Betaling gelukt" wordt de verkoop vastgelegd. Zonder internet blijft de verkoop op het
 * apparaat bewaard (IndexedDB) en gaat hij vanzelf door zodra er weer verbinding is. */

interface KassaProduct {
  id: string;
  name: string;
  priceCents: number;
  imageUrl: string | null;
  tierGroupId: string | null;
}

interface QueuedSale {
  clientId: string;
  method: "CASH" | "CARD";
  soldAt: string;
  items: { productId: string; quantity: number }[];
}

type Screen = "products" | "qty" | "pay" | "confirm";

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

const big =
  "flex items-center justify-center rounded-2xl text-2xl font-bold shadow-sm active:scale-[0.98] disabled:opacity-40 select-none";

export function KassaClient({
  staffName,
  eventName,
  products,
  tierGroups,
}: {
  staffName: string;
  eventName: string;
  products: KassaProduct[];
  tierGroups: TierGroupConfig[];
}) {
  const [screen, setScreen] = useState<Screen>("products");
  const [basket, setBasket] = useState<Record<string, number>>({});
  const [current, setCurrent] = useState<string | null>(null);
  const [method, setMethod] = useState<"CASH" | "CARD" | null>(null);
  const [pending, setPending] = useState(0);
  const [lastSale, setLastSale] = useState<{ clientId: string; totalCents: number; at: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);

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

  function reset() {
    setBasket({});
    setCurrent(null);
    setMethod(null);
    setScreen("products");
  }

  async function paymentDone() {
    if (!method || items.length === 0) return;
    const sale: QueuedSale = { clientId: newId(), method, soldAt: new Date().toISOString(), items };
    const d = await db();
    await d.put("sales", sale);
    setLastSale({ clientId: sale.clientId, totalCents: cart.totalCents, at: Date.now() });
    setMessage(`Verkoop geregistreerd: ${euro(cart.totalCents)} ${method === "CASH" ? "contant" : "per kaart"}`);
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

  const qty = current ? (basket[current] ?? 0) : 0;
  const setQty = (value: number) =>
    current && setBasket((b) => ({ ...b, [current]: Math.max(0, Math.min(999, value)) }));
  const summary = cart.lines.map((l) => `${l.quantity}× ${byId.get(l.productId)?.name ?? "?"}`).join(" · ");

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col gap-4 p-4">
      <div className="flex items-center justify-between gap-2 text-sm">
        <Link href="/" className="rounded-lg border border-border px-3 py-1.5 font-medium">
          ← Start
        </Link>
        <div className="text-right">
          <p className="font-semibold">{staffName}</p>
          <p className="text-xs text-muted-foreground">{eventName}</p>
        </div>
      </div>
      {pending > 0 && (
        <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-900">
          {pending} verkoop{pending === 1 ? "" : "en"} wacht{pending === 1 ? "" : "en"} op internet — wordt vanzelf
          verstuurd.
        </p>
      )}

      {/* Mandje: altijd zichtbaar zolang er iets in zit. */}
      {items.length > 0 && screen !== "confirm" && (
        <div className="rounded-2xl border border-border bg-card p-3">
          <p className="text-sm">{summary}</p>
          <p className="mt-1 text-2xl font-bold">{euro(cart.totalCents)}</p>
        </div>
      )}

      {screen === "products" && (
        <>
          {message && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-green-100 px-3 py-2 text-sm text-green-900">
              <span>{message}</span>
              {lastSale && Date.now() - lastSale.at < 15 * 60 * 1000 && (
                <button
                  type="button"
                  onClick={undoLast}
                  className="shrink-0 rounded-lg border border-green-700 px-2 py-1 font-medium"
                >
                  Ongedaan maken
                </button>
              )}
            </div>
          )}
          <div className="grid flex-1 grid-cols-1 gap-3">
            {products.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setCurrent(p.id);
                  setMessage(null);
                  setScreen("qty");
                }}
                className={`${big} min-h-24 justify-between gap-3 bg-primary px-5 text-left text-primary-foreground`}
              >
                <span>{p.name}</span>
                <span className="text-base font-semibold opacity-90">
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
          </div>
          {items.length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={reset}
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
          <div className="text-center">
            <p className="text-xl font-semibold">{byId.get(current)?.name}</p>
            <p className="text-8xl font-bold tabular-nums">{qty}</p>
          </div>
          <div className="grid grid-cols-2 gap-3">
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
              disabled={items.length === 0}
              className={`${big} min-h-20 bg-green-600 text-white`}
            >
              Afrekenen
            </button>
          </div>
        </>
      )}

      {screen === "pay" && (
        <>
          <p className="text-center text-lg font-semibold">Hoe wordt er betaald?</p>
          <div className="grid flex-1 grid-cols-1 gap-3">
            <button
              type="button"
              onClick={() => {
                setMethod("CASH");
                setScreen("confirm");
              }}
              className={`${big} min-h-28 bg-emerald-600 text-3xl text-white`}
            >
              Contant
            </button>
            <button
              type="button"
              onClick={() => {
                setMethod("CARD");
                setScreen("confirm");
              }}
              className={`${big} min-h-28 bg-sky-600 text-3xl text-white`}
            >
              Kaart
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

      {screen === "confirm" && method && (
        <>
          {/* Opvallende opdracht in hetzelfde formaat als de knoppen eronder, geel met zwarte letters. */}
          <div className={`${big} min-h-20 bg-yellow-400 px-4 text-center text-2xl text-black shadow-md`}>
            {method === "CASH" ? "Ontvang contant" : "Laat betalen met de kaartlezer"}
          </div>
          <div className="rounded-2xl border border-border bg-card p-5 text-center">
            <p className="my-2 text-6xl font-bold tabular-nums">{euro(cart.totalCents)}</p>
            <p className="text-sm text-muted-foreground">{summary}</p>
          </div>
          <button type="button" onClick={paymentDone} className={`${big} min-h-28 bg-green-600 text-3xl text-white`}>
            Betaling gelukt
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Verkoop annuleren? Er wordt niets geregistreerd.")) reset();
            }}
            className={`${big} min-h-16 bg-red-600 text-xl text-white`}
          >
            Annuleren
          </button>
          <button type="button" onClick={() => setScreen("pay")} className="text-sm text-muted-foreground underline">
            Andere betaalmethode
          </button>
        </>
      )}
    </main>
  );
}
