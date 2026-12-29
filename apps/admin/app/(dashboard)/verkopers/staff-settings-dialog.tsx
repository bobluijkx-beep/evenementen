"use client";

import { useActionState, useEffect, useState } from "react";
import { Button, Dialog, DialogContent, DialogHeader, DialogTitle, Input, Label } from "@lions/ui";
import type { EventDay } from "@/lib/event-days";
import { deleteStaff, renewStaffCode, updateStaff, type StaffSettingsState } from "./actions";

interface Staff {
  id: string;
  name: string;
  isActive: boolean;
  days: string[];
  sales: number;
  canManageCash: boolean;
}

/** Instellingen van één verkoper in een venster: naam, aan/uit, dagen in de kraam, nieuwe QR-code, verwijderen. */
export function StaffSettingsDialog({ staff, days }: { staff: Staff; days: EventDay[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<StaffSettingsState, FormData>(updateStaff, {});
  useEffect(() => {
    if (state.savedAt) setOpen(false);
  }, [state.savedAt]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
        Instellingen
      </Button>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Verkoper: {staff.name}</DialogTitle>
        </DialogHeader>
        <form action={action} className="flex flex-col gap-4">
          <input type="hidden" name="staffId" value={staff.id} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`name-${staff.id}`}>Naam</Label>
            <Input id={`name-${staff.id}`} name="name" defaultValue={staff.name} maxLength={80} required />
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Staat in de kraam op</legend>
            {days.map((d) => (
              <label key={d.value} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="days" value={d.value} defaultChecked={staff.days.includes(d.value)} />
                {d.label}
              </label>
            ))}
            {days.length === 0 && <p className="text-sm text-muted-foreground">Het evenement heeft geen datum.</p>}
            <p className="text-xs text-muted-foreground">
              Bepaalt op welke QR-lijst per dag deze verkoper komt. De QR-code zelf werkt elke dag.
            </p>
          </fieldset>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              name="canManageCash"
              value="1"
              defaultChecked={staff.canManageCash}
              className="mt-1"
            />
            <span>
              Kasbeheer
              <span className="block text-xs text-muted-foreground">
                Mag in de kraam-app wisselgeld, afromen en de eindtelling invullen.
              </span>
            </span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="isActive" value="1" defaultChecked={staff.isActive} />
            Actief (uitgezet = de QR-code werkt niet meer)
          </label>
          {state.error && <p className="text-sm text-destructive">{state.error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Annuleren
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? "Opslaan…" : "Opslaan"}
            </Button>
          </div>
        </form>
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <form action={renewStaffCode}>
            <input type="hidden" name="staffId" value={staff.id} />
            <Button type="submit" variant="outline" size="sm" title="De oude QR-code werkt daarna niet meer">
              Nieuwe QR-code
            </Button>
          </form>
          <form
            action={deleteStaff}
            onSubmit={(e) => {
              const msg =
                staff.sales > 0
                  ? `${staff.name} heeft ${staff.sales} kraamverkopen en wordt daarom uitgezet in plaats van verwijderd. Doorgaan?`
                  : `${staff.name} verwijderen?`;
              if (!confirm(msg)) e.preventDefault();
            }}
          >
            <input type="hidden" name="staffId" value={staff.id} />
            <Button type="submit" variant="ghost" size="sm">
              Verwijderen
            </Button>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
