const TZ = "Europe/Amsterdam";

export interface EventDay {
  /** "YYYY-MM-DD" (Nederlandse tijd). */
  value: string;
  /** bv. "woensdag 30 december" */
  label: string;
  /** bv. "wo 30 dec" */
  short: string;
}

const localDate = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: TZ });

export function dayLabel(value: string, short = false): string {
  const noon = new Date(`${value}T12:00:00Z`);
  return short
    ? noon.toLocaleDateString("nl-NL", { weekday: "short", day: "numeric", month: "short", timeZone: TZ })
    : noon.toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
}

/** Alle kalenderdagen van het evenement (begin t/m eind, Nederlandse tijd), maximaal 31. */
export function eventDays(event: { startsAt: Date; endsAt: Date | null }): EventDay[] {
  const first = localDate(event.startsAt);
  const last = localDate(event.endsAt && event.endsAt > event.startsAt ? event.endsAt : event.startsAt);
  const days: EventDay[] = [];
  for (let d = new Date(`${first}T12:00:00Z`); days.length < 31; d = new Date(d.getTime() + 86_400_000)) {
    const value = d.toISOString().slice(0, 10);
    if (value > last) break;
    days.push({ value, label: dayLabel(value), short: dayLabel(value, true) });
  }
  return days;
}
