"use client";

import { useActionState, useEffect, useState } from "react";
import { Button, Input, Label } from "@lions/ui";
import { CAMPAIGN_CHANNEL_LABELS, CAMPAIGN_LINK_CHANNELS, type CampaignChannelKey } from "@lions/core/utils/campaign";
import {
  createCampaignLink,
  resetEventClicks,
  saveLinkWhatsappMessage,
  updateCampaignLink,
  type CampaignLinkActionState,
} from "./actions";

const initialState: CampaignLinkActionState = {};
const selectClass = "h-9 rounded-md border border-input bg-background px-3 text-sm";

export interface DestinationOption {
  value: string;
  label: string;
}

function Fields({
  destinations,
  defaults,
}: {
  destinations: DestinationOption[];
  defaults?: { channel: CampaignChannelKey; name: string; postedOn: string; destination: string };
}) {
  return (
    <div className="flex flex-wrap gap-4">
      <div className="flex flex-col gap-1">
        <Label>Kanaal</Label>
        <select name="channel" defaultValue={defaults?.channel ?? "INSTAGRAM"} className={`${selectClass} w-56`}>
          {/* Eigen mailings worden al vanzelf gemeten; alleen tonen bij een (oude) link die dat kanaal al heeft. */}
          {[...CAMPAIGN_LINK_CHANNELS, ...(defaults?.channel === "NEWSLETTER" ? (["NEWSLETTER"] as const) : [])].map(
            (c) => (
              <option key={c} value={c}>
                {CAMPAIGN_CHANNEL_LABELS[c]}
              </option>
            ),
          )}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <Label>Bericht</Label>
        <Input
          name="name"
          defaultValue={defaults?.name}
          placeholder="bv. Instagram-story appelbeignets"
          className="w-72"
          required
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label>Datum bericht</Label>
        <Input name="postedOn" type="date" defaultValue={defaults?.postedOn} className="w-40" />
      </div>
      <div className="flex flex-col gap-1">
        <Label>Link gaat naar</Label>
        <select
          name="destination"
          defaultValue={defaults?.destination ?? "/producten"}
          className={`${selectClass} w-60`}
        >
          {destinations.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function Feedback({ state }: { state: CampaignLinkActionState }) {
  if (state.error) return <p className="text-sm text-destructive">{state.error}</p>;
  if (state.success) return <p className="text-sm text-primary">{state.success}</p>;
  return null;
}

export function CreateLinkForm({ eventId, destinations }: { eventId: string; destinations: DestinationOption[] }) {
  const [state, formAction, pending] = useActionState(createCampaignLink, initialState);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="eventId" value={eventId} />
      <Fields destinations={destinations} />
      <p className="-mt-2 text-xs text-muted-foreground">
        Voor een mailing uit admin → Mailings hoef je geen link te maken: links naar de eigen website in de mailing
        worden bij het versturen vanzelf gemeten (onder Nieuwsbrief). Een nieuwsbrief of e-mail die iemand anders
        verstuurt, krijgt hier wél een eigen link (kanaal &quot;E-mail / nieuwsbrief van anderen&quot;).
      </p>
      <div className="flex flex-col gap-1">
        <Label>Korte code (optioneel)</Label>
        <Input name="code" placeholder="leeg = gemaakt van het bericht, bv. insta-15dec" className="w-72" />
        <p className="text-xs text-muted-foreground">
          Komt in de link: …/k/<em>code</em>. Na aanmaken niet meer te wijzigen (de QR-code kan al gedrukt zijn).
        </p>
      </div>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Aanmaken…" : "Link aanmaken"}
        </Button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function EditLinkForm({
  linkId,
  destinations,
  defaults,
}: {
  linkId: string;
  destinations: DestinationOption[];
  defaults: { channel: CampaignChannelKey; name: string; postedOn: string; destination: string };
}) {
  const [state, formAction, pending] = useActionState(updateCampaignLink, initialState);
  return (
    <form action={formAction} className="flex flex-col gap-3 rounded-lg bg-muted/40 p-3">
      <input type="hidden" name="linkId" value={linkId} />
      <Fields destinations={destinations} defaults={defaults} />
      <div className="flex items-center gap-3">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Opslaan…" : "Opslaan"}
        </Button>
        <Feedback state={state} />
      </div>
    </form>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          window.prompt("Kopieer de link:", text);
        }
      }}
    >
      {copied ? "Gekopieerd!" : "Kopieer link"}
    </Button>
  );
}

/** Verzendknop die eerst om bevestiging vraagt (klikken wissen). */
export function ConfirmSubmitButton({
  label,
  question,
  variant = "outline",
  className,
}: {
  label: string;
  question: string;
  variant?: "outline" | "ghost" | "destructive";
  className?: string;
}) {
  return (
    <Button
      type="submit"
      variant={variant}
      size="sm"
      className={className}
      onClick={(e) => {
        if (!window.confirm(question)) e.preventDefault();
      }}
    >
      {label}
    </Button>
  );
}

/** "Alle klikken op nul zetten": alleen na invullen van het eigen wachtwoord (tegen per ongeluk wissen). */
export function ResetEventClicksForm({ eventId, eventName }: { eventId: string; eventName: string }) {
  const [state, formAction, pending] = useActionState(resetEventClicks, {});
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (state.success) setOpen(false);
  }, [state]);
  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="outline" size="sm" className="text-destructive" onClick={() => setOpen(true)}>
          Alle klikken op nul zetten
        </Button>
        <span className="text-xs text-muted-foreground">
          Voor een schone start na het testen. Per link kan het ook (onder Bewerken).
        </span>
        {state.success && <span className="text-sm text-primary">{state.success}</span>}
      </div>
    );
  }
  return (
    <form action={formAction} className="flex max-w-md flex-col gap-2 rounded-lg border border-destructive/40 p-3">
      <input type="hidden" name="eventId" value={eventId} />
      <p className="text-sm">
        Alle klikken van alle campagnelinks én mailings van <strong>{eventName}</strong> wissen? Bestellingen en omzet
        blijven staan. Dit kan niet ongedaan worden gemaakt.
      </p>
      <Label htmlFor="reset-password">Jouw wachtwoord (waarmee je inlogt)</Label>
      <Input id="reset-password" name="password" type="password" autoComplete="current-password" required />
      {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      <div className="flex gap-2">
        <Button type="submit" variant="destructive" size="sm" disabled={pending}>
          {pending ? "Bezig…" : "Wissen"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Annuleren
        </Button>
      </div>
    </form>
  );
}

/** Volledig WhatsApp-bericht: de tekst met de campagnelink (achteraan als die er nog niet in staat). */
function withLink(text: string, url: string): string {
  const message = text.trim();
  if (!message) return url;
  return message.includes(url) ? message : `${message}\n${url}`;
}

/** WhatsApp-bericht per campagnelink: tekst aanpassen en bewaren, en in één klik WhatsApp openen met het
 * complete bericht (net als de WhatsApp-knop in de e-mailbouwer). De foto komt uit de voorvertoning van de
 * link (deelafbeelding van de website). */
export function WhatsappMessage({
  linkId,
  url,
  savedMessage,
  defaultMessage,
  canEdit,
}: {
  linkId: string;
  url: string;
  savedMessage: string;
  defaultMessage: string;
  canEdit: boolean;
}) {
  const [text, setText] = useState(savedMessage || defaultMessage);
  const [state, formAction, pending] = useActionState(saveLinkWhatsappMessage, {});
  const [copied, setCopied] = useState(false);
  const full = withLink(text, url);
  return (
    <form action={formAction} className="flex flex-col gap-2">
      <input type="hidden" name="linkId" value={linkId} />
      <Label htmlFor={`wa-${linkId}`}>
        Bericht (de link staat erin of komt er automatisch onder; de foto en titel verschijnen in WhatsApp als
        voorvertoning van de link)
      </Label>
      <textarea
        id={`wa-${linkId}`}
        name="message"
        rows={4}
        maxLength={1500}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      />
      <div className="flex flex-wrap items-center gap-2">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(full)}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-8 items-center rounded-md bg-[#25d366] px-3 text-sm font-semibold text-white hover:bg-[#1ebe5a]"
        >
          Open in WhatsApp
        </a>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(full);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              window.prompt("Kopieer het bericht:", full);
            }
          }}
        >
          {copied ? "Gekopieerd!" : "Kopieer bericht"}
        </Button>
        {canEdit && (
          <Button type="submit" variant="ghost" size="sm" disabled={pending}>
            {pending ? "Bezig…" : "Bericht bewaren"}
          </Button>
        )}
        {state.error && <span className="text-sm text-destructive">{state.error}</span>}
        {state.success && <span className="text-sm text-primary">{state.success}</span>}
      </div>
    </form>
  );
}
