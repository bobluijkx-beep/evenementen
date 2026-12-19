"use client";

import { useActionState } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@lions/ui";
import { updateDashboardCosts, type SettingsFormState } from "./actions";

const initialState: SettingsFormState = {};

const euro = (cents: number) => (cents ? (cents / 100).toFixed(2).replace(".", ",") : "");
const percent = (bp: number) => (bp ? String(bp / 100).replace(".", ",") : "");

export interface DashboardCostsFormProps {
  online: { fixedCents: number; percentBasisPoints: number };
  stallCard: { fixedCents: number; percentBasisPoints: number };
  events: { id: string; name: string; fixedCents: number }[];
}

function FeeFields({
  prefix,
  title,
  help,
  fee,
}: {
  prefix: string;
  title: string;
  help: string;
  fee: { fixedCents: number; percentBasisPoints: number };
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="text-sm font-semibold">{title}</legend>
      <p className="text-xs text-muted-foreground">{help}</p>
      <div className="flex flex-wrap gap-3">
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${prefix}Fixed`}>Vast bedrag per betaling (€)</Label>
          <Input
            id={`${prefix}Fixed`}
            name={`${prefix}Fixed`}
            inputMode="decimal"
            placeholder="0,00"
            defaultValue={euro(fee.fixedCents)}
            className="w-36"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${prefix}Percent`}>Plus percentage (%)</Label>
          <Input
            id={`${prefix}Percent`}
            name={`${prefix}Percent`}
            inputMode="decimal"
            placeholder="0"
            defaultValue={percent(fee.percentBasisPoints)}
            className="w-36"
          />
        </div>
      </div>
    </fieldset>
  );
}

/** Mollie-transactiekosten (webshop en Tap to Pay in de kraam) en de vaste kosten per evenement, voor het
 * resultaat op het dashboard. */
export function DashboardCostsForm({ online, stallCard, events }: DashboardCostsFormProps) {
  const [state, formAction, pending] = useActionState(updateDashboardCosts, initialState);

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Kosten voor het dashboard</CardTitle>
        <p className="text-sm text-muted-foreground">
          Hiermee rekent het dashboard het resultaat uit. Neem de tarieven over uit je Mollie-account (Instellingen →
          Tarieven). Gratis bestellingen en contante betalingen kosten niets.
        </p>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-5">
          <FeeFields
            prefix="online"
            title="Mollie — webshop (online betalingen)"
            help="Kosten per betaalde bestelling, bv. iDEAL."
            fee={online}
          />
          <FeeFields
            prefix="stall"
            title="Mollie — Tap to Pay in de kraam"
            help="Kosten per kaartbetaling in de kraam (betaalmethode Kaart)."
            fee={stallCard}
          />
          {events.length > 0 && (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-semibold">Vaste kosten per evenement (€)</legend>
              <p className="text-xs text-muted-foreground">
                Alle kosten die niet per product of per betaling gaan: bv. kraamhuur, vergunning, drukwerk, kraam- of
                bezorgmaterialen. Het totaalbedrag gaat in één keer van het resultaat af.
              </p>
              {events.map((event) => (
                <div key={event.id} className="flex items-center gap-3">
                  <Label htmlFor={`fixed_${event.id}`} className="w-56 font-normal">
                    {event.name}
                  </Label>
                  <Input
                    id={`fixed_${event.id}`}
                    name={`fixed_${event.id}`}
                    inputMode="decimal"
                    placeholder="0,00"
                    defaultValue={euro(event.fixedCents)}
                    className="w-36"
                  />
                </div>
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
      </CardContent>
    </Card>
  );
}
