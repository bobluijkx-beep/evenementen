"use client";

import { useActionState } from "react";
import { addCustomerAction, createInvoiceAction, emailInvoiceAction, type InvoiceFormState } from "./actions";

const initial: InvoiceFormState = {};
const input =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-lg outline-none focus:border-primary focus:ring-2 focus:ring-primary/30";
const labelCls = "flex flex-col gap-1 text-sm font-medium";

function CustomerFields() {
  return (
    <>
      <label className={labelCls}>
        Bedrijfsnaam of naam koper *
        <input name="customerName" required maxLength={150} autoComplete="organization" className={input} />
      </label>
      <label className={labelCls}>
        T.a.v. (optioneel)
        <input name="contactName" maxLength={150} autoComplete="name" className={input} />
      </label>
      <label className={labelCls}>
        Adres (optioneel)
        <textarea
          name="customerAddress"
          rows={3}
          maxLength={300}
          placeholder={"Straat 1\n2251 AA Voorschoten"}
          className={input}
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelCls}>
          Btw-nummer (optioneel)
          <input name="vatNumber" maxLength={30} autoCapitalize="characters" className={input} />
        </label>
        <label className={labelCls}>
          Referentie (optioneel)
          <input name="reference" maxLength={100} className={input} />
        </label>
      </div>
    </>
  );
}

/** Naam of bedrijf op een factuur zetten die zonder klantgegevens is gemaakt (optioneel, inklapbaar). */
export function AddCustomerForm({ invoiceId }: { invoiceId: string }) {
  const [state, action, pending] = useActionState(addCustomerAction, initial);
  return (
    <details className="rounded-2xl border border-border p-3">
      <summary className="cursor-pointer text-base font-semibold">Naam of bedrijf op de factuur (optioneel)</summary>
      <form action={action} className="mt-3 flex flex-col gap-3">
        <input type="hidden" name="invoiceId" value={invoiceId} />
        <CustomerFields />
        {state.error && <p className="rounded-xl bg-red-100 px-3 py-2 text-sm text-red-900">{state.error}</p>}
        <button
          type="submit"
          disabled={pending}
          className="flex min-h-14 items-center justify-center rounded-2xl bg-green-600 text-xl font-bold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
        >
          {pending ? "Bezig…" : "Op de factuur zetten"}
        </button>
      </form>
    </details>
  );
}

export function CreateInvoiceForm({ clientId }: { clientId: string }) {
  const [state, action, pending] = useActionState(createInvoiceAction, initial);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="clientId" value={clientId} />
      <CustomerFields />
      <label className={labelCls}>
        E-mailadres (optioneel: dan wordt de factuur meteen gemaild)
        <input
          name="email"
          type="email"
          maxLength={200}
          autoCapitalize="none"
          spellCheck={false}
          inputMode="email"
          className={input}
        />
      </label>
      {state.error && <p className="rounded-xl bg-red-100 px-3 py-2 text-sm text-red-900">{state.error}</p>}
      <button
        type="submit"
        disabled={pending}
        className="flex min-h-16 items-center justify-center rounded-2xl bg-green-600 text-2xl font-bold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
      >
        {pending ? "Bezig…" : "Factuur maken"}
      </button>
    </form>
  );
}

export function EmailInvoiceForm({ invoiceId, defaultEmail }: { invoiceId: string; defaultEmail: string }) {
  const [state, action, pending] = useActionState(emailInvoiceAction, initial);
  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="invoiceId" value={invoiceId} />
      <label className={labelCls}>
        Mailen naar
        <input
          name="email"
          type="email"
          required
          maxLength={200}
          defaultValue={defaultEmail}
          autoCapitalize="none"
          spellCheck={false}
          inputMode="email"
          placeholder="naam@bedrijf.nl"
          className={input}
        />
      </label>
      {state.error && <p className="rounded-xl bg-red-100 px-3 py-2 text-sm text-red-900">{state.error}</p>}
      {state.sent && (
        <p className="rounded-xl bg-green-100 px-3 py-2 text-sm text-green-900">Verstuurd naar {state.sent}.</p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="flex min-h-14 items-center justify-center rounded-2xl bg-primary text-xl font-bold text-primary-foreground shadow-sm active:scale-[0.98] disabled:opacity-50"
      >
        {pending ? "Versturen…" : "Factuur mailen"}
      </button>
    </form>
  );
}
