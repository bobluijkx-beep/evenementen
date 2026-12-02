"use client";

import { useActionState, useState } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Textarea } from "@lions/ui";
import type { EventSite, SiteLink } from "@lions/core/utils/event-site";
import { saveSite, type SiteActionState } from "./actions";

const initialState: SiteActionState = {};

function LinkRows({ prefix, initial, addLabel }: { prefix: string; initial: SiteLink[]; addLabel: string }) {
  const [rows, setRows] = useState<SiteLink[]>(initial.length > 0 ? initial : [{ label: "", link: "" }]);
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <Input
            name={`${prefix}Label`}
            value={row.label}
            onChange={(e) => setRows((r) => r.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
            placeholder="Tekst, bv. Assortiment"
            className="w-48"
          />
          <Input
            name={`${prefix}Link`}
            value={row.link}
            onChange={(e) => setRows((r) => r.map((x, j) => (j === i ? { ...x, link: e.target.value } : x)))}
            placeholder="Link, bv. /producten of https://..."
            className="w-72"
          />
          <Button type="button" variant="ghost" size="sm" onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>
            Verwijderen
          </Button>
        </div>
      ))}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-fit"
        onClick={() => setRows((r) => [...r, { label: "", link: "" }])}
      >
        {addLabel}
      </Button>
    </div>
  );
}

function UspRows({ initial }: { initial: string[] }) {
  const [rows, setRows] = useState<string[]>(initial.length > 0 ? initial : [""]);
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            name="usp"
            value={row}
            onChange={(e) => setRows((r) => r.map((x, j) => (j === i ? e.target.value : x)))}
            placeholder="bv. Vers gebakken op de dag zelf"
            className="w-96"
          />
          <Button type="button" variant="ghost" size="sm" onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>
            Verwijderen
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setRows((r) => [...r, ""])}>
        + Voordeel toevoegen
      </Button>
    </div>
  );
}

export function SiteForm({ eventId, site }: { eventId: string; site: EventSite }) {
  const [state, formAction, pending] = useActionState(saveSite, initialState);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="eventId" value={eventId} />

      <Card>
        <CardHeader>
          <CardTitle>Kopbalk</CardTitle>
          <p className="text-sm text-muted-foreground">
            Bovenaan elke pagina van dit evenement, naast het logo. De winkelwagen staat er altijd bij. Links binnen
            het evenement beginnen met / (bv. /producten, /contact).
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col gap-2">
            <Label>Menu (leeg = Producten en Contact)</Label>
            <LinkRows prefix="menu" initial={site.menu} addLabel="+ Menu-item toevoegen" />
          </div>
          <div className="flex flex-wrap gap-4">
            <div className="flex flex-col gap-1">
              <Label htmlFor="phone">Telefoonnummer (optioneel)</Label>
              <Input id="phone" name="phone" defaultValue={site.phone} placeholder="06 12 34 56 78" className="w-56" />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="ctaLabel">Knop — tekst (optioneel)</Label>
              <Input id="ctaLabel" name="ctaLabel" defaultValue={site.ctaLabel} placeholder="Bestel nu" className="w-56" />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="ctaLink">Knop — link</Label>
              <Input id="ctaLink" name="ctaLink" defaultValue={site.ctaLink} placeholder="/producten" className="w-56" />
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Productpagina</CardTitle>
          <p className="text-sm text-muted-foreground">
            Korte voordelen die onder de bestelknop van elk product staan, met een vinkje ervoor. Een infoblok per
            product (bv. allergenen) stel je in bij het product zelf.
          </p>
        </CardHeader>
        <CardContent>
          <UspRows initial={site.usps} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Afhalen</CardTitle>
          <p className="text-sm text-muted-foreground">
            Waar en wanneer kopers hun bestelling ophalen. Staat op het afhaalbewijs (pdf met QR-code) dat bij elke
            betaalde bestelling zonder tickets wordt meegestuurd, en kan in e-mails met {"{{afhaalinfo}}"}.
          </p>
        </CardHeader>
        <CardContent>
          <Textarea
            name="pickupInfo"
            defaultValue={site.pickupInfo}
            rows={3}
            placeholder={"Ophalen op 31 december tussen 09:00 en 15:00\nAdres van de ophaallocatie, Voorschoten"}
            className="max-w-xl"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Voettekst</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="footerText">Tekst (bv. adres, openingstijden, KvK)</Label>
            <Textarea id="footerText" name="footerText" defaultValue={site.footerText} rows={4} className="max-w-xl" />
          </div>
          <div className="flex flex-col gap-2">
            <Label>Links in de voettekst</Label>
            <LinkRows prefix="footer" initial={site.footerLinks} addLabel="+ Link toevoegen" />
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Opslaan…" : "Opslaan"}
        </Button>
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        {state.success && <p className="text-sm text-primary">Opgeslagen — direct zichtbaar op de website.</p>}
      </div>
    </form>
  );
}
