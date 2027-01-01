"use client";

import { useActionState } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Label } from "@lions/ui";
import { changeWorkingYear, prepareNextYearAction, type SettingsFormState } from "./actions";

const initialState: SettingsFormState = {};

/** Werkjaar kiezen en het volgende jaar klaarzetten (admin → Instellingen). */
export function WorkingYearForm({
  years,
  workingYear,
  nextYear,
  toCopy,
  canEdit,
}: {
  years: number[];
  workingYear: number | null;
  nextYear: number | null;
  toCopy: { name: string; year: number }[];
  canEdit: boolean;
}) {
  const [yearState, yearAction, yearPending] = useActionState(changeWorkingYear, initialState);
  const [nextState, nextAction, nextPending] = useActionState(prepareNextYearAction, initialState);
  const names = toCopy.map((e) => e.name).join(", ");

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Werkjaar{workingYear ? `: ${workingYear}` : ""}</CardTitle>
        <p className="text-sm text-muted-foreground">
          Alleen de evenementen van het werkjaar zijn actief in de admin (dashboard, producten, bestellingen, website).
          Andere jaren zijn archief: ze blijven bewaard, staan bij Evenementen en tellen mee in de jaarvergelijking en
          de voorspelling. Kies een eerder jaar om terug te kijken.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <form action={yearAction} className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <Label htmlFor="year">Jaar</Label>
            <select
              id="year"
              name="year"
              defaultValue={workingYear ?? undefined}
              disabled={!canEdit}
              className="h-9 w-32 rounded-md border border-input bg-background px-2 text-sm"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" variant="outline" disabled={!canEdit || yearPending}>
            {yearPending ? "Bezig…" : "Kies werkjaar"}
          </Button>
          {yearState.error && <p className="text-sm text-destructive">{yearState.error}</p>}
          {yearState.success && <p className="text-sm text-primary">Werkjaar gewijzigd.</p>}
        </form>

        {nextYear && toCopy.length > 0 && (
          <form
            action={nextAction}
            onSubmit={(e) => {
              const ok = window.confirm(
                `Zet ${nextYear} klaar?\n\n` +
                  `• ${names} wordt gekopieerd naar ${nextYear}: producten en prijzen, staffels, combi's, website en pagina's, e-mailteksten, verkopers en instellingen. Alle datums schuiven een jaar op.\n` +
                  `• Bestellingen, kraamverkopen, kasboek en mailings gaan niet mee; ${toCopy[0]?.year ?? ""} blijft bewaard als archief.\n` +
                  `• Het eigen domein gaat naar ${nextYear}. De website staat dan in de rustmodus (alleen de startpagina met de mededeling) tot je die bij Website uitzet.\n` +
                  `• De verkopers krijgen nieuwe QR-codes.\n` +
                  `• ${nextYear} wordt het werkjaar.`,
              );
              if (!ok) e.preventDefault();
            }}
            className="flex flex-col gap-2 border-t border-border pt-4"
          >
            <input type="hidden" name="year" value={nextYear} />
            <p className="text-sm text-muted-foreground">
              Kopieert {names} ({toCopy[0]?.year}) naar {nextYear}, zonder bestellingen en verkopen. Welke evenementen
              meegaan stel je in bij Evenementen (&quot;Elk jaar terugkerend&quot;).
            </p>
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={!canEdit || nextPending}>
                {nextPending ? "Bezig met klaarzetten…" : `Zet ${nextYear} klaar`}
              </Button>
              {nextState.error && <p className="text-sm text-destructive">{nextState.error}</p>}
              {nextState.success && (
                <p className="text-sm text-primary">
                  Klaargezet. Controleer bij Producten en Evenementen de prijzen, voorraad en data.
                </p>
              )}
            </div>
          </form>
        )}
        {!canEdit && <p className="text-xs text-muted-foreground">Alleen een beheerder kan dit wijzigen.</p>}
      </CardContent>
    </Card>
  );
}
