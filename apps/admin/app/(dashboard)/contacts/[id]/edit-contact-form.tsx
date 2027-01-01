"use client";

import { useActionState } from "react";
import { AddressFields, Button, Input, Label } from "@lions/ui";
import { formatDutchName, normalizeCustomerPhone, normalizeEmail } from "@lions/core/utils/customer-format";
import { lookupContactAddress, updateContact, type ContactActionState } from "../actions";

const initialState: ContactActionState = {};

export function EditContactForm({
  contact,
}: {
  contact: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    street: string | null;
    houseNumber: string | null;
    houseNumberAddition: string | null;
    postcode: string | null;
    city: string | null;
  };
}) {
  const [state, formAction, pending] = useActionState(updateContact, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="id" value={contact.id} />
      <div className="flex flex-col gap-1">
        <Label htmlFor="name">Naam</Label>
        <Input
          id="name"
          type="text"
          name="name"
          defaultValue={contact.name}
          onBlur={(e) => (e.currentTarget.value = formatDutchName(e.currentTarget.value))}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="email">E-mailadres</Label>
        <Input
          id="email"
          type="email"
          name="email"
          defaultValue={contact.email}
          onBlur={(e) => (e.currentTarget.value = normalizeEmail(e.currentTarget.value))}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="phone">Telefoonnummer (optioneel)</Label>
        <Input
          id="phone"
          type="tel"
          name="phone"
          placeholder="0612345678"
          defaultValue={contact.phone ?? ""}
          onBlur={(e) => {
            const n = normalizeCustomerPhone(e.currentTarget.value);
            if (n) e.currentTarget.value = n;
          }}
          className="w-56"
        />
      </div>
      <fieldset className="flex flex-col gap-2 rounded-lg border border-border p-3">
        <legend className="px-1 text-xs font-medium text-muted-foreground">Adres (optioneel)</legend>
        <AddressFields lookup={lookupContactAddress} defaults={contact} formatName={formatDutchName} />
      </fieldset>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Bezig…" : "Opslaan"}
        </Button>
        {state.error && <p className="text-sm text-destructive">{state.error}</p>}
      </div>
    </form>
  );
}
