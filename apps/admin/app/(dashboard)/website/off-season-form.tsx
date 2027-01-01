"use client";

import { useActionState } from "react";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Textarea } from "@lions/ui";
import type { EventOffSeason } from "@lions/core/utils/event-site";
import { saveOffSeason, type SiteActionState } from "./actions";

const initialState: SiteActionState = {};

/** Rustmodus: buiten het seizoen alleen een startpagina met een mededeling. */
export function OffSeasonForm({ eventId, offSeason }: { eventId: string; offSeason: EventOffSeason }) {
  const [state, formAction, pending] = useActionState(saveOffSeason, initialState);
  return (
    <form action={formAction}>
      <input type="hidden" name="eventId" value={eventId} />
      <Card className={offSeason.enabled ? "border-amber-400" : undefined}>
        <CardHeader>
          <CardTitle>Rustmodus (buiten het seizoen) {offSeason.enabled ? "· staat AAN" : "· staat uit"}</CardTitle>
          <p className="text-sm text-muted-foreground">
            Aan = de website toont alleen de startpagina met onderstaande mededeling. Producten, winkelwagen, contact en
            eigen pagina&apos;s gaan naar die startpagina, en online bestellen kan niet. De pagina&apos;s uit de
            paginabouwer blijven bewaard en zijn weer zichtbaar zodra je de rustmodus uitzet.
          </p>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" name="offSeasonEnabled" defaultChecked={offSeason.enabled} className="size-4" />
            Rustmodus aan
          </label>
          <div className="flex flex-col gap-1">
            <Label htmlFor="offSeasonTitle">Kop</Label>
            <Input
              id="offSeasonTitle"
              name="offSeasonTitle"
              defaultValue={offSeason.title}
              className="max-w-xl"
              maxLength={120}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor="offSeasonText">Mededeling (een lege regel = nieuwe alinea)</Label>
            <Textarea
              id="offSeasonText"
              name="offSeasonText"
              defaultValue={offSeason.text}
              rows={7}
              className="max-w-xl"
            />
          </div>
          <div className="flex flex-wrap gap-4">
            <div className="flex flex-col gap-1">
              <Label htmlFor="offSeasonLinkLabel">Knop (optioneel)</Label>
              <Input
                id="offSeasonLinkLabel"
                name="offSeasonLinkLabel"
                defaultValue={offSeason.linkLabel}
                placeholder="bv. Meer over Lionsclub Voorschoten"
                className="w-72"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor="offSeasonLinkUrl">Link van de knop</Label>
              <Input
                id="offSeasonLinkUrl"
                name="offSeasonLinkUrl"
                defaultValue={offSeason.linkUrl}
                placeholder="https://..."
                className="w-72"
              />
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? "Opslaan…" : "Rustmodus opslaan"}
            </Button>
            {state.error && <p className="text-sm text-destructive">{state.error}</p>}
            {state.success && <p className="text-sm text-primary">Opgeslagen — direct zichtbaar op de website.</p>}
          </div>
        </CardContent>
      </Card>
    </form>
  );
}
