"use client";

import { useActionState } from "react";
import { saveSlotConfigAction, type SlotActionState } from "./actions";

const input = "h-9 rounded-md border bg-background px-2 tabular-nums";

export function SlotConfigForm({
  eventId,
  config,
}: {
  eventId: string;
  config: {
    enabled: boolean;
    date: string;
    start: string;
    end: string;
    minutes: number;
    capacity: number;
    laterFrom: string;
  };
}) {
  const [state, action, pending] = useActionState<SlotActionState, FormData>(saveSlotConfigAction, {});
  return (
    <form action={action} className="flex flex-col gap-3 text-sm">
      <input type="hidden" name="eventId" value={eventId} />
      <label className="flex items-center gap-2 font-medium">
        <input type="checkbox" name="enabled" value="1" defaultChecked={config.enabled} /> Tijdslots voor afhalen aan
      </label>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1">
          Afhaaldatum
          <input type="date" name="date" defaultValue={config.date} className={input} />
        </label>
        <label className="flex flex-col gap-1">
          Van
          <input type="time" name="start" defaultValue={config.start} className={input} />
        </label>
        <label className="flex flex-col gap-1">
          Tot
          <input type="time" name="end" defaultValue={config.end} className={input} />
        </label>
        <label className="flex flex-col gap-1">
          Slot (minuten)
          <input
            type="number"
            name="minutes"
            min={5}
            max={240}
            defaultValue={config.minutes}
            className={`${input} w-24`}
          />
        </label>
        <label className="flex flex-col gap-1">
          Bestellingen per slot
          <input
            type="number"
            name="capacity"
            min={1}
            max={1000}
            defaultValue={config.capacity}
            className={`${input} w-24`}
          />
        </label>
        <label className="flex flex-col gap-1">
          Nieuwe bestellingen vanaf
          <input type="time" name="laterFrom" defaultValue={config.laterFrom} className={input} />
        </label>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-9 items-center rounded-md bg-primary px-4 font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Opslaan…" : "Opslaan"}
        </button>
        {state.ok && <p className="text-green-700">{state.ok}</p>}
        {state.error && <p className="text-red-700">{state.error}</p>}
      </div>
    </form>
  );
}
