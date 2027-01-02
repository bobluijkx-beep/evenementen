import Link from "next/link";
import { redirect } from "next/navigation";
import {
  prisma,
  loadInvoiceSettings,
  invoiceSettingsComplete,
  parseAmsterdamDatetimeLocal,
  createStallInvoice,
} from "@lions/core";
import { getScannerActor } from "@/lib/actor";
import { CreateInvoiceForm } from "./invoice-forms";

export const metadata = { title: "Factuur kraambetaling" };
export const dynamic = "force-dynamic";

const euro = (c: number) => `€ ${(c / 100).toFixed(2).replace(".", ",")}`;
const time = (d: Date) =>
  d.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Amsterdam" });

function Shell({ children, back = "/kassa" }: { children: React.ReactNode; back?: string }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col gap-4 p-3">
      <div className="flex items-center justify-between gap-2 text-sm">
        <Link href={back} className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground shadow-sm">
          ← {back === "/kassa" ? "Kassa" : "Terug"}
        </Link>
        <h1 className="text-lg font-bold">Factuur kraambetaling</h1>
      </div>
      {children}
    </main>
  );
}

/** Factuur bij een kraamverkoop: kies de verkoop (vandaag, nieuwste eerst) en vul de gegevens van de koper in. */
export default async function InvoicePage({ searchParams }: { searchParams: Promise<{ verkoop?: string }> }) {
  const actor = await getScannerActor();
  if (!actor) redirect("/login");
  if (actor.kind !== "staff") {
    return (
      <Shell back="/">
        <p>Facturen maak je via de kassa van een verkoper (persoonlijke QR-code).</p>
      </Shell>
    );
  }
  const staff = actor.staff;
  const settings = await loadInvoiceSettings(staff.event.organizationId);
  if (!invoiceSettingsComplete(settings)) {
    return (
      <Shell>
        <p className="rounded-xl bg-amber-100 px-3 py-3 text-amber-900">
          Facturen zijn nog niet ingesteld. Vraag de penningmeester om de gegevens van de club in te vullen (admin →
          Instellingen → Facturen kraamverkoop).
        </p>
      </Shell>
    );
  }

  const { verkoop } = await searchParams;
  if (verkoop) {
    const sale = await prisma.stallSale.findUnique({
      where: { clientId: verkoop },
      include: { items: { include: { product: { select: { name: true, kind: true } } } }, invoice: true },
    });
    if (sale?.invoice && sale.eventId === staff.eventId) redirect(`/kassa/factuur/${sale.invoice.id}`);
    if (!sale || sale.eventId !== staff.eventId) {
      return (
        <Shell back="/kassa/factuur">
          <p className="rounded-xl bg-amber-100 px-3 py-3 text-amber-900">
            Deze verkoop staat nog niet op de server. Is er net geen internet geweest? Dan wordt hij vanzelf verstuurd
            zodra er weer verbinding is.
          </p>
          <Link
            prefetch={false}
            href={`/kassa/factuur?verkoop=${encodeURIComponent(verkoop)}`}
            className="flex min-h-14 items-center justify-center rounded-2xl border border-border text-lg font-semibold"
          >
            Opnieuw proberen
          </Link>
        </Shell>
      );
    }
    if (sale.voidedAt) {
      return (
        <Shell back="/kassa/factuur">
          <p className="rounded-xl bg-red-100 px-3 py-3 text-red-900">
            Deze verkoop is ongedaan gemaakt: daar kan geen factuur bij.
          </p>
        </Shell>
      );
    }
    // Gegevens van de koper niet verplicht (standaard): meteen de factuur maken en de QR-code tonen. Veilig bij
    // herhalen: één factuur per verkoop. (De links hierheen prefetchen niet, zodat er nooit vanzelf een ontstaat.)
    if (!settings.requireCustomerDetails) {
      const invoice = await createStallInvoice({
        saleId: sale.id,
        createdBy: staff.name,
        customer: { customerName: "" },
      });
      redirect(`/kassa/factuur/${invoice.id}`);
    }
    const lines = new Map<string, { label: string; quantity: number; cents: number }>();
    for (const i of sale.items) {
      const key = i.product.kind === "DONATION" ? "donatie" : i.productId;
      const l = lines.get(key) ?? {
        label: i.product.kind === "DONATION" ? "Donatie" : i.product.name,
        quantity: 0,
        cents: 0,
      };
      l.quantity += i.quantity;
      l.cents += i.lineCents;
      lines.set(key, l);
    }
    return (
      <Shell back="/kassa/factuur">
        <div className="rounded-2xl border border-border bg-card p-3">
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-sm text-muted-foreground">
              Verkoop van {time(sale.soldAt)} · {sale.paymentMethod === "CASH" ? "contant" : "pin"}
            </p>
            <p className="text-2xl font-bold tabular-nums">{euro(sale.totalCents)}</p>
          </div>
          <ul className="mt-1 text-sm">
            {[...lines.values()].map((l) => (
              <li key={l.label} className="flex justify-between gap-2">
                <span>{l.label === "Donatie" ? "Donatie" : `${l.quantity}× ${l.label}`}</span>
                <span className="tabular-nums">{euro(l.cents)}</span>
              </li>
            ))}
          </ul>
        </div>
        <CreateInvoiceForm clientId={sale.clientId} />
      </Shell>
    );
  }

  // Geen verkoop gekozen: de verkopen van vandaag van dit evenement (alle verkopers), nieuwste eerst.
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Amsterdam" });
  const sales = await prisma.stallSale.findMany({
    where: {
      eventId: staff.eventId,
      isVisible: true,
      voidedAt: null,
      soldAt: { gte: parseAmsterdamDatetimeLocal(`${today}T00:00`) },
    },
    orderBy: { soldAt: "desc" },
    take: 100,
    include: {
      items: { include: { product: { select: { name: true, kind: true } } } },
      invoice: { select: { id: true, number: true, customerName: true } },
    },
  });
  return (
    <Shell>
      <p className="text-center text-lg font-semibold">Voor welke verkoop?</p>
      <ul className="flex flex-col gap-2">
        {sales.map((s) => (
          <li key={s.id}>
            <Link
              prefetch={false}
              href={
                s.invoice
                  ? `/kassa/factuur/${s.invoice.id}`
                  : `/kassa/factuur?verkoop=${encodeURIComponent(s.clientId)}`
              }
              className="flex flex-col gap-0.5 rounded-2xl border border-border bg-card px-3 py-2 active:scale-[0.99]"
            >
              <span className="flex justify-between gap-2 font-semibold">
                <span>
                  {time(s.soldAt)} · {s.staffName}
                </span>
                <span className="tabular-nums">
                  {euro(s.totalCents)} {s.paymentMethod === "CASH" ? "contant" : "pin"}
                </span>
              </span>
              <span className="text-sm text-muted-foreground">
                {s.items
                  .map((i) =>
                    i.product.kind === "DONATION" ? `Donatie ${euro(i.lineCents)}` : `${i.quantity}× ${i.product.name}`,
                  )
                  .join(" · ")}
              </span>
              {s.invoice && (
                <span className="text-sm font-semibold text-green-700">
                  Factuur {s.invoice.number}
                  {s.invoice.customerName ? ` · ${s.invoice.customerName}` : ""}
                </span>
              )}
            </Link>
          </li>
        ))}
        {sales.length === 0 && (
          <li className="text-center text-sm text-muted-foreground">Vandaag nog geen verkopen in de kraam.</li>
        )}
      </ul>
    </Shell>
  );
}
