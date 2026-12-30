"use client";

import { useState } from "react";
import { Badge, Button, Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@lions/ui";
import { useBulkSelection } from "@/lib/use-bulk-selection";
import { BulkActionsBar } from "@/lib/bulk-actions-bar";
import {
  bulkDeleteStallSales,
  bulkSetStallSalesVisible,
  markStallSaleDuplicate,
  setStallSalesPaymentMethod,
} from "./actions";

export interface StallSaleRow {
  id: string;
  soldAt: Date;
  staffName: string;
  paymentMethod: "CASH" | "CARD";
  totalCents: number;
  voidedAt: Date | null;
  /** Betaald via de pinkoppeling (Mollie): blijft kaart. */
  posLinked: boolean;
  /** Zelfde verkoper, producten en bedrag binnen 10 minuten als een andere verkoop. */
  possibleDuplicate: boolean;
  eventName: string;
  items: { quantity: number; productName: string }[];
}

const euro = (cents: number) => `€${(cents / 100).toFixed(2).replace(".", ",")}`;

/** "10x Oliebol met krenten, 4x Appelbeignet" (regels van hetzelfde product samengeteld). */
function summary(items: StallSaleRow["items"]): string {
  const byName = new Map<string, number>();
  for (const item of items) byName.set(item.productName, (byName.get(item.productName) ?? 0) + item.quantity);
  return [...byName].map(([name, quantity]) => `${quantity}x ${name}`).join(", ") || "—";
}

/** Gedeeld door /kraamverkopen (mode="active") en /kraamverkopen/inactief (mode="inactive"), zelfde opzet
 * als OrdersTable: selectievakjes met bulkacties in de werkbalk. */
export function StallSalesTable({
  sales,
  mode,
  canDelete,
  showEvent,
}: {
  sales: StallSaleRow[];
  mode: "active" | "inactive";
  canDelete: boolean;
  showEvent: boolean;
}) {
  const { selected, toggle, toggleAll, allSelected, count, selectedIds, clear } = useBulkSelection(
    sales.map((s) => s.id),
  );
  const colCount = showEvent ? 8 : 7;
  const [message, setMessage] = useState<string | null>(null);
  const duplicates = sales.filter((s) => s.possibleDuplicate).length;

  async function changeMethod(sale: StallSaleRow, method: "CASH" | "CARD") {
    const label = method === "CASH" ? "contant" : "kaart";
    if (
      !window.confirm(
        `Betaalmethode van deze verkoop (${euro(sale.totalCents)}, ${sale.staffName}) wijzigen naar ${label}?`,
      )
    )
      return;
    const result = await setStallSalesPaymentMethod([sale.id], method);
    setMessage(result.error ?? `Gewijzigd naar ${label}.`);
  }

  async function markDuplicate(sale: StallSaleRow) {
    if (
      !window.confirm(
        `Deze verkoop (${euro(sale.totalCents)}, ${sale.staffName}, ${sale.paymentMethod === "CASH" ? "contant" : "kaart"}) is een dubbele registratie? Hij telt dan niet meer mee in het dashboard en het kasbeheer en gaat naar Inactief, waar je hem definitief kunt verwijderen.`,
      )
    )
      return;
    const result = await markStallSaleDuplicate(sale.id);
    setMessage(result.error ?? "Gemarkeerd als dubbel: telt niet meer mee.");
  }

  const actions =
    mode === "active"
      ? [
          {
            label: `Op inactief zetten (${count})`,
            pendingLabel: "Bezig…",
            variant: "destructive" as const,
            confirm:
              "Geselecteerde kraamverkopen op inactief zetten? Ze verdwijnen dan uit dit overzicht en tellen niet meer mee in het dashboard en de verkoopanalyse (verplaatst naar de afdeling Inactief).",
            onRun: async () => {
              const result = await bulkSetStallSalesVisible(selectedIds, false);
              if (!result.error) clear();
              return result;
            },
          },
          {
            label: "Betaling → contant",
            pendingLabel: "Bezig…",
            confirm: "Betaalmethode van de geselecteerde verkopen wijzigen naar contant?",
            onRun: async () => {
              const result = await setStallSalesPaymentMethod(selectedIds, "CASH");
              if (!result.error) clear();
              return result;
            },
          },
          {
            label: "Betaling → kaart",
            pendingLabel: "Bezig…",
            confirm: "Betaalmethode van de geselecteerde verkopen wijzigen naar kaart?",
            onRun: async () => {
              const result = await setStallSalesPaymentMethod(selectedIds, "CARD");
              if (!result.error) clear();
              return result;
            },
          },
        ]
      : [
          {
            label: `Weer actief maken (${count})`,
            pendingLabel: "Bezig…",
            onRun: async () => {
              const result = await bulkSetStallSalesVisible(selectedIds, true);
              if (!result.error) clear();
              return result;
            },
          },
          ...(canDelete
            ? [
                {
                  label: `Verwijderen (${count})`,
                  pendingLabel: "Bezig…",
                  variant: "destructive" as const,
                  confirm: "Geselecteerde kraamverkopen definitief verwijderen? Dit kan niet ongedaan worden gemaakt.",
                  onRun: async () => {
                    const result = await bulkDeleteStallSales(selectedIds);
                    if (!result.error) clear();
                    return result;
                  },
                },
              ]
            : []),
        ];

  const counted = sales.filter((s) => !s.voidedAt);
  const total = counted.reduce((sum, s) => sum + s.totalCents, 0);

  return (
    <div className="flex flex-col gap-3">
      {mode === "active" && duplicates > 0 && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {duplicates} verkopen zijn mogelijk dubbel (zelfde verkoper, producten en bedrag binnen 10 minuten). Ze zijn
          hieronder gemarkeerd; klik bij de dubbele op <strong>Dubbel</strong> zodat hij niet meer meetelt.
        </p>
      )}
      {message && <p className="text-sm text-muted-foreground">{message}</p>}
      <BulkActionsBar count={count} allSelected={allSelected} onToggleAll={toggleAll} actions={actions} />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8" />
            <TableHead>Tijdstip</TableHead>
            {showEvent && <TableHead>Evenement</TableHead>}
            <TableHead>Verkoper</TableHead>
            <TableHead>Betaling</TableHead>
            <TableHead>Verkocht</TableHead>
            <TableHead className="text-right">Bedrag</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {sales.map((sale) => (
            <TableRow
              key={sale.id}
              className={sale.voidedAt ? "text-muted-foreground" : sale.possibleDuplicate ? "bg-amber-50" : undefined}
            >
              <TableCell>
                <input
                  type="checkbox"
                  checked={selected.has(sale.id)}
                  onChange={() => toggle(sale.id)}
                  className="size-4 rounded border-input"
                  aria-label={`Selecteer verkoop van ${sale.staffName}`}
                />
              </TableCell>
              <TableCell className="whitespace-nowrap">
                {sale.soldAt.toLocaleString("nl-NL", {
                  timeZone: "Europe/Amsterdam",
                  dateStyle: "short",
                  timeStyle: "short",
                })}
              </TableCell>
              {showEvent && <TableCell>{sale.eventName}</TableCell>}
              <TableCell>{sale.staffName}</TableCell>
              <TableCell>
                {mode === "active" && !sale.voidedAt && !sale.posLinked ? (
                  <select
                    value={sale.paymentMethod}
                    onChange={(e) => changeMethod(sale, e.target.value as "CASH" | "CARD")}
                    aria-label={`Betaalmethode van verkoop van ${sale.staffName}`}
                    className="h-8 rounded-md border border-input bg-background px-2 text-sm"
                  >
                    <option value="CASH">Contant</option>
                    <option value="CARD">Kaart</option>
                  </select>
                ) : (
                  <span title={sale.posLinked ? "Betaald via de pinkoppeling (bevestigd door Mollie)" : undefined}>
                    {sale.paymentMethod === "CASH" ? "Contant" : sale.posLinked ? "Kaart (pinkoppeling)" : "Kaart"}
                  </span>
                )}
              </TableCell>
              <TableCell className="text-sm">{summary(sale.items)}</TableCell>
              <TableCell className="text-right tabular-nums">
                <span className={sale.voidedAt ? "line-through" : undefined}>{euro(sale.totalCents)}</span>
                {/* Alleen bij een door de verkoper ongedaan gemaakte verkoop (telt niet mee). */}
                {sale.voidedAt && (
                  <Badge variant="outline" className="ml-2">
                    Ongedaan gemaakt
                  </Badge>
                )}
              </TableCell>
              <TableCell className="text-right whitespace-nowrap">
                {mode === "active" && sale.possibleDuplicate && (
                  <Badge className="mr-2 border-transparent bg-amber-500 text-white">Mogelijk dubbel</Badge>
                )}
                {mode === "active" && !sale.voidedAt && (
                  <Button type="button" size="sm" variant="outline" onClick={() => markDuplicate(sale)}>
                    Dubbel
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
          {sales.length === 0 && (
            <TableRow>
              <TableCell colSpan={colCount} className="text-center text-muted-foreground">
                {mode === "active" ? "Nog geen kraamverkopen." : "Geen inactieve kraamverkopen."}
              </TableCell>
            </TableRow>
          )}
          {sales.length > 0 && (
            <TableRow>
              <TableCell colSpan={colCount - 2} className="font-semibold">
                Totaal ({counted.length} {counted.length === 1 ? "verkoop" : "verkopen"}, zonder ongedaan gemaakte)
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{euro(total)}</TableCell>
              <TableCell />
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
