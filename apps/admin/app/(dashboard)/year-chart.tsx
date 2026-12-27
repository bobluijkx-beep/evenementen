"use client";

import { useMemo, useRef, useState } from "react";
import {
  cumulativeSeries,
  type Channel,
  type Metric,
  type Series,
  type YearTimeline,
} from "@lions/core/forecast/timeline";
import { Card, CardContent, CardHeader, CardTitle } from "@lions/ui";

const METRICS: { key: Metric; label: string }[] = [
  { key: "revenue", label: "Omzet" },
  { key: "result", label: "Resultaat" },
  { key: "units", label: "Aantallen" },
];
const CHANNELS: { key: Channel; label: string }[] = [
  { key: "web", label: "Online" },
  { key: "stall", label: "Kraam" },
  { key: "total", label: "Totaal" },
];

/** Kleur hoort bij het jaar (niet bij de volgorde), zodat een jaar elk seizoen dezelfde kleur houdt. */
const colorOf = (year: number) => `var(--pie-${(year % 3) + 1})`;

const W = 760;
const H = 300;
const PAD = { left: 64, right: 16, top: 12, bottom: 32 };
const DAY = 86_400_000;

function niceStep(max: number): number {
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  return [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? pow * 10;
}

/** Opgetelde stand op tijdstip t (0 vóór de eerste verkoop); null na `limit` (dit jaar: na nu). */
function valueAt(s: Series, t: number, limit?: number): number | null {
  if (limit !== undefined && t > limit) return null;
  let v = 0;
  for (const p of s.points) {
    if (p.t > t) break;
    v = p.v;
  }
  return v;
}

export function YearChart({
  current,
  previous,
  endAt,
  now,
}: {
  current: YearTimeline;
  previous: YearTimeline[];
  /** Einde van de x-as (sluiting kraam dag 2, dit jaar). */
  endAt: string;
  now: string;
}) {
  const [metric, setMetric] = useState<Metric>("revenue");
  const [channel, setChannel] = useState<Channel>("web");
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const fmt = (v: number) =>
    metric === "units"
      ? `${Math.round(v).toLocaleString("nl-NL")} st.`
      : `${v < 0 ? "−" : ""}€ ${Math.round(Math.abs(v) / 100).toLocaleString("nl-NL")}`;

  const limitOf = (s: Series) => (s.year === current.year ? Math.min(Date.parse(now), Date.parse(endAt)) : undefined);
  const { series, missing, x0, x1, yMax, step } = useMemo(() => {
    const align = new Date(current.closeAt);
    const end = Date.parse(endAt) + 3_600_000;
    const nowMs = Date.parse(now);
    const all = [current, ...previous];
    const series: Series[] = [];
    const missing: number[] = [];
    for (const t of all) {
      const s = cumulativeSeries(t, metric, channel, align, new Date(t === current ? Math.min(nowMs, end) : end));
      if (s && s.points.length > 0) series.push(s);
      else missing.push(t.year);
    }
    const firstT = Math.min(...series.map((s) => s.points[0]!.t), end - 14 * DAY);
    // Begin op de eerste dag met verkoop (afgerond op middernacht), maar niet eerder dan 45 dagen voor het eind.
    const x0 = Math.max(Math.floor(firstT / DAY) * DAY, end - 45 * DAY);
    const yMaxRaw = Math.max(1, ...series.flatMap((s) => s.points.map((p) => p.v)));
    const step = niceStep(yMaxRaw);
    return { series, missing, x0, x1: end, yMax: Math.ceil(yMaxRaw / step) * step, step };
  }, [current, previous, metric, channel, endAt, now]);

  const sx = (t: number) => PAD.left + ((t - x0) / (x1 - x0)) * (W - PAD.left - PAD.right);
  const sy = (v: number) => PAD.top + (1 - v / yMax) * (H - PAD.top - PAD.bottom);

  const path = (s: Series) => {
    let d = "";
    let prevV = 0;
    let started = false;
    for (const p of s.points) {
      if (p.t < x0) {
        prevV = p.v;
        continue;
      }
      if (!started) {
        d += `M${sx(x0)},${sy(prevV)}`;
        started = true;
      }
      d += `H${sx(p.t)}V${sy(p.v)}`;
      prevV = p.v;
    }
    const last = s.points.at(-1)!;
    if (!started) d = `M${sx(x0)},${sy(prevV)}`;
    d += `H${sx(Math.min(Math.max(last.t, x0), x1))}`;
    return d;
  };

  const yTicks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);
  const days = Math.round((x1 - x0) / DAY);
  const every = days > 30 ? 7 : days > 14 ? 3 : 1;
  const xTicks: number[] = [];
  for (let t = Math.ceil(x0 / DAY) * DAY; t <= x1; t += every * DAY) xTicks.push(t);
  const dayLabel = (t: number) =>
    new Date(t).toLocaleDateString("nl-NL", { timeZone: "Europe/Amsterdam", day: "2-digit", month: "2-digit" });
  const timeLabel = (t: number) =>
    new Date(t).toLocaleString("nl-NL", {
      timeZone: "Europe/Amsterdam",
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current!.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    if (x < PAD.left || x > W - PAD.right) return setHover(null);
    setHover(x0 + ((x - PAD.left) / (W - PAD.left - PAD.right)) * (x1 - x0));
  };

  const closeX = sx(Date.parse(current.closeAt));
  const notes: string[] = [];
  if (series.some((s) => s.estimated))
    notes.push(
      "Gestreept = geschat: stuks en inkoop van vorige jaren naar rato van de omzet (Mollie geeft alleen bedragen).",
    );
  if (series.some((s) => s.partial)) notes.push("Kraam vorige jaren: alleen pinbetalingen; contant ontbreekt.");
  if (missing.length > 0) notes.push(`Geen gegevens voor ${missing.join(", ")} bij deze keuze.`);
  if (metric === "result") notes.push("Resultaat = omzet − inkoopwaarde (zonder transactie- en vaste kosten).");

  return (
    <Card className="pie-root">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle>Verloop per jaar (opgeteld)</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Toggle options={METRICS} value={metric} onChange={setMetric} />
          <Toggle options={CHANNELS} value={channel} onChange={setChannel} />
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-4 text-xs">
          {series.map((s) => (
            <span key={s.year} className="flex items-center gap-1.5">
              <svg width="22" height="8" aria-hidden>
                <line
                  x1="0"
                  y1="4"
                  x2="22"
                  y2="4"
                  stroke={colorOf(s.year)}
                  strokeWidth="2"
                  strokeDasharray={s.estimated || s.partial ? "4 3" : undefined}
                />
              </svg>
              <span className="font-medium">{s.year}</span>
              <span className="text-muted-foreground">{s.year === current.year ? "dit jaar" : s.source}</span>
            </span>
          ))}
        </div>
        <div className="relative">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            className="h-auto w-full touch-none select-none"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
            role="img"
            aria-label={`Opgetelde ${METRICS.find((m) => m.key === metric)!.label.toLowerCase()} per jaar`}
          >
            {yTicks.map((v) => (
              <g key={v}>
                <line x1={PAD.left} x2={W - PAD.right} y1={sy(v)} y2={sy(v)} stroke="var(--border)" strokeWidth="1" />
                <text x={PAD.left - 8} y={sy(v) + 4} textAnchor="end" fontSize="11" fill="var(--muted-foreground)">
                  {fmt(v)}
                </text>
              </g>
            ))}
            {xTicks.map((t) => (
              <text key={t} x={sx(t)} y={H - 10} textAnchor="middle" fontSize="11" fill="var(--muted-foreground)">
                {dayLabel(t)}
              </text>
            ))}
            {closeX >= PAD.left && closeX <= W - PAD.right && (
              <g>
                <line
                  x1={closeX}
                  x2={closeX}
                  y1={PAD.top}
                  y2={H - PAD.bottom}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="2 3"
                />
                <text x={closeX - 4} y={PAD.top + 10} textAnchor="end" fontSize="10" fill="var(--muted-foreground)">
                  webshop dicht
                </text>
              </g>
            )}
            {series.map((s) => (
              <path
                key={s.year}
                d={path(s)}
                fill="none"
                stroke={colorOf(s.year)}
                strokeWidth={s.year === current.year ? 2.5 : 2}
                strokeLinejoin="round"
                strokeDasharray={s.estimated || s.partial ? "5 4" : undefined}
              />
            ))}
            {hover !== null && (
              <line
                x1={sx(hover)}
                x2={sx(hover)}
                y1={PAD.top}
                y2={H - PAD.bottom}
                stroke="var(--foreground)"
                strokeOpacity="0.3"
              />
            )}
            {hover !== null &&
              series.map((s) => {
                const v = valueAt(s, hover, limitOf(s));
                return v === null ? null : (
                  <circle
                    key={s.year}
                    cx={sx(hover)}
                    cy={sy(v)}
                    r="4"
                    fill={colorOf(s.year)}
                    stroke="var(--card)"
                    strokeWidth="2"
                  />
                );
              })}
          </svg>
          {hover !== null && (
            <div
              className="pointer-events-none absolute top-2 rounded-md border bg-popover px-3 py-2 text-xs shadow-sm"
              style={{
                left: `${(sx(hover) / W) * 100}%`,
                transform: sx(hover) > W / 2 ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
              }}
            >
              <div className="mb-1 font-medium">{timeLabel(hover)}</div>
              {series.map((s) => {
                const v = valueAt(s, hover, limitOf(s));
                return (
                  <div key={s.year} className="flex items-center justify-between gap-4 tabular-nums">
                    <span className="flex items-center gap-1.5">
                      <span className="inline-block h-2 w-2 rounded-full" style={{ background: colorOf(s.year) }} />
                      {s.year}
                    </span>
                    <span>{v === null ? "—" : `${s.estimated ? "± " : ""}${fmt(v)}`}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Vorige jaren zijn verschoven zodat de sluiting van de webshop op dezelfde dag en hetzelfde uur valt als dit
          jaar. {notes.join(" ")}
        </p>
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">Als tabel</summary>
          <table className="mt-2 w-full max-w-md tabular-nums">
            <thead>
              <tr className="border-b text-left text-muted-foreground">
                <th className="py-1 font-medium">Jaar</th>
                <th className="py-1 text-right font-medium">Eindstand</th>
                <th className="py-1 text-right font-medium">Bij sluiting webshop</th>
              </tr>
            </thead>
            <tbody>
              {series.map((s) => (
                <tr key={s.year} className="border-b last:border-0">
                  <td className="py-1">{s.year}</td>
                  <td className="py-1 text-right">
                    {s.estimated ? "± " : ""}
                    {fmt(s.points.at(-1)!.v)}
                  </td>
                  <td className="py-1 text-right">
                    {(() => {
                      const v = valueAt(s, Date.parse(current.closeAt), limitOf(s));
                      return v === null ? "—" : `${s.estimated ? "± " : ""}${fmt(v)}`;
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </CardContent>
    </Card>
  );
}

function Toggle<K extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: K; label: string }[];
  value: K;
  onChange: (k: K) => void;
}) {
  return (
    <div className="inline-flex rounded-full border p-0.5 text-xs">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          onClick={() => onChange(o.key)}
          aria-pressed={value === o.key}
          className={`rounded-full px-3 py-1 ${value === o.key ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
