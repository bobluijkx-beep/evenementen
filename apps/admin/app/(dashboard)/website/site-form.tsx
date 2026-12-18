"use client";

import { useActionState, useState } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Textarea } from "@lions/ui";
import type { EventPartner, EventSite, SiteLink } from "@lions/core/utils/event-site";
import { ImageInput } from "@/lib/image-input";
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

function PartnerImageField({
  name,
  label,
  help,
  current,
}: {
  name: string;
  label: string;
  help: string;
  current: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={name}>{label}</Label>
      <p className="text-xs text-muted-foreground">{help}</p>
      {current && (
        <div className="flex flex-wrap items-center gap-3">
          {/* Donkere en lichte ondergrond: een wit of zwart logo is zo altijd te zien. */}
          <span className="flex h-16 items-center rounded-lg bg-neutral-800 px-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={current} alt="" className="max-h-12 w-auto" />
          </span>
          <span className="flex h-16 items-center rounded-lg border border-border bg-white px-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={current} alt="" className="max-h-12 w-auto" />
          </span>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name={`${name}Remove`} className="size-4" />
            Verwijderen
          </label>
        </div>
      )}
      <Input
        id={name}
        name={name}
        type="file"
        accept="image/png,image/svg+xml,image/webp,image/jpeg"
        className="w-96"
      />
    </div>
  );
}

function PartnerCard({ partner }: { partner: EventPartner | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Partner (bv. de bakker)</CardTitle>
        <p className="text-sm text-muted-foreground">
          Laat zien met wie je samenwerkt: het woordlogo in de voettekst van elke pagina en (aan te zetten in de
          paginabouwer, Openingsblok) bovenaan de homepage; het ronde logo met een korte regel op elke productpagina.
          Leeg laten = geen partner.
        </p>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-wrap gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="partnerName">Naam</Label>
            <Input
              id="partnerName"
              name="partnerName"
              defaultValue={partner?.name ?? ""}
              placeholder="Bakkerij Verhoog"
              className="w-64"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="partnerLogoColor">Kleur van de logo&apos;s</Label>
            <select
              id="partnerLogoColor"
              name="partnerLogoColor"
              defaultValue={partner?.logoColor ?? "primary"}
              className="h-9 w-72 rounded-md border border-input bg-background px-3 text-sm"
            >
              <option value="primary">Themakleur van het evenement (bv. goud)</option>
              <option value="text">Tekstkleur (wit op een donker thema)</option>
              <option value="original">Originele kleuren van het logo</option>
            </select>
          </div>
        </div>
        <p className="-mt-3 text-xs text-muted-foreground">
          Bij themakleur of tekstkleur wordt het logo in één kleur getoond; daarvoor is een logo met een transparante
          achtergrond nodig (PNG of SVG). In het openingsblok krijgt het logo altijd de tekstkleur van dat blok, zodat
          het goed leesbaar blijft.
        </p>
        <PartnerImageField
          name="partnerWordmark"
          label="Woordlogo (breed)"
          help="Voor de voettekst en het openingsblok."
          current={partner?.wordmarkUrl ?? ""}
        />
        <PartnerImageField
          name="partnerBadge"
          label="Rond logo / embleem"
          help="Klein naast de regel op de productpagina's."
          current={partner?.badgeUrl ?? ""}
        />
        <div className="flex flex-col gap-1">
          <Label htmlFor="partnerProductText">Regel op de productpagina&apos;s</Label>
          <Input
            id="partnerProductText"
            name="partnerProductText"
            defaultValue={partner?.productText ?? ""}
            placeholder="Vers gebakken door Bakkerij Verhoog, sinds 1924"
            className="max-w-xl"
          />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="partnerFooterText">
            In de voettekst, na &quot;Een actie van Lionsclub Voorschoten ·&quot;
          </Label>
          <Input
            id="partnerFooterText"
            name="partnerFooterText"
            defaultValue={partner?.footerText ?? ""}
            placeholder="in samenwerking met Bakkerij Verhoog"
            className="max-w-xl"
          />
        </div>
      </CardContent>
    </Card>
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
            Bovenaan elke pagina van dit evenement, naast het logo. De winkelwagen staat er altijd bij. Links binnen het
            evenement beginnen met / (bv. /producten, /contact).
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
              <Input
                id="ctaLabel"
                name="ctaLabel"
                defaultValue={site.ctaLabel}
                placeholder="Bestel nu"
                className="w-56"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="ctaLink">Knop — link</Label>
              <Input
                id="ctaLink"
                name="ctaLink"
                defaultValue={site.ctaLink}
                placeholder="/producten"
                className="w-56"
              />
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
          <CardTitle>Vindbaarheid in Google</CardTitle>
          <p className="text-sm text-muted-foreground">
            De titel en omschrijving die Google (en WhatsApp/Facebook bij een gedeelde link) bij de startpagina toont.
            Noem waar het om gaat en waar: bv. &quot;Oliebollen bestellen in Voorschoten&quot;. Leeg = de naam en
            omschrijving van het evenement.
          </p>
        </CardHeader>
        <CardContent className="flex max-w-xl flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="seoTitle">Titel (± 50–60 tekens)</Label>
            <Input
              id="seoTitle"
              name="seoTitle"
              defaultValue={site.seoTitle}
              maxLength={120}
              placeholder="Oliebollen bestellen in Voorschoten | Lionsclub Voorschoten"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="seoDescription">Omschrijving (± 120–155 tekens)</Label>
            <Textarea
              id="seoDescription"
              name="seoDescription"
              defaultValue={site.seoDescription}
              maxLength={320}
              rows={3}
              placeholder="Bestel verse oliebollen en appelbeignets van Bakkerij Verhoog en haal ze op 31 december op in Voorschoten. De opbrengst gaat naar goede doelen."
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="shareDescription">Korte tekst bij delen (WhatsApp, Facebook)</Label>
            <p className="text-xs text-muted-foreground">
              De lichte tekst onder de foto als iemand een link deelt. WhatsApp toont daarvan maar ± 1–2 regels (± 60–80
              tekens) en kapt de rest af; houd hem dus kort. Leeg = de omschrijving hierboven.
            </p>
            <Input
              id="shareDescription"
              name="shareDescription"
              defaultValue={site.shareDescription}
              maxLength={200}
              placeholder="Bestel nu online en haal op 31 december op in Voorschoten."
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="seoImage">Deelafbeelding</Label>
            <p className="text-xs text-muted-foreground">
              De foto bij een gedeelde link (WhatsApp, Facebook) en in Google. Liggend, bij voorkeur ± 1200 × 630
              pixels. Alleen hiervoor: e-mails en PDF&apos;s veranderen niet. Leeg = de sfeerfoto of het clublogo.
            </p>
            <ImageInput id="seoImage" name="seoImage" currentUrl={site.seoImageUrl || null} />
            {site.seoImageUrl && (
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="seoImageRemove" className="size-4" />
                Deelafbeelding verwijderen
              </label>
            )}
          </div>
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

      <PartnerCard partner={site.partner} />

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
