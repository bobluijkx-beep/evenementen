"use client";

import { useActionState, useState } from "react";
import { renderWithLayout, DEFAULT_LAYOUT_HTML } from "@lions/core/email/layout";
import {
  CAMPAIGN_PLACEHOLDERS,
  CANCELLATION_ONLY_PLACEHOLDERS,
  TICKET_ONLY_PLACEHOLDERS,
} from "@lions/core/email/placeholders";
import { Button, Input, Label, Select, Card, CardContent } from "@lions/ui";
import { HtmlEditor } from "../../content/emails/html-editor";
import { saveTemplate, type TemplateActionState } from "./actions";
import type { AdminEventOption } from "@/lib/admin-events";

const SAMPLE_VARS = {
  voornaam: "Jan",
  event_naam: "Black and White Party Night",
  aantal_tickets: "2",
  tijdslot: "10:30–11:00",
};

const PREVIEW_UNSUBSCRIBE_FOOTER =
  '<hr /><p style="font-size:12px;color:#888;">Wil je geen e-mails meer ontvangen? <a href="#">Afmelden</a>.</p>';

const initialState: TemplateActionState = {};

interface LayoutOption {
  id: string;
  name: string;
  bodyHtml: string;
  isDefault: boolean;
}

export function TemplateForm({
  template,
  layouts,
  customPlaceholderKeys = [],
  events,
}: {
  template?: {
    id: string;
    name: string;
    subject: string;
    bodyHtml: string;
    layoutId: string | null;
    eventId: string | null;
  };
  layouts: LayoutOption[];
  customPlaceholderKeys?: string[];
  events: AdminEventOption[];
}) {
  const [state, formAction, pending] = useActionState(saveTemplate, initialState);
  const [name, setName] = useState(template?.name ?? "");
  const [subject, setSubject] = useState(template?.subject ?? "");
  const [bodyHtml, setBodyHtml] = useState(template?.bodyHtml ?? "");
  const [layoutId, setLayoutId] = useState(template?.layoutId ?? "");
  const [eventId, setEventId] = useState(template?.eventId ?? "");

  // Alleen placeholders aanbieden die bij het gekoppelde evenement (of, bij een algemene template,
  // bij een van de actieve evenementen) iets betekenen: geen keuzelink zonder geannuleerd
  // evenement, geen ticketgegevens bij een productverkoop.
  const linked = events.find((e) => e.id === eventId);
  const scope = linked ? [linked] : events.filter((e) => e.isVisible);
  const placeholders = CAMPAIGN_PLACEHOLDERS.filter(
    (p) =>
      (scope.some((e) => e.isCancelled) || !CANCELLATION_ONLY_PLACEHOLDERS.includes(p)) &&
      (scope.some((e) => e.hasTickets) || !TICKET_ONLY_PLACEHOLDERS.includes(p)),
  );
  const [showPreview, setShowPreview] = useState(false);

  const selectedLayout = layouts.find((l) => l.id === layoutId);
  const layoutHtml = selectedLayout?.bodyHtml ?? layouts.find((l) => l.isDefault)?.bodyHtml ?? DEFAULT_LAYOUT_HTML;
  const preview = renderWithLayout({
    layoutHtml,
    content: { subject, bodyHtml: bodyHtml + PREVIEW_UNSUBSCRIBE_FOOTER },
    vars: SAMPLE_VARS,
  });

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction} className="flex flex-col gap-4">
        {template && <input type="hidden" name="id" value={template.id} />}

        <div className="flex flex-col gap-1">
          <Label htmlFor="name">Naam (intern, voor in de lijst)</Label>
          <Input id="name" type="text" name="name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="subject">Onderwerp</Label>
          <Input id="subject" type="text" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="eventId">Hoort bij evenement</Label>
          <Select
            id="eventId"
            name="eventId"
            value={eventId}
            onChange={(e) => setEventId(e.target.value)}
            className="max-w-xs"
          >
            <option value="">Algemeen (alle evenementen)</option>
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
                {e.isVisible ? "" : " (inactief)"}
              </option>
            ))}
          </Select>
          <p className="text-xs text-muted-foreground">
            Een template die bij een evenement hoort, verdwijnt uit de lijst en uit de keuze bij het versturen zodra dat
            evenement inactief is.
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="layoutId">Lay-out</Label>
          <Select
            id="layoutId"
            name="layoutId"
            value={layoutId}
            onChange={(e) => setLayoutId(e.target.value)}
            className="max-w-xs"
          >
            <option value="">
              {layouts.find((l) => l.isDefault) ? `Standaard (${layouts.find((l) => l.isDefault)?.name})` : "Standaard"}
            </option>
            {layouts.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor="bodyHtml">Inhoud (HTML)</Label>
          <HtmlEditor
            value={bodyHtml}
            onChange={setBodyHtml}
            placeholders={[...placeholders, ...customPlaceholderKeys]}
            rows={10}
            showSocialIcons
          />
          <input type="hidden" name="bodyHtml" value={bodyHtml} />
        </div>
        <p className="text-xs text-muted-foreground">
          Onder elke mail wordt automatisch een afmeldlink toegevoegd, dus dat hoef je hier niet zelf te doen. Wil je de
          link liever ergens anders in de tekst, gebruik dan zelf de {"{{afmeldlink}}"}-placeholder.
        </p>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending ? "Bezig…" : "Opslaan"}
          </Button>
          <Button type="button" variant="outline" onClick={() => setShowPreview((v) => !v)}>
            {showPreview ? "Voorbeeld verbergen" : "Voorbeeld tonen"}
          </Button>
          {state.error && <p className="text-sm text-destructive">{state.error}</p>}
        </div>
      </form>

      {showPreview && (
        <Card>
          <CardContent className="flex flex-col gap-2 p-0">
            <p className="px-4 pt-4 text-sm">
              <strong>Onderwerp:</strong> {preview.subject}
            </p>
            <iframe
              title="E-mailvoorbeeld"
              srcDoc={preview.bodyHtml}
              className="h-[500px] w-full rounded-b-lg border-0"
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
