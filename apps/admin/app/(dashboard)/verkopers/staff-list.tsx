"use client";

import { useState } from "react";
import { Badge, Button } from "@lions/ui";
import type { EventDay } from "@/lib/event-days";
import { useBulkSelection } from "@/lib/use-bulk-selection";
import { BulkActionsBar, type BulkAction } from "@/lib/bulk-actions-bar";
import { CopyButton } from "../campagnes/link-forms";
import { applyStaffSettings, bulkUpdateStaff, type BulkStaffOp, type StaffSettingsChoice } from "./actions";
import { StaffSettingsDialog, type TerminalOption } from "./staff-settings-dialog";

export interface StaffRow {
  id: string;
  name: string;
  isActive: boolean;
  days: string[];
  sales: number;
  canManageCash: boolean;
  usePosTerminal: boolean;
  posTerminalId: string | null;
  /** Soort terminal: de Tap-terminal, een eigen telefoon, onbekend (niet bij Mollie gevonden) of geen. */
  terminalKind: "tap" | "phone" | "unknown" | null;
  loginUrl: string;
}

const select = "h-8 max-w-full rounded-md border border-input bg-background px-2 text-sm";

/** Verkoperslijst met selectievakjes: snelkeuzes om te selecteren en bulkopdrachten voor de selectie. */
export function StaffList({
  eventId,
  staff,
  days,
  terminals,
  terminalsError,
  qrBase,
  defaultTerminal,
  terminalsNote,
}: {
  eventId: string;
  staff: StaffRow[];
  days: EventDay[];
  terminals: TerminalOption[];
  terminalsError: string | null;
  qrBase: string;
  /** Standaard terminal van het evenement (onderaan de pagina ingesteld), of null. */
  defaultTerminal: { id: string; label: string } | null;
  /** Uitleg als er geen terminals te kiezen zijn (bv. Mollie in testmodus). */
  terminalsNote: string | null;
}) {
  const ids = staff.map((s) => s.id);
  const { selected, selectedIds, toggle, toggleAll, selectOnly, allSelected, count } = useBulkSelection(ids);
  // Instellen voor de selectie: "" = niet wijzigen.
  const [statusChoice, setStatusChoice] = useState<"" | "active" | "inactive">("");
  const [terminalChoice, setTerminalChoice] = useState("");
  const [payChoice, setPayChoice] = useState<"" | "linked" | "manual">("");
  const [applying, setApplying] = useState(false);
  const [day, setDay] = useState(days[0]?.value ?? "");
  const [message, setMessage] = useState<string | null>(null);

  const run = (op: BulkStaffOp, value?: string) => async () => {
    setMessage(null);
    const result = await bulkUpdateStaff(eventId, selectedIds, op, value);
    if (result.message) setMessage(result.message);
    return result.error ? { error: result.error } : undefined;
  };
  const n = `${count} verkoper${count === 1 ? "" : "s"}`;
  const dayLabel = days.find((d) => d.value === day)?.label ?? "";
  const actions: BulkAction[] = [];
  const terminalName = (id: string) => terminals.find((t) => t.id === id)?.label.split(" (")[0] ?? "terminal";
  const chosen = statusChoice !== "" || terminalChoice !== "" || payChoice !== "";

  async function applySettings() {
    const choice: StaffSettingsChoice = {
      ...(statusChoice ? { isActive: statusChoice === "active" } : {}),
      ...(terminalChoice ? { terminal: terminalChoice } : {}),
      ...(payChoice ? { payMode: payChoice } : {}),
    };
    const summary = [
      statusChoice === "active"
        ? "actief zetten"
        : statusChoice === "inactive"
          ? "inactief zetten (app werkt dan niet meer)"
          : null,
      terminalChoice === "default"
        ? `standaard terminal (${defaultTerminal?.label ?? "?"})`
        : terminalChoice === "none"
          ? "terminal weghalen (dan handmatig pinnen)"
          : terminalChoice
            ? `terminal ${terminalName(terminalChoice)}`
            : null,
      payChoice === "linked" ? "koppeling met de app aan" : payChoice === "manual" ? "bedrag handmatig invoeren" : null,
    ].filter(Boolean);
    if (!window.confirm(`${n}: ${summary.join(", ")}?`)) return;
    setApplying(true);
    setMessage(null);
    const result = await applyStaffSettings(eventId, selectedIds, choice);
    setMessage(result.error ?? result.message ?? null);
    if (!result.error) {
      setStatusChoice("");
      setTerminalChoice("");
      setPayChoice("");
    }
    setApplying(false);
  }

  // Snelkeuzes: selecteer in één klik een groep (vervangt de huidige selectie).
  const quick: { label: string; ids: string[] }[] = [
    { label: "Actief", ids: staff.filter((s) => s.isActive).map((s) => s.id) },
    { label: "Uitgezet", ids: staff.filter((s) => !s.isActive).map((s) => s.id) },
    { label: "Tap-terminal", ids: staff.filter((s) => s.terminalKind === "tap").map((s) => s.id) },
    { label: "Eigen telefoon", ids: staff.filter((s) => s.terminalKind === "phone").map((s) => s.id) },
    { label: "Pinnen via koppeling", ids: staff.filter((s) => s.usePosTerminal && s.posTerminalId).map((s) => s.id) },
    { label: "Pinnen handmatig", ids: staff.filter((s) => !(s.usePosTerminal && s.posTerminalId)).map((s) => s.id) },
    ...days.map((d) => ({ label: d.short, ids: staff.filter((s) => s.days.includes(d.value)).map((s) => s.id) })),
    {
      label: "Nog geen dag",
      ids: staff.filter((s) => s.isActive && !s.days.some((x) => days.some((d) => d.value === x))).map((s) => s.id),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/30 p-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Selecteer:</span>
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              disabled={q.ids.length === 0}
              onClick={() => {
                setMessage(null);
                selectOnly(q.ids);
              }}
              className="rounded-full border border-border bg-background px-2.5 py-0.5 text-xs hover:bg-muted disabled:opacity-40"
            >
              {q.label} ({q.ids.length})
            </button>
          ))}
        </div>
        <BulkActionsBar count={count} allSelected={allSelected} onToggleAll={toggleAll} actions={actions} />
        <div className="flex flex-col gap-2 rounded-md border border-primary/30 bg-background p-3 text-sm">
          <p className="font-semibold">
            {count > 0 ? `Instellen voor ${n}` : "Instellen voor de selectie"}
            {count === 0 && (
              <span className="ml-2 font-normal text-muted-foreground">vink eerst verkopers aan of kies een groep</span>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-muted-foreground">Status</span>
            <select
              value={statusChoice}
              onChange={(e) => setStatusChoice(e.target.value as typeof statusChoice)}
              className={select}
            >
              <option value="">— niet wijzigen —</option>
              <option value="active">Actief (kan de app openen)</option>
              <option value="inactive">Inactief (app werkt niet)</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-muted-foreground">Terminal</span>
            <select value={terminalChoice} onChange={(e) => setTerminalChoice(e.target.value)} className={select}>
              <option value="">— niet wijzigen —</option>
              <option value="default" disabled={!defaultTerminal}>
                {defaultTerminal
                  ? `Standaard terminal: ${defaultTerminal.label}`
                  : "Standaard terminal (nog niet ingesteld)"}
              </option>
              {terminals.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label.split(" — ")[0]}
                </option>
              ))}
              <option value="none">Geen terminal</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="w-28 text-muted-foreground">Pinnen</span>
            <select
              value={payChoice}
              onChange={(e) => setPayChoice(e.target.value as typeof payChoice)}
              className={select}
            >
              <option value="">— niet wijzigen —</option>
              <option value="linked">Koppeling met de app (bedrag gaat vanzelf)</option>
              <option value="manual">Bedrag handmatig invoeren</option>
            </select>
          </div>
          {terminalsNote && <p className="text-xs text-amber-700">{terminalsNote}</p>}
          <Button
            type="button"
            size="sm"
            className="w-fit"
            disabled={count === 0 || !chosen || applying}
            onClick={() => void applySettings()}
          >
            {applying ? "Bezig…" : count > 0 ? `Toepassen op ${n}` : "Toepassen"}
          </Button>
        </div>
        {count > 0 && (
          <div className="flex flex-col gap-2 text-sm">
            {days.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-28 text-muted-foreground">Dag in de kraam</span>
                <select value={day} onChange={(e) => setDay(e.target.value)} className={select}>
                  {days.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <BulkActionsBarButton label="Indelen" onRun={run("addDay", day)} onMessage={setMessage} />
                <BulkActionsBarButton
                  label="Van deze dag halen"
                  confirm={`${n} van ${dayLabel} halen?`}
                  onRun={run("removeDay", day)}
                  onMessage={setMessage}
                />
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-28 text-muted-foreground">Kasbeheer</span>
              <BulkActionsBarButton
                label="Aan"
                confirm={`Kasbeheer aanzetten voor ${n}? Zij kunnen dan wisselgeld, afromen en eindtelling invoeren.`}
                onRun={run("cashOn")}
                onMessage={setMessage}
              />
              <BulkActionsBarButton label="Uit" onRun={run("cashOff")} onMessage={setMessage} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="w-28 text-muted-foreground">QR-codes</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.open(`${qrBase}?ids=${selectedIds.join(",")}`, "_blank", "noopener")}
              >
                Afdrukken voor de selectie
              </Button>
            </div>
          </div>
        )}
        {message && <p className="text-sm text-green-700">{message}</p>}
      </div>

      {staff.map((s) => (
        <div
          key={s.id}
          className={`flex flex-wrap items-center justify-between gap-3 border-b border-border py-2 last:border-0 ${
            selected.has(s.id) ? "bg-primary/5" : ""
          }`}
        >
          <div className="flex min-w-0 items-start gap-3">
            <input
              type="checkbox"
              checked={selected.has(s.id)}
              onChange={() => toggle(s.id)}
              aria-label={`${s.name} selecteren`}
              className="mt-1 size-4"
            />
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{s.name}</span>
                {!s.isActive && <Badge variant="secondary">Uitgezet</Badge>}
                {s.canManageCash && <Badge>Kasbeheer</Badge>}
                {s.terminalKind === "tap" && (
                  <Badge className="border-transparent bg-sky-600 text-white">Tap-terminal</Badge>
                )}
                {s.terminalKind === "phone" && (
                  <Badge className="border-transparent bg-violet-600 text-white">Eigen telefoon</Badge>
                )}
                {s.terminalKind === "unknown" && <Badge variant="outline">Terminal onbekend</Badge>}
                {s.usePosTerminal && s.posTerminalId ? (
                  <Badge variant="secondary">Pinnen: koppeling</Badge>
                ) : (
                  <Badge variant="outline">Pinnen: handmatig</Badge>
                )}
                {s.days
                  .filter((d) => days.some((x) => x.value === d))
                  .map((d) => (
                    <Badge key={d} variant="outline">
                      {days.find((x) => x.value === d)!.short}
                    </Badge>
                  ))}
                {s.isActive && days.length > 0 && !s.days.some((d) => days.some((x) => x.value === d)) && (
                  <span className="text-xs text-amber-700">nog geen dag</span>
                )}
                <span className="text-xs text-muted-foreground">{s.sales} kraamverkopen</span>
              </div>
              <div className="flex min-w-0 items-center gap-2">
                <a
                  href={s.loginUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="truncate font-mono text-xs text-primary underline-offset-2 hover:underline"
                  title="Link van de QR-code (persoonlijk: niet openbaar delen)"
                >
                  {s.loginUrl}
                </a>
                <CopyButton text={s.loginUrl} />
              </div>
            </div>
          </div>
          <StaffSettingsDialog
            staff={{
              id: s.id,
              name: s.name,
              isActive: s.isActive,
              days: s.days,
              sales: s.sales,
              canManageCash: s.canManageCash,
              usePosTerminal: s.usePosTerminal,
              posTerminalId: s.posTerminalId,
            }}
            days={days}
            terminals={terminals}
            terminalsError={terminalsError}
          />
        </div>
      ))}
      {staff.length === 0 && <p className="text-sm text-muted-foreground">Nog geen verkopers.</p>}
    </div>
  );
}

/** Losse knop met dezelfde werking als in de werkbalk (bevestigen, bezig-tekst, foutmelding). */
function BulkActionsBarButton({
  label,
  confirm,
  onRun,
  onMessage,
}: {
  label: string;
  confirm?: string;
  onRun: () => Promise<{ error?: string } | void>;
  onMessage: (m: string | null) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      disabled={busy}
      onClick={async () => {
        if (confirm && !window.confirm(confirm)) return;
        setBusy(true);
        const result = await onRun();
        if (result && result.error) onMessage(result.error);
        setBusy(false);
      }}
    >
      {busy ? "Bezig…" : label}
    </Button>
  );
}
