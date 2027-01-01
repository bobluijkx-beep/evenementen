"use client";

import { useState } from "react";
import { Input, Label, Select } from "@lions/ui";
import { BODY_FONTS, HEADING_FONTS } from "@lions/core/utils/event-site";
import { HtmlEditor } from "../content/emails/html-editor";

export function EventFormFields({
  defaults,
}: {
  defaults?: {
    name: string;
    slug: string;
    domain: string;
    senderName: string;
    senderEmail: string;
    replyToEmail: string;
    description: string;
    venue: string;
    startsAt: string;
    endsAt: string;
    status: string;
    isVisible: boolean;
    repeatsYearly: boolean;
    deliveryEnabled: boolean;
    deliveryFee: string;
    deliveryFreeFrom: string;
    minOrder: string;
    deliveryPostcodes: string;
    onlineOrdersCloseAt: string;
    onlineOrdersClosedMessage: string;
    showOrderCountdown: boolean;
    orderCountdownStartsAt: string;
    primaryColor: string;
    backgroundColor: string;
    accentColor: string;
    donationColor: string;
    logoUrl: string;
    heroImageUrl: string;
    dark: boolean;
    preset: string;
    fontHeading: string;
    fontBody: string;
  };
}) {
  const d = defaults ?? {
    name: "",
    slug: "",
    domain: "",
    senderName: "",
    senderEmail: "",
    replyToEmail: "",
    description: "",
    venue: "",
    startsAt: "",
    endsAt: "",
    status: "DRAFT",
    isVisible: true,
    repeatsYearly: false,
    deliveryEnabled: false,
    deliveryFee: "",
    deliveryFreeFrom: "",
    minOrder: "",
    deliveryPostcodes: "",
    onlineOrdersCloseAt: "",
    onlineOrdersClosedMessage: "",
    showOrderCountdown: true,
    orderCountdownStartsAt: "",
    primaryColor: "#1d4ed8",
    backgroundColor: "#ffffff",
    accentColor: "#f59e0b",
    donationColor: "",
    logoUrl: "",
    heroImageUrl: "",
    dark: false,
    preset: "",
    fontHeading: "",
    fontBody: "",
  };

  const [description, setDescription] = useState(d.description);

  return (
    <div className="flex flex-wrap gap-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor="name">Naam</Label>
        <Input id="name" type="text" name="name" defaultValue={d.name} required className="w-64" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="slug">Slug (in de URL)</Label>
        <Input id="slug" type="text" name="slug" defaultValue={d.slug} required className="w-48" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="domain">Eigen domein (optioneel)</Label>
        <Input
          id="domain"
          type="text"
          name="domain"
          defaultValue={d.domain}
          placeholder="www.oliebollenlions.nl"
          className="w-64"
        />
        <p className="max-w-xs text-xs text-muted-foreground">
          Pas invullen als het domein in Vercel op &quot;Valid&quot; staat. Leeg = lionsfeest.nl/{d.slug || "slug"}.
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="senderName">Afzendernaam e-mail (optioneel)</Label>
        <Input
          id="senderName"
          type="text"
          name="senderName"
          defaultValue={d.senderName}
          placeholder="Oliebollen Lions Voorschoten"
          className="w-64"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="senderEmail">Afzenderadres e-mail (optioneel)</Label>
        <Input
          id="senderEmail"
          type="email"
          name="senderEmail"
          defaultValue={d.senderEmail}
          placeholder="bestellingen@oliebollenlions.nl"
          className="w-64"
        />
        <p className="max-w-xs text-xs text-muted-foreground">
          Het domein moet in Resend geverifieerd zijn. Zolang dat niet zo is, gaat de mail uit vanaf het standaardadres
          (met deze naam, en antwoorden naar dit adres). Leeg = standaardafzender.
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="replyToEmail">Antwoordadres e-mail (optioneel)</Label>
        <Input
          id="replyToEmail"
          type="email"
          name="replyToEmail"
          defaultValue={d.replyToEmail}
          placeholder="bv. het mailadres van de club"
          className="w-64"
        />
        <p className="max-w-xs text-xs text-muted-foreground">
          Waar het antwoord heen gaat als een koper op &quot;Beantwoorden&quot; klikt. Nodig als het afzenderadres zelf
          geen mailbox heeft. Leeg = antwoorden gaan naar het afzenderadres.
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="status">Status</Label>
        <Select id="status" name="status" defaultValue={d.status} className="w-40">
          <option value="DRAFT">DRAFT</option>
          <option value="PUBLISHED">PUBLISHED</option>
          <option value="ARCHIVED">ARCHIVED</option>
        </Select>
      </div>
      <div className="flex w-full flex-col gap-1">
        <Label htmlFor="description">Omschrijving</Label>
        <HtmlEditor value={description} onChange={setDescription} rows={4} />
        <input type="hidden" name="description" value={description} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="venue">Locatie</Label>
        <Input id="venue" type="text" name="venue" defaultValue={d.venue} className="w-48" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="startsAt">Start (datum/tijd)</Label>
        <Input
          id="startsAt"
          type="datetime-local"
          name="startsAt"
          defaultValue={d.startsAt}
          required
          className="w-56"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="endsAt">Einde (optioneel)</Label>
        <Input id="endsAt" type="datetime-local" name="endsAt" defaultValue={d.endsAt} className="w-56" />
      </div>
      <div className="flex items-end">
        <label htmlFor="isVisible" className="flex items-center gap-2 text-sm">
          <input
            id="isVisible"
            type="checkbox"
            name="isVisible"
            value="true"
            defaultChecked={d.isVisible}
            className="h-4 w-4 rounded border-input"
          />
          Actief
        </label>
        <label htmlFor="repeatsYearly" className="flex items-center gap-2 text-sm">
          <input
            id="repeatsYearly"
            type="checkbox"
            name="repeatsYearly"
            value="true"
            defaultChecked={d.repeatsYearly}
            className="h-4 w-4 rounded border-input"
          />
          Elk jaar terugkerend (gaat mee bij Instellingen → &quot;Zet volgend jaar klaar&quot;)
        </label>
      </div>
      <div className="flex w-full flex-col gap-1 rounded-lg border border-border p-3">
        <Label htmlFor="minOrder">Minimaal bestelbedrag (€)</Label>
        <Input
          id="minOrder"
          type="text"
          inputMode="decimal"
          name="minOrder"
          defaultValue={d.minOrder}
          placeholder="leeg = geen minimum"
          className="w-40"
        />
        <p className="text-xs text-muted-foreground">
          Online bestellingen moeten minimaal dit bedrag aan producten bevatten (na staffelkorting, zonder donaties en
          bezorgkosten). Een losse donatie kan altijd. Geldt niet voor de kraam.
        </p>
      </div>
      <div className="flex w-full flex-col gap-1 rounded-lg border border-border p-3">
        <label htmlFor="deliveryEnabled" className="flex items-center gap-2 text-sm font-medium">
          <input
            id="deliveryEnabled"
            type="checkbox"
            name="deliveryEnabled"
            value="true"
            defaultChecked={d.deliveryEnabled}
            className="h-4 w-4 rounded border-input"
          />
          Thuisbezorgen mogelijk
        </label>
        <p className="text-xs text-muted-foreground">
          Aan: bij afrekenen kiest de koper tussen afhalen en bezorgen aan huis. Bij bezorgen vragen we het adres
          (ingevuld via postcode en huisnummer). Uit: alleen afhalen.
        </p>
        <div className="mt-2 flex flex-wrap gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="deliveryFee">Bezorgkosten per bestelling (€)</Label>
            <Input
              id="deliveryFee"
              type="text"
              inputMode="decimal"
              name="deliveryFee"
              defaultValue={d.deliveryFee}
              placeholder="0,00 = gratis"
              className="w-40"
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="deliveryFreeFrom">Gratis bezorgen vanaf (€)</Label>
            <Input
              id="deliveryFreeFrom"
              type="text"
              inputMode="decimal"
              name="deliveryFreeFrom"
              defaultValue={d.deliveryFreeFrom}
              placeholder="leeg = nooit gratis"
              className="w-40"
            />
            <p className="max-w-[10rem] text-xs text-muted-foreground">Bestelbedrag zonder donaties.</p>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="deliveryPostcodes">Alleen bezorgen in postcodes</Label>
            <Input
              id="deliveryPostcodes"
              type="text"
              name="deliveryPostcodes"
              defaultValue={d.deliveryPostcodes}
              placeholder="bv. 2251-2253, 2235"
              className="w-80"
            />
            <p className="max-w-sm text-xs text-muted-foreground">
              Komma ertussen. Een cijfergroep (2252), een reeks (2251-2253) of een hele postcode (2252AB). Leeg = overal
              bezorgen.
            </p>
          </div>
        </div>
      </div>
      <div className="flex w-full flex-col gap-2 rounded-lg border border-border p-3">
        <p className="text-sm font-medium">Online bestellen sluiten</p>
        <p className="text-xs text-muted-foreground">
          Vanaf dit moment kan er niet meer online besteld worden en toont de website het bericht hieronder. De
          kraamverkoop (scanner-app) blijft gewoon werken. Leeg = online bestellen blijft open.
        </p>
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="onlineOrdersCloseAt">Online bestellen sluit op</Label>
            <Input
              id="onlineOrdersCloseAt"
              type="datetime-local"
              name="onlineOrdersCloseAt"
              defaultValue={d.onlineOrdersCloseAt}
              className="w-56"
            />
          </div>
          <label htmlFor="showOrderCountdown" className="flex items-center gap-2 pb-2 text-sm">
            <input
              id="showOrderCountdown"
              type="checkbox"
              name="showOrderCountdown"
              value="true"
              defaultChecked={d.showOrderCountdown}
              className="h-4 w-4 rounded border-input"
            />
            Aftelklok tonen (&quot;Online bestellen is nog 3 dagen en 5 uur mogelijk&quot;)
          </label>
          <div className="flex flex-col gap-1">
            <Label htmlFor="orderCountdownStartsAt">Aftelklok zichtbaar vanaf</Label>
            <Input
              id="orderCountdownStartsAt"
              type="datetime-local"
              name="orderCountdownStartsAt"
              defaultValue={d.orderCountdownStartsAt}
              className="w-56"
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Aftelklok zichtbaar vanaf: leeg = meteen zichtbaar; anders verschijnt de aftelklok vanzelf op dat moment.
        </p>
        <div className="flex flex-col gap-1">
          <Label htmlFor="onlineOrdersClosedMessage">Bericht als online bestellen gesloten is</Label>
          <textarea
            id="onlineOrdersClosedMessage"
            name="onlineOrdersClosedMessage"
            defaultValue={d.onlineOrdersClosedMessage}
            rows={2}
            maxLength={500}
            placeholder="Online bestellen is niet meer mogelijk. De oliebollenkraam is wel open t/m 31-12-2026 16:00 uur."
            className="w-full max-w-2xl rounded-md border border-input bg-transparent px-3 py-2 text-sm"
          />
          <p className="text-xs text-muted-foreground">
            Leeg = &quot;Online bestellen is niet meer mogelijk.&quot; Een link maak je zo: [de
            kraam](#waar-en-wanneer), [contact](/contact) of [website](https://...); **tekst** wordt vet.
          </p>
        </div>
      </div>
      <fieldset className="flex w-full flex-col gap-3 rounded-lg border border-border p-3">
        <legend className="px-1 text-xs font-medium text-muted-foreground">Huisstijl</legend>
        <div className="flex flex-col gap-1">
          <Label htmlFor="preset">Thema</Label>
          <Select id="preset" name="preset" defaultValue={d.preset} className="w-72">
            <option value="">Eigen kleuren (hieronder)</option>
            <option value="oud-en-nieuw">Oud en nieuw — middernachtblauw, goud, vuurwerk</option>
          </Select>
          <p className="text-xs text-muted-foreground">
            Een kant-en-klaar thema bepaalt alle kleuren; de kleuren en &quot;Donker thema&quot; hieronder tellen dan
            niet mee. Logo en sfeerfoto blijven gewoon werken.
          </p>
        </div>
        <div className="flex flex-wrap gap-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor="fontHeading">Lettertype koppen</Label>
            <Select id="fontHeading" name="fontHeading" defaultValue={d.fontHeading} className="w-64">
              <option value="">Standaard (Anton)</option>
              {HEADING_FONTS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="fontBody">Lettertype tekst</Label>
            <Select id="fontBody" name="fontBody" defaultValue={d.fontBody} className="w-64">
              <option value="">Standaard (Manrope)</option>
              {BODY_FONTS.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <label htmlFor="dark" className="flex items-center gap-2 text-sm">
          <input
            id="dark"
            type="checkbox"
            name="dark"
            value="true"
            defaultChecked={d.dark}
            className="h-4 w-4 rounded border-input"
          />
          Donker thema (donkere achtergrond, lichte tekst)
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Label htmlFor="primaryColor">Hoofdkleur</Label>
            <input
              id="primaryColor"
              type="color"
              name="primaryColor"
              defaultValue={d.primaryColor || "#1d4ed8"}
              className="h-8 w-10 rounded-md border border-input"
            />
          </div>
          <div className="flex items-center gap-2">
            {/* Een <input type="color"> kan geen "leeg" tonen — hij toont altijd een
                geldige hexkleur. Zonder deze checkbox zou élke keer opslaan (ook om een
                heel andere reden) een bewust ongezette achtergrondkleur alsnog vastleggen
                als #ffffff, wat bv. een donker thema stilletjes wit maakt. Alleen als
                bestuursleden 'm expliciet aanvinken wordt backgroundColor meegestuurd. */}
            <label htmlFor="useBackgroundColor" className="flex items-center gap-1.5 text-sm">
              <input
                id="useBackgroundColor"
                type="checkbox"
                name="useBackgroundColor"
                value="true"
                defaultChecked={!!d.backgroundColor}
                className="h-4 w-4 rounded border-input"
              />
              Achtergrondkleur
            </label>
            <input
              id="backgroundColor"
              type="color"
              name="backgroundColor"
              defaultValue={d.backgroundColor || "#ffffff"}
              className="h-8 w-10 rounded-md border border-input"
            />
          </div>
          <div className="flex items-center gap-2">
            <Label htmlFor="accentColor">Accentkleur</Label>
            <input
              id="accentColor"
              type="color"
              name="accentColor"
              defaultValue={d.accentColor || "#f59e0b"}
              className="h-8 w-10 rounded-md border border-input"
            />
          </div>
          <div className="flex items-center gap-2">
            {/* Zelfde aanpak als de achtergrondkleur: alleen opslaan als aangevinkt, anders blijft het
                donatieblok in de standaardkleur. */}
            <label htmlFor="useDonationColor" className="flex items-center gap-1.5 text-sm">
              <input
                id="useDonationColor"
                type="checkbox"
                name="useDonationColor"
                value="true"
                defaultChecked={!!d.donationColor}
                className="h-4 w-4 rounded border-input"
              />
              Kleur donatieblok
            </label>
            <input
              id="donationColor"
              type="color"
              name="donationColor"
              defaultValue={d.donationColor || "#eec05b"}
              className="h-8 w-10 rounded-md border border-input"
            />
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Kleur donatieblok: knoppen, rand en gloed van het donatieblok (winkelwagen, producten, paginabouwer). Niet
          aangevinkt = de standaard groenblauwe kleur.
        </p>
        <div className="flex flex-col gap-1">
          <Label htmlFor="logo">Logo (optioneel)</Label>
          {d.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.logoUrl} alt="" className="mb-1 h-16 w-auto rounded-md border border-input bg-black/20 p-1" />
          )}
          {d.logoUrl && (
            <label className="mb-1 flex items-center gap-2 text-sm">
              <input type="checkbox" name="logoRemove" className="size-4" />
              Logo verwijderen
            </label>
          )}
          <input id="logo" type="file" name="logo" accept="image/*" className="w-full max-w-md text-sm" />
          <p className="text-xs text-muted-foreground">Verschijnt gecentreerd onderaan de hero.</p>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="heroImage">Hero-afbeelding (optioneel)</Label>
          {d.heroImageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={d.heroImageUrl}
              alt=""
              className="mb-1 h-20 w-full max-w-md rounded-md border border-input object-cover"
            />
          )}
          {d.heroImageUrl && (
            <label className="mb-1 flex items-center gap-2 text-sm">
              <input type="checkbox" name="heroImageRemove" className="size-4" />
              Hero-afbeelding verwijderen
            </label>
          )}
          <input id="heroImage" type="file" name="heroImage" accept="image/*" className="w-full max-w-md text-sm" />
          <p className="text-xs text-muted-foreground">
            Verschijnt uitdovend op de achtergrond van de hero op de landingspagina van dit event.
          </p>
        </div>
      </fieldset>
    </div>
  );
}
