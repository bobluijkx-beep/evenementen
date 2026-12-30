"use client";

import { useState, type ReactNode } from "react";
import type { PieSlice } from "./pie-data";

/* Cirkeldiagrammen (donut) voor het dashboard. Kleuren: vaste volgorde uit het gevalideerde palet (eerste drie
 * plekken: blauw, oranje, groenblauw — ook voor kleurenblinden te onderscheiden). De legenda naast de cirkel geeft
 * per punt de naam, het aantal/bedrag en het percentage, dus de kleur is nooit de enige drager van informatie. */

const SERIES = ["var(--pie-1)", "var(--pie-2)", "var(--pie-3)"];

function arcPath(cx: number, cy: number, r: number, inner: number, start: number, end: number): string {
  // Hele cirkel: twee halve bogen (een boog van 360° tekent SVG niet).
  if (end - start >= Math.PI * 2 - 1e-6) {
    return [
      `M ${cx + r} ${cy}`,
      `A ${r} ${r} 0 1 1 ${cx - r} ${cy}`,
      `A ${r} ${r} 0 1 1 ${cx + r} ${cy}`,
      `M ${cx + inner} ${cy}`,
      `A ${inner} ${inner} 0 1 0 ${cx - inner} ${cy}`,
      `A ${inner} ${inner} 0 1 0 ${cx + inner} ${cy}`,
      "Z",
    ].join(" ");
  }
  const p = (radius: number, angle: number) => `${cx + radius * Math.sin(angle)} ${cy - radius * Math.cos(angle)}`;
  const large = end - start > Math.PI ? 1 : 0;
  return [
    `M ${p(r, start)}`,
    `A ${r} ${r} 0 ${large} 1 ${p(r, end)}`,
    `L ${p(inner, end)}`,
    `A ${inner} ${inner} 0 ${large} 0 ${p(inner, start)}`,
    "Z",
  ].join(" ");
}

const pct = (value: number, total: number) =>
  total > 0 ? `${String(Math.round((value / total) * 1000) / 10).replace(".", ",")}%` : "0%";

export function PieChart({
  title,
  slices,
  centerLabel,
  toolbar,
}: {
  title: string;
  slices: PieSlice[];
  centerLabel?: string;
  /** Optioneel: knoppen naast de titel (bv. een filter). */
  toolbar?: ReactNode;
}) {
  const [active, setActive] = useState<number | null>(null);
  // Kleur hoort bij het punt (vaste plek in de lijst), ook als een punt (nog) nul is; de legenda toont ook de nullen.
  const shown = slices.map((s, i) => ({ ...s, i })).filter((s) => s.value > 0);
  const total = shown.reduce((sum, s) => sum + s.value, 0);
  const size = 168;
  const c = size / 2;
  const r = 78;
  const inner = 48;

  let angle = 0;
  const arcs = shown.map((s) => {
    const start = angle;
    angle += (s.value / total) * Math.PI * 2;
    return { ...s, d: arcPath(c, c, r, inner, start, angle) };
  });
  const focus = active === null ? null : (slices[active] ?? null);

  return (
    <div className="pie-root flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 text-card-foreground">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {toolbar}
      </div>
      {total === 0 ? (
        <p className="text-sm text-muted-foreground">Nog geen verkopen.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-5">
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            role="img"
            aria-label={`${title}: ${shown.map((s) => `${s.label} ${pct(s.value, total)}`).join(", ")}`}
            className="shrink-0"
          >
            {arcs.map((a) => (
              <path
                key={a.label}
                d={a.d}
                fill={SERIES[a.i % SERIES.length]}
                fillRule="evenodd"
                // 2px rand in de kaartkleur: zichtbare scheiding tussen de punten.
                stroke="var(--card)"
                strokeWidth={2}
                opacity={active === null || active === a.i ? 1 : 0.35}
                onMouseEnter={() => setActive(a.i)}
                onMouseLeave={() => setActive(null)}
                className="cursor-default transition-opacity"
              >
                <title>{`${a.label}: ${a.display} (${pct(a.value, total)})`}</title>
              </path>
            ))}
            <text
              x={c}
              y={c - 4}
              textAnchor="middle"
              className="fill-foreground text-[15px] font-semibold tabular-nums"
            >
              {focus ? pct(focus.value, total) : (centerLabel ?? "")}
            </text>
            <text x={c} y={c + 14} textAnchor="middle" className="fill-muted-foreground text-[11px]">
              {focus ? focus.label : "totaal"}
            </text>
          </svg>
          <ul className="flex min-w-40 flex-1 flex-col gap-2 text-sm">
            {slices.map((s, i) => (
              <li
                key={s.label}
                className={`flex items-center gap-2 rounded-md px-1.5 py-1 ${active === i ? "bg-muted" : ""}`}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
              >
                <span
                  aria-hidden
                  className="size-3 shrink-0 rounded-sm"
                  style={{ background: SERIES[i % SERIES.length] }}
                />
                <span className="flex-1">{s.label}</span>
                <span className="text-muted-foreground tabular-nums">{s.display}</span>
                <span className="w-12 text-right font-semibold tabular-nums">{pct(s.value, total)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export interface PieView {
  key: string;
  label: string;
  slices: PieSlice[];
  centerLabel?: string;
}

/** Cirkel met een keuze tussen weergaven (bv. online / kraam / totaal). De punten staan in elke weergave in
 * dezelfde volgorde, zodat een product zijn kleur houdt als je wisselt. */
export function PieChartViews({ title, views, initial }: { title: string; views: PieView[]; initial?: string }) {
  const [key, setKey] = useState(initial ?? views[0]?.key);
  const view = views.find((v) => v.key === key) ?? views[0];
  if (!view) return null;
  return (
    <PieChart
      title={title}
      slices={view.slices}
      centerLabel={view.centerLabel}
      toolbar={
        <div role="group" aria-label="Weergave" className="flex rounded-md border border-border p-0.5 text-xs">
          {views.map((v) => (
            <button
              key={v.key}
              type="button"
              aria-pressed={v.key === view.key}
              onClick={() => setKey(v.key)}
              className={`rounded px-2 py-0.5 ${
                v.key === view.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"
              }`}
            >
              {v.label}
            </button>
          ))}
        </div>
      }
    />
  );
}
