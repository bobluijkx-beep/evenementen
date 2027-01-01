"use client";

import { useActionState } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@lions/ui";
import { updatePowderedSugar, type SettingsFormState } from "./actions";

const initialState: SettingsFormState = {};

export interface PowderedSugarEvent {
  id: string;
  name: string;
  enabled: boolean;
  perUnits: number;
  priceCents: number;
  /** Producten met of ze meetellen (zonder eigen keuze: alles met "oliebol" in de naam). */
  products: { id: string; name: string; counts: boolean }[];
}

function EventSugarForm({ event }: { event: PowderedSugarEvent }) {
  const [state, formAction, pending] = useActionState(updatePowderedSugar, initialState);
  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-lg border p-3">
      <input type="hidden" name="eventId" value={event.id} />
      <p className="text-sm font-semibold">{event.name}</p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="enabled" defaultChecked={event.enabled} className="size-4" />
        &ldquo;Poedersuiker erbij?&rdquo; tonen bij online bestellen
      </label>
      <div className="flex flex-wrap gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`perUnits-${event.id}`}>Maximaal 1 zakje per … oliebollen</Label>
          <Input
            id={`perUnits-${event.id}`}
            name="perUnits"
            type="number"
            min={1}
            max={1000}
            step={1}
            required
            defaultValue={event.perUnits}
            className="w-36"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`price-${event.id}`}>Prijs per zakje (€)</Label>
          <Input
            id={`price-${event.id}`}
            name="price"
            inputMode="decimal"
            placeholder="0,00"
            defaultValue={(event.priceCents / 100).toFixed(2).replace(".", ",")}
            className="w-36"
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        0,00 = gratis. De klant kiest &ldquo;Nee&rdquo; of 1 tot het maximum aantal zakjes (naar boven afgerond).
      </p>
      {event.products.length > 0 && (
        <fieldset className="flex flex-col gap-1">
          <legend className="text-sm font-medium">Telt mee als oliebol</legend>
          {event.products.map((p) => (
            <label key={p.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="productIds" value={p.id} defaultChecked={p.counts} className="size-4" />
              {p.name}
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Opslaan…" : "Opslaan"}
        </Button>
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.success && <p className="text-sm text-primary">Opgeslagen.</p>}
      </div>
    </form>
  );
}

export function PowderedSugarForm({ events }: { events: PowderedSugarEvent[] }) {
  return (
    <Card className="max-w-md">
      <CardHeader>
        <CardTitle>Poedersuiker</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-xs text-muted-foreground">
          Bij het afrekenen kiest de klant &ldquo;Nee&rdquo; of een aantal zakjes poedersuiker. Het aantal zakjes staat
          in de bevestiging, op het afhaalbewijs, op de pakbon en in de scanner.
        </p>
        {events.length === 0 ? (
          <p className="text-sm text-muted-foreground">Geen evenement met producten in het werkjaar.</p>
        ) : (
          events.map((e) => <EventSugarForm key={e.id} event={e} />)
        )}
      </CardContent>
    </Card>
  );
}
