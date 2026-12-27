"use client";

import { useEffect, useMemo, useState } from "react";
import { simulateDemand, simulateLine, sumLines, type SimLineInput } from "@lions/core/forecast/simulation";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@lions/ui";

export interface SimProduct {
  id: string;
  label: string;
  listPriceCents: number;
  priceCents: number;
  costCents: number;
}
export interface SimDay {
  key: "DAY1" | "DAY2";
  label: string;
  lines: { productId: string; base: number; up: number }[];
}

interface LineState {
  base: string;
  up: string;
  sold: string;
}
interface State {
  prices: Record<string, { price: string; cost: string }>;
  fee: string;
  days: Record<string, Record<string, LineState>>;
}

const euro = (cents: number) =>
  (cents / 100).toLocaleString("nl-NL", { style: "currency", currency: "EUR", minimumFractionDigits: 2 });
const signed = (cents: number) => (cents > 0 ? "+" : cents < 0 ? "−" : "") + euro(Math.abs(cents));
const toCentsText = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
const parseCents = (text: string) => {
  const n = Number(text.replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
};
const num = (text: string) => {
  const n = Number(text.replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};
const pctText = (text: string) => text.replace(",", ".");
const tone = (cents: number) =>
  cents > 0 ? "text-emerald-700 dark:text-emerald-400" : cents < 0 ? "text-destructive" : "";

const UP_STEPS = ["0", "10", "20", "30", "40", "50", "60"];
const DEMAND_STEPS = ["-10", "0", "10", "20", "30", "40", "50", "60"];

function initialState(products: SimProduct[], days: SimDay[]): State {
  return {
    prices: Object.fromEntries(
      products.map((p) => [p.id, { price: toCentsText(p.priceCents), cost: toCentsText(p.costCents) }]),
    ),
    fee: "0",
    days: Object.fromEntries(
      days.map((d) => [
        d.key,
        Object.fromEntries(
          d.lines.map((l) => [l.productId, { base: String(l.base), up: String(l.up).replace(".", ","), sold: "100" }]),
        ),
      ]),
    ),
  };
}

export function Simulator({
  storageKey,
  products,
  days,
}: {
  storageKey: string;
  products: SimProduct[];
  days: SimDay[];
}) {
  const defaults = useMemo(() => initialState(products, days), [products, days]);
  const [state, setState] = useState<State>(defaults);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<State>;
        setState({
          prices: { ...defaults.prices, ...saved.prices },
          fee: saved.fee ?? defaults.fee,
          days: Object.fromEntries(
            Object.entries(defaults.days).map(([k, lines]) => [k, { ...lines, ...saved.days?.[k] }]),
          ),
        });
      }
    } catch {
      /* ongeldige opslag: standaardwaarden */
    }
    setLoaded(true);
  }, [storageKey, defaults]);

  useEffect(() => {
    if (loaded) window.localStorage.setItem(storageKey, JSON.stringify(state));
  }, [loaded, state, storageKey]);

  const setLine = (day: string, productId: string, patch: Partial<LineState>) =>
    setState((s) => ({
      ...s,
      days: { ...s.days, [day]: { ...s.days[day], [productId]: { ...s.days[day]![productId]!, ...patch } } },
    }));
  const setPrice = (productId: string, patch: Partial<{ price: string; cost: string }>) =>
    setState((s) => ({ ...s, prices: { ...s.prices, [productId]: { ...s.prices[productId]!, ...patch } } }));

  const inputOf = (day: string, productId: string, override?: Partial<LineState>): SimLineInput => {
    const line = { ...state.days[day]![productId]!, ...override };
    const price = state.prices[productId]!;
    return {
      base: num(line.base),
      upPercent: pctText(line.up),
      soldPercent: pctText(line.sold),
      priceCents: parseCents(price.price),
      costCents: parseCents(price.cost),
      feePercent: pctText(state.fee),
    };
  };

  const perDay = days.map((d) => {
    const lines = d.lines.map((l) => {
      const input = inputOf(d.key, l.productId);
      return { productId: l.productId, input, result: simulateLine(input) };
    });
    return { day: d, lines, totals: sumLines(lines) };
  });
  const all = sumLines(perDay.flatMap((d) => d.lines));

  // Risicotabel: alle producten en beide dagen dezelfde verhoging en dezelfde vraag t.o.v. de basis.
  const matrix = UP_STEPS.map((up) =>
    DEMAND_STEPS.map((demand) =>
      days
        .flatMap((d) => d.lines.map((l) => ({ d, l })))
        .reduce((sum, { d, l }) => {
          const { soldPercent: _sold, ...rest } = inputOf(d.key, l.productId);
          return sum + simulateDemand({ ...rest, upPercent: up, demandPercent: demand }).extraResultCents;
        }, 0),
    ),
  );

  const label = (id: string) => products.find((p) => p.id === id)?.label ?? id;
  const breakEven = (id: string) => {
    const price = parseCents(state.prices[id]!.price) * (1 - num(state.fee) / 100);
    return price > 0 ? Math.round((parseCents(state.prices[id]!.cost) / price) * 1000) / 10 : null;
  };

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Prijzen</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Product</th>
                  <th className="py-2 pr-3 font-medium">Gem. verkoopprijs per stuk</th>
                  <th className="py-2 pr-3 font-medium">Inkoopprijs per stuk</th>
                  <th className="py-2 pr-3 font-medium">Marge</th>
                  <th className="py-2 font-medium">Quitte bij</th>
                </tr>
              </thead>
              <tbody>
                {products.map((p) => {
                  const margin = parseCents(state.prices[p.id]!.price) - parseCents(state.prices[p.id]!.cost);
                  const be = breakEven(p.id);
                  return (
                    <tr key={p.id} className="border-b last:border-0">
                      <td className="py-2 pr-3 font-medium">{p.label}</td>
                      <td className="py-2 pr-3">
                        <EuroInput value={state.prices[p.id]!.price} onChange={(v) => setPrice(p.id, { price: v })} />
                        <span className="mt-1 block text-xs text-muted-foreground">
                          los {euro(p.listPriceCents)}; standaard het gemiddelde met staffelkorting
                        </span>
                      </td>
                      <td className="py-2 pr-3">
                        <EuroInput value={state.prices[p.id]!.cost} onChange={(v) => setPrice(p.id, { cost: v })} />
                      </td>
                      <td className="py-2 pr-3 tabular-nums">{euro(margin)}</td>
                      <td className="py-2 tabular-nums">
                        {be === null ? "—" : `${be.toLocaleString("nl-NL")}% van de extra stuks verkopen`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor="sim-fee">Transactiekosten (% van de omzet)</Label>
              <Input
                id="sim-fee"
                inputMode="decimal"
                value={state.fee}
                onChange={(e) => setState((s) => ({ ...s, fee: e.target.value }))}
                className="w-28"
              />
            </div>
            <p className="max-w-xl text-xs text-muted-foreground">
              &quot;Quitte bij&quot;: welk deel van de extra ingekochte stuks je minimaal moet verkopen om geen geld te
              verliezen (inkoopprijs ÷ verkoopprijs). Verkoop je minder, dan kost de verhoging geld.
            </p>
          </div>
        </CardContent>
      </Card>

      {perDay.map(({ day, lines, totals }) => (
        <Card key={day.key}>
          <CardHeader>
            <CardTitle className="text-base">Kraam {day.label}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b text-left text-xs text-muted-foreground">
                    <th className="py-2 pr-2 font-medium">Product</th>
                    <th className="py-2 pr-2 font-medium">Basis (stuks)</th>
                    <th className="py-2 pr-2 font-medium">Inkoop verhogen</th>
                    <th className="py-2 pr-2 font-medium">Verkocht</th>
                    <th className="py-2 pr-2 text-right font-medium">Inkoop</th>
                    <th className="py-2 pr-2 text-right font-medium">Stuks verkocht</th>
                    <th className="py-2 pr-2 text-right font-medium">Over</th>
                    <th className="py-2 text-right font-medium">Extra resultaat</th>
                  </tr>
                </thead>
                <tbody>
                  {lines.map(({ productId, result }) => {
                    const line = state.days[day.key]![productId]!;
                    return (
                      <tr key={productId} className="border-b last:border-0">
                        <td className="py-2 pr-2 font-medium">{label(productId)}</td>
                        <td className="py-2 pr-2">
                          <Input
                            inputMode="numeric"
                            value={line.base}
                            onChange={(e) => setLine(day.key, productId, { base: e.target.value })}
                            className="w-[4.5rem]"
                          />
                        </td>
                        <td className="py-2 pr-2">
                          <PercentInput value={line.up} onChange={(v) => setLine(day.key, productId, { up: v })} />
                        </td>
                        <td className="py-2 pr-2">
                          <PercentInput value={line.sold} onChange={(v) => setLine(day.key, productId, { sold: v })} />
                        </td>
                        <td className="whitespace-nowrap py-2 pr-2 text-right tabular-nums">
                          {result.purchase}
                          <span className="block text-xs text-muted-foreground">+{result.extraPurchase} extra</span>
                        </td>
                        <td className="whitespace-nowrap py-2 pr-2 text-right tabular-nums">
                          {result.sold}
                          <span className="block text-xs text-muted-foreground">+{result.extraSold} extra</span>
                        </td>
                        <td className="whitespace-nowrap py-2 pr-2 text-right tabular-nums">
                          {result.unsold}
                          {result.unsold > 0 && (
                            <span className="block text-xs text-muted-foreground">
                              {euro(result.unsoldCostCents)} inkoop
                            </span>
                          )}
                        </td>
                        <td className="whitespace-nowrap py-2 text-right tabular-nums">
                          <span className={`font-semibold ${tone(result.extraResultCents)}`}>
                            {signed(result.extraResultCents)}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {euro(result.extraRevenueCents - result.extraFeeCents)} − {euro(result.extraCostCents)}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="border-t-2 font-semibold">
                    <td className="py-2 pr-2" colSpan={4}>
                      Totaal {day.label}
                    </td>
                    <td className="whitespace-nowrap py-2 pr-2 text-right tabular-nums">+{totals.extraPurchase}</td>
                    <td className="whitespace-nowrap py-2 pr-2 text-right tabular-nums">+{totals.extraSold}</td>
                    <td className="whitespace-nowrap py-2 pr-2 text-right tabular-nums">{totals.unsold}</td>
                    <td className="whitespace-nowrap py-2 text-right tabular-nums">
                      <span className={tone(totals.extraResultCents)}>{signed(totals.extraResultCents)}</span>
                      <span className="block text-xs font-normal text-muted-foreground">
                        {euro(totals.extraRevenueCents - totals.extraFeeCents)} − {euro(totals.extraCostCents)}
                      </span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              &quot;Verkocht&quot; = welk deel van de totale inkoop (basis + verhoging) uiteindelijk verkocht wordt.
              Extra resultaat = extra opbrengst − extra inkoopkosten (klein eronder). Extra opbrengst telt alleen wat
              boven de basis verkocht wordt; verkoop je minder dan de basis, dan is alle extra inkoop verlies.
            </p>
          </CardContent>
        </Card>
      ))}

      <Card className="border-primary/40">
        <CardHeader>
          <CardTitle className="text-base">
            Resultaat van de verhoging ({days.map((d) => d.label).join(" + ")})
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Tile
              label="Extra ingekocht"
              value={`${all.extraPurchase} stuks`}
              sub={`${euro(all.extraCostCents)} inkoop`}
            />
            <Tile
              label="Extra opbrengst"
              value={euro(all.extraRevenueCents - all.extraFeeCents)}
              sub={`${all.extraSold} stuks extra verkocht`}
            />
            <Tile
              label="Over (niet verkocht)"
              value={`${all.unsold} stuks`}
              sub={`${euro(all.unsoldCostCents)} inkoopwaarde`}
            />
            <Tile
              label="Extra resultaat"
              value={signed(all.extraResultCents)}
              valueClass={tone(all.extraResultCents)}
              sub="extra opbrengst − extra kosten"
              strong
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-md border p-3 text-sm">
              <div className="text-xs text-muted-foreground">Slechtste geval: niets van de extra stuks verkocht</div>
              <div className="text-lg font-semibold text-destructive tabular-nums">{signed(all.worstCaseCents)}</div>
            </div>
            <div className="rounded-md border p-3 text-sm">
              <div className="text-xs text-muted-foreground">Beste geval: alle extra stuks verkocht</div>
              <div className="text-lg font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {signed(all.bestCaseCents)}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Risicotabel</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2">
          <p className="text-sm text-muted-foreground">
            Extra resultaat van beide dagen samen, met voor alle producten dezelfde verhoging (rij) en dezelfde vraag
            ten opzichte van de basis (kolom). Verkocht = de vraag, maar nooit meer dan je hebt ingekocht. Gebruikt de
            basis en prijzen hierboven.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] whitespace-nowrap text-sm tabular-nums">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2 pr-3 text-left font-medium">Inkoop ↓ / vraag →</th>
                  {DEMAND_STEPS.map((d) => (
                    <th key={d} className="py-2 pr-3 text-right font-medium">
                      {Number(d) > 0 ? `+${d}` : d}%
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.map((row, i) => (
                  <tr key={UP_STEPS[i]} className="border-b last:border-0">
                    <td className="py-2 pr-3 font-medium">+{UP_STEPS[i]}%</td>
                    {row.map((cents, j) => (
                      <td key={j} className={`py-2 pr-3 text-right ${tone(cents)}`}>
                        {cents === 0 ? "—" : signed(cents)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            window.localStorage.removeItem(storageKey);
            setState(defaults);
          }}
        >
          Terug naar de standaardwaarden
        </Button>
      </div>
    </div>
  );
}

function Tile({
  label,
  value,
  sub,
  valueClass = "",
  strong = false,
}: {
  label: string;
  value: string;
  sub?: string;
  valueClass?: string;
  strong?: boolean;
}) {
  return (
    <div className={`rounded-md border p-3 ${strong ? "bg-muted/40" : ""}`}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`text-xl font-semibold tabular-nums ${valueClass}`}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </div>
  );
}

function PercentInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <Input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className="w-14" />
      <span className="text-muted-foreground">%</span>
    </div>
  );
}

function EuroInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <span className="text-muted-foreground">€</span>
      <Input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className="w-24" />
    </div>
  );
}
