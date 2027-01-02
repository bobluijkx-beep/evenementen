"use client";

import { useActionState, useState } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Textarea } from "@lions/ui";
import type { InvoiceSettings } from "@lions/core/invoices/invoice-core";
import { updateInvoiceSettings, type SettingsFormState } from "./actions";

const initialState: SettingsFormState = {};

/** Admin → Instellingen: gegevens van de club op facturen bij kraamverkopen. */
export function InvoiceSettingsForm({ settings }: { settings: InvoiceSettings }) {
  const [state, formAction, pending] = useActionState(updateInvoiceSettings, initialState);
  const [vatMode, setVatMode] = useState(settings.vatMode);
  const [requireDetails, setRequireDetails] = useState(settings.requireCustomerDetails);
  const field = (name: keyof InvoiceSettings, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`inv-${name}`}>{label}</Label>
      <Input id={`inv-${name}`} name={name} defaultValue={String(settings[name] ?? "")} {...props} />
    </div>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle>Facturen kraamverkoop</CardTitle>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            Een koper in de kraam kan om een factuur vragen (kraam-app → Factuur kraambetaling). Deze gegevens van de
            club staan op elke factuur. Facturen worden doorlopend genummerd per jaar, bijvoorbeeld{" "}
            <strong>{settings.prefix}-2027-0001</strong>.
          </p>
          <label className="flex cursor-pointer items-start justify-between gap-4 rounded-lg border p-3">
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-semibold">Gegevens van de koper verplicht</span>
              <span className="text-sm text-muted-foreground">
                {requireDetails
                  ? "Aan: de verkoper vult eerst naam of bedrijf van de koper in, daarna verschijnt de QR-code."
                  : "Uit: na een tik op Factuur staat meteen een QR-code in beeld en een vak voor het e-mailadres. Naam of bedrijf kan daarna nog worden toegevoegd."}
              </span>
            </span>
            <input
              type="checkbox"
              name="requireCustomerDetails"
              role="switch"
              aria-checked={requireDetails}
              checked={requireDetails}
              onChange={(e) => setRequireDetails(e.target.checked)}
              className="peer sr-only"
            />
            <span
              aria-hidden
              className="relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full bg-muted-foreground/30 transition-colors peer-checked:bg-primary peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 after:absolute after:left-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:after:translate-x-5"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            {field("name", "Naam", { required: true, maxLength: 100 })}
            {field("email", "E-mailadres (voor vragen en antwoorden op de mail)", { type: "email", maxLength: 200 })}
            <div className="flex flex-col gap-1 sm:col-span-2">
              <Label htmlFor="inv-address">Adres (verplicht)</Label>
              <Textarea
                id="inv-address"
                name="address"
                rows={3}
                required
                maxLength={300}
                defaultValue={settings.address}
                placeholder={"Straat 1\n2251 AA Voorschoten"}
              />
            </div>
            {field("kvk", "KvK-nummer", { inputMode: "numeric", maxLength: 20, placeholder: "12345678" })}
            {field("iban", "IBAN", { maxLength: 40 })}
            {field("prefix", "Voorvoegsel factuurnummer", { maxLength: 10, className: "w-32" })}
          </div>

          <fieldset className="flex flex-col gap-2 rounded-lg border p-3">
            <legend className="px-1 text-sm font-semibold">Btw</legend>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="vatMode"
                value="none"
                checked={vatMode === "none"}
                onChange={() => setVatMode("none")}
                className="mt-0.5 size-4"
              />
              <span>Geen btw op de factuur (de club is niet btw-plichtig voor deze verkoop)</span>
            </label>
            <label className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="vatMode"
                value="included"
                checked={vatMode === "included"}
                onChange={() => setVatMode("included")}
                className="mt-0.5 size-4"
              />
              <span>Prijzen zijn inclusief btw: de btw staat apart op de factuur (donaties vallen erbuiten)</span>
            </label>
            {vatMode === "none" ? (
              field("vatNote", "Tekst op de factuur", { maxLength: 200 })
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <Label htmlFor="inv-rate">Btw-tarief</Label>
                  <select
                    id="inv-rate"
                    name="vatRatePercent"
                    defaultValue={settings.vatRatePercent}
                    className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm"
                  >
                    <option value={9}>9% (laag tarief, o.a. eten)</option>
                    <option value={21}>21%</option>
                    <option value={0}>0%</option>
                  </select>
                </div>
                {field("vatNumber", "Btw-nummer van de club", { maxLength: 30, placeholder: "NL000000000B01" })}
              </div>
            )}
            {vatMode === "none" && <input type="hidden" name="vatRatePercent" value={settings.vatRatePercent} />}
            {vatMode === "none" && <input type="hidden" name="vatNumber" value={settings.vatNumber} />}
            {vatMode === "included" && <input type="hidden" name="vatNote" value={settings.vatNote} />}
          </fieldset>

          {field("footer", "Regel onderaan (optioneel)", {
            maxLength: 300,
            placeholder: "De opbrengst gaat naar de goede doelen van de club.",
          })}

          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? "Opslaan…" : "Opslaan"}
            </Button>
            {state.success && <span className="text-sm text-primary">Opgeslagen.</span>}
            {state.error && <span className="text-sm text-destructive">{state.error}</span>}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
