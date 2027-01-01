"use client";

import { useActionState } from "react";
import { Card, CardHeader, CardTitle, CardContent, Button } from "@lions/ui";
import { updateEvent, type EventActionState } from "./actions";
import { EventFormFields } from "./event-form-fields";

const initialState: EventActionState = {};

interface EventDefaults {
  id: string;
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
}

export function EditEventForm({ event }: { event: EventDefaults }) {
  const [state, formAction, pending] = useActionState(updateEvent, initialState);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {event.name}
          {!event.isVisible && <span className="ml-2 text-sm font-normal text-muted-foreground">(inactief)</span>}
          <span className="ml-2 text-sm font-normal text-muted-foreground">{event.startsAt.slice(0, 4)}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form action={formAction} className="flex flex-col gap-3">
          <input type="hidden" name="id" value={event.id} />
          <EventFormFields defaults={event} />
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
