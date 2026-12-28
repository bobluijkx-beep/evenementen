"use client";

import { useActionState } from "react";
import { savePackingAction, type PackingActionState } from "./actions";

export function PackingForm({
  eventId,
  rules,
}: {
  eventId: string;
  rules: { productId: string; name: string; maxPerBox: number; group: string }[];
}) {
  const [state, action, pending] = useActionState<PackingActionState, FormData>(savePackingAction, {});
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="eventId" value={eventId} />
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            <th className="py-1.5 pr-2 font-medium">Product</th>
            <th className="px-2 py-1.5 text-right font-medium">Max per doos</th>
            <th className="py-1.5 pl-2 font-medium">Groep</th>
          </tr>
        </thead>
        <tbody>
          {rules.map((r) => (
            <tr key={r.productId} className="border-b last:border-0">
              <td className="py-2 pr-2">{r.name}</td>
              <td className="px-2 py-2 text-right">
                <input
                  name={`max_${r.productId}`}
                  type="number"
                  min={1}
                  max={500}
                  defaultValue={r.maxPerBox}
                  className="h-9 w-20 rounded-md border bg-background px-2 text-right tabular-nums"
                />
              </td>
              <td className="py-2 pl-2">
                <input
                  name={`group_${r.productId}`}
                  defaultValue={r.group}
                  className="h-9 w-32 rounded-md border bg-background px-2"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
        >
          {pending ? "Opslaan…" : "Opslaan"}
        </button>
        {state.ok && <p className="text-sm text-green-700">{state.ok}</p>}
        {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      </div>
    </form>
  );
}
