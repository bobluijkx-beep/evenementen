"use client";

import { Badge, Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from "@lions/ui";
import { useBulkSelection } from "@/lib/use-bulk-selection";
import { BulkActionsBar } from "@/lib/bulk-actions-bar";
import { bulkDeleteStallSales, bulkSetStallSalesVisible } from "./actions";

export interface StallSaleRow {
  id: string;
  soldAt: Date;
  staffName: string;
  paymentMethod: "CASH" | "CARD";
  totalCents: number;
  voidedAt: Date | null;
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
  const colCount = showEvent ? 7 : 6;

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
          </TableRow>
        </TableHeader>
        <TableBody>
          {sales.map((sale) => (
            <TableRow key={sale.id} className={sale.voidedAt ? "text-muted-foreground" : undefined}>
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
              <TableCell>{sale.paymentMethod === "CASH" ? "Contant" : "Kaart"}</TableCell>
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
              <TableCell colSpan={colCount - 1} className="font-semibold">
                Totaal ({counted.length} {counted.length === 1 ? "verkoop" : "verkopen"}, zonder ongedaan gemaakte)
              </TableCell>
              <TableCell className="text-right font-semibold tabular-nums">{euro(total)}</TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
