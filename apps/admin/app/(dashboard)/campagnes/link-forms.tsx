"use client";

import { useActionState, useState } from "react";
import { Button, Input, Label } from "@lions/ui";
import { CAMPAIGN_CHANNELS, CAMPAIGN_CHANNEL_LABELS, type CampaignChannelKey } from "@lions/core/utils/campaign";
import { createCampaignLink, updateCampaignLink, type CampaignLinkActionState } from "./actions";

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
        <select name="channel" defaultValue={defaults?.channel ?? "INSTAGRAM"} className={`${selectClass} w-44`}>
          {CAMPAIGN_CHANNELS.map((c) => (
            <option key={c} value={c}>
              {CAMPAIGN_CHANNEL_LABELS[c]}
            </option>
          ))}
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
