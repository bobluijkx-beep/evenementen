import "server-only";
import { createEvent, type DateArray } from "ics";

function toDateArray(date: Date): DateArray {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate(), date.getHours(), date.getMinutes()];
}

export function generateIcsInvite(params: {
  eventName: string;
  description?: string;
  venue: string | null;
  startsAt: Date;
  endsAt: Date | null;
}): string {
  const { error, value } = createEvent({
    title: params.eventName,
    description: params.description,
    location: params.venue ?? undefined,
    start: toDateArray(params.startsAt),
    ...(params.endsAt ? { end: toDateArray(params.endsAt) } : { duration: { hours: 3 } }),
  });

  if (error || !value) {
    throw new Error(`ICS-bestand kon niet worden gegenereerd: ${error?.message ?? "onbekende fout"}`);
  }
  return value;
}

function toUtcDateArray(date: Date): DateArray {
  return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), date.getUTCHours(), date.getUTCMinutes()];
}

/** Agenda-afspraak voor het afhalen van een bestelling in het gekozen/toegewezen tijdslot. Tijden in UTC (los van
 * de tijdzone van de server), een vaste UID per bestelling (nogmaals versturen werkt de afspraak bij i.p.v. een
 * tweede te maken) en een herinnering een uur vooraf. */
export function generatePickupIcs(params: {
  uid: string;
  title: string;
  location?: string | null;
  description?: string;
  start: Date;
  minutes: number;
}): string {
  const { error, value } = createEvent({
    uid: params.uid,
    title: params.title,
    description: params.description,
    location: params.location ?? undefined,
    start: toUtcDateArray(params.start),
    startInputType: "utc",
    startOutputType: "utc",
    duration: { minutes: params.minutes },
    busyStatus: "FREE",
    productId: "lions-evenementen/afhalen",
    alarms: [{ action: "display", description: params.title, trigger: { hours: 1, before: true } }],
  });

  if (error || !value) {
    throw new Error(`ICS-bestand kon niet worden gegenereerd: ${error?.message ?? "onbekende fout"}`);
  }
  return value;
}
