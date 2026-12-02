"use client";

import { useMemo, useState } from "react";
import {
  Button,
  Card,
  CardContent,
  Label,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@lions/ui";

/** Eén regel ruwe verkoopdata (al per datum/uur/kanaal/verkoper/product samengeteld op de server). */
export interface AnalysisRow {
  date: string; // jjjj-mm-dd (Nederlandse tijd)
  hour: number; // 0-23
  channel: string; // Website, Kraam contant, Kraam kaart
  seller: string;
  product: string;
  quantity: number;
  cents: number;
}

/** Regel met daarbij "Website" of "Kraam" (kraam contant + kaart samen). */
type Row = AnalysisRow & { sector: string };

type Dim = "date" | "hour" | "sector" | "channel" | "seller" | "product";
const DIMS: { key: Dim; label: string }[] = [
  { key: "date", label: "Datum" },
  { key: "hour", label: "Uur" },
  { key: "sector", label: "Website of kraam" },
  { key: "channel", label: "Verkoopmethode" },
  { key: "seller", label: "Verkoper" },
  { key: "product", label: "Product" },
];

const euro = (c: number) => `€${(c / 100).toFixed(2).replace(".", ",")}`;
const fmtDate = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("nl-NL", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
const fmtHour = (h: number) => `${String(h).padStart(2, "0")}:00–${String((h + 1) % 24).padStart(2, "0")}:00`;

function cell(row: Row, dim: Dim): string {
  if (dim === "date") return fmtDate(row.date);
  if (dim === "hour") return fmtHour(row.hour);
  return row[dim];
}

/** Uitklapbare verkoopanalyse onderaan het dashboard: zelf kiezen waarop gegroepeerd en gefilterd
 * wordt (datum, uur, verkoopmethode, verkoper, product) en exporteren naar Excel (CSV met
 * puntkomma's en komma als decimaalteken, zoals Nederlandse Excel verwacht). */
export function SalesAnalysis({ rows, eventName }: { rows: AnalysisRow[]; eventName: string }) {
  const [open, setOpen] = useState(false);
  const [groupBy, setGroupBy] = useState<Dim[]>(["date", "channel", "product"]);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [channel, setChannel] = useState("");
  const [seller, setSeller] = useState("");
  const [product, setProduct] = useState("");

  // Website tegenover kraam (contant + kaart samen), als extra groepering en filter.
  const all = useMemo<Row[]>(
    () => rows.map((r) => ({ ...r, sector: r.channel.startsWith("Kraam") ? "Kraam" : "Website" })),
    [rows],
  );

  const options = useMemo(() => {
    const uniq = (f: (r: AnalysisRow) => string) => [...new Set(rows.map(f))].sort((a, b) => a.localeCompare(b, "nl"));
    return {
      dates: uniq((r) => r.date),
      channels: uniq((r) => r.channel),
      sellers: uniq((r) => r.seller),
      products: uniq((r) => r.product),
    };
  }, [rows]);

  const result = useMemo(() => {
    const filtered = all.filter(
      (r) =>
        (!from || r.date >= from) &&
        (!to || r.date <= to) &&
        (!channel || (channel === "__kraam" ? r.sector === "Kraam" : r.channel === channel)) &&
        (!seller || r.seller === seller) &&
        (!product || r.product === product),
    );
    const dims = DIMS.filter((d) => groupBy.includes(d.key)).map((d) => d.key);
    const map = new Map<string, { sample: Row; quantity: number; cents: number }>();
    for (const r of filtered) {
      const key = dims.map((d) => String(r[d])).join("|");
      const entry = map.get(key) ?? { sample: r, quantity: 0, cents: 0 };
      entry.quantity += r.quantity;
      entry.cents += r.cents;
      map.set(key, entry);
    }
    const list = [...map.values()].sort((a, b) => {
      for (const d of dims) {
        const av = a.sample[d];
        const bv = b.sample[d];
        if (av !== bv)
          return typeof av === "number" ? (av as number) - (bv as number) : String(av).localeCompare(String(bv), "nl");
      }
      return 0;
    });
    return {
      dims,
      list,
      totalQty: filtered.reduce((s, r) => s + r.quantity, 0),
      totalCents: filtered.reduce((s, r) => s + r.cents, 0),
    };
  }, [all, groupBy, from, to, channel, seller, product]);

  function exportCsv() {
    const header = [...result.dims.map((d) => DIMS.find((x) => x.key === d)!.label), "Aantal", "Bedrag (EUR)"];
    const q = (v: string) => (/[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    const lines = result.list.map((e) =>
      [
        ...result.dims.map((d) =>
          d === "date" ? e.sample.date : d === "hour" ? fmtHour(e.sample.hour) : cell(e.sample, d),
        ),
        String(e.quantity),
        (e.cents / 100).toFixed(2).replace(".", ","),
      ]
        .map(q)
        .join(";"),
    );
    const csv = "﻿" + [header.map(q).join(";"), ...lines].join("\r\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `verkoopanalyse-${eventName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={open}
          onChange={(e) => setOpen(e.target.checked)}
          className="size-4 rounded border-input"
        />
        Verkoopanalyse tonen (per datum, uur, verkoopmethode, verkoper en product)
      </label>

      {open && (
        <Card>
          <CardContent className="flex flex-col gap-4 py-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="font-medium">Groeperen op:</span>
              {DIMS.map((d) => (
                <label key={d.key} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={groupBy.includes(d.key)}
                    onChange={(e) =>
                      setGroupBy((g) => (e.target.checked ? [...g, d.key] : g.filter((x) => x !== d.key)))
                    }
                    className="size-4 rounded border-input"
                  />
                  {d.label}
                </label>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex flex-col gap-1">
                <Label>Van</Label>
                <Select value={from} onChange={(e) => setFrom(e.target.value)} className="w-40">
                  <option value="">Begin</option>
                  {options.dates.map((d) => (
                    <option key={d} value={d}>
                      {fmtDate(d)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label>Tot en met</Label>
                <Select value={to} onChange={(e) => setTo(e.target.value)} className="w-40">
                  <option value="">Eind</option>
                  {options.dates.map((d) => (
                    <option key={d} value={d}>
                      {fmtDate(d)}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label>Verkoopmethode</Label>
                <Select value={channel} onChange={(e) => setChannel(e.target.value)} className="w-40">
                  <option value="">Alle</option>
                  <option value="__kraam">Kraam (contant + kaart)</option>
                  {options.channels.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label>Verkoper</Label>
                <Select value={seller} onChange={(e) => setSeller(e.target.value)} className="w-40">
                  <option value="">Alle</option>
                  {options.sellers.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex flex-col gap-1">
                <Label>Product</Label>
                <Select value={product} onChange={(e) => setProduct(e.target.value)} className="w-48">
                  <option value="">Alle</option>
                  {options.products.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </div>
              <Button type="button" variant="outline" onClick={exportCsv} disabled={result.list.length === 0}>
                Exporteren naar Excel
              </Button>
            </div>

            <div className="max-h-[32rem] overflow-auto rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    {result.dims.map((d) => (
                      <TableHead key={d}>{DIMS.find((x) => x.key === d)!.label}</TableHead>
                    ))}
                    <TableHead className="text-right">Aantal</TableHead>
                    <TableHead className="text-right">Bedrag</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {result.list.map((e, i) => (
                    <TableRow key={i}>
                      {result.dims.map((d) => (
                        <TableCell key={d}>{cell(e.sample, d)}</TableCell>
                      ))}
                      <TableCell className="text-right tabular-nums">{e.quantity}</TableCell>
                      <TableCell className="text-right tabular-nums">{euro(e.cents)}</TableCell>
                    </TableRow>
                  ))}
                  {result.list.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={result.dims.length + 2} className="text-center text-muted-foreground">
                        Geen verkopen bij deze keuze.
                      </TableCell>
                    </TableRow>
                  )}
                  {result.list.length > 0 && (
                    <TableRow>
                      <TableCell colSpan={Math.max(1, result.dims.length)} className="font-semibold">
                        Totaal
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{result.totalQty}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{euro(result.totalCents)}</TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
            <p className="text-xs text-muted-foreground">
              Website = betaalde online bestellingen (tijdstip van bestellen); kraam = registratie in de kassa. Ongedaan
              gemaakte kraamverkopen en donaties tellen niet mee.
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
