import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { loadStallInvoice, stallInvoiceQrDataUrl, stallInvoiceUrl } from "@lions/core";
import { getScannerActor } from "@/lib/actor";
import { AddCustomerForm, EmailInvoiceForm } from "../invoice-forms";

export const metadata = { title: "Factuur" };
export const dynamic = "force-dynamic";

const euro = (c: number) => `€ ${(c / 100).toFixed(2).replace(".", ",")}`;

/** De gemaakte factuur: QR-code om hem op de eigen telefoon te openen, een downloadknop en mailen. */
export default async function InvoiceDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ gemaild?: string; gegevens?: string }>;
}) {
  const actor = await getScannerActor();
  if (!actor) redirect("/login");
  if (actor.kind !== "staff") redirect("/");
  const { id } = await params;
  const { gemaild, gegevens } = await searchParams;
  const invoice = await loadStallInvoice(id);
  if (!invoice || invoice.eventId !== actor.staff.eventId) notFound();
  const qr = await stallInvoiceQrDataUrl(invoice.id, invoice.event);
  const url = stallInvoiceUrl(invoice.id, invoice.event);

  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col gap-4 p-3">
      <div className="flex items-center justify-between gap-2 text-sm">
        <Link
          href="/kassa"
          className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground shadow-sm"
        >
          ← Kassa
        </Link>
        <Link href="/kassa/factuur" className="rounded-lg border border-border px-3 py-1.5 font-semibold">
          Andere factuur
        </Link>
      </div>

      <div className="rounded-2xl border-2 border-green-600 bg-green-50 p-3 text-center text-green-950">
        <p className="text-sm font-semibold uppercase">Factuur</p>
        <p className="text-3xl font-bold">{invoice.number}</p>
        <p className="text-lg">
          {invoice.customerName ? `${invoice.customerName} · ` : ""}
          {euro(invoice.totalCents)}
        </p>
      </div>
      {gemaild === "1" && invoice.emailedTo && (
        <p className="rounded-xl bg-green-100 px-3 py-2 text-sm text-green-900">Gemaild naar {invoice.emailedTo}.</p>
      )}
      {gegevens === "1" && (
        <p className="rounded-xl bg-green-100 px-3 py-2 text-sm text-green-900">
          Gegevens van de koper staan op de factuur. De QR-code en de mail geven nu deze versie.
        </p>
      )}
      {gemaild === "0" && (
        <p className="rounded-xl bg-red-100 px-3 py-2 text-sm text-red-900">
          De factuur is gemaakt, maar mailen lukte niet. Probeer het hieronder opnieuw of laat de QR-code scannen.
        </p>
      )}

      <div className="flex flex-col items-center gap-2 rounded-2xl border border-border bg-white p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={qr} alt="QR-code met de link naar de factuur" className="size-64" />
        <p className="text-center text-sm text-neutral-700">
          Laat de koper deze code scannen met de camera van de telefoon: de factuur opent als pdf.
        </p>
      </div>

      <EmailInvoiceForm invoiceId={invoice.id} defaultEmail={invoice.emailedTo ?? invoice.email ?? ""} />

      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="flex min-h-14 items-center justify-center rounded-2xl border-2 border-primary text-xl font-bold"
      >
        Factuur openen / downloaden
      </a>
      {!invoice.customerName && <AddCustomerForm invoiceId={invoice.id} />}
      {invoice.emailedTo && invoice.emailedAt && (
        <p className="text-center text-xs text-muted-foreground">
          Laatst gemaild naar {invoice.emailedTo} op{" "}
          {invoice.emailedAt.toLocaleString("nl-NL", {
            dateStyle: "short",
            timeStyle: "short",
            timeZone: "Europe/Amsterdam",
          })}
          .
        </p>
      )}
    </main>
  );
}
