import { notFound } from "next/navigation";
import { prisma, scopeEventsForActor, staffLoginUrl, qrCodeDataUrl } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { eventDays } from "@/lib/event-days";
import { PrintButton } from "./print-button";

export const metadata = { title: "QR-codes verkopers" };

/** Afdrukbare lijst: naam + persoonlijke QR-code per actieve verkoper (voor in de kraam); met ?day=YYYY-MM-DD
 * alleen de verkopers die op die dag zijn ingedeeld; met ?ids=… alleen de aangevinkte verkopers. */
export default async function SellerQrSheet({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ day?: string; ids?: string }>;
}) {
  const actor = await requireStaffRole(["ADMIN"]);
  const { eventId } = await params;
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) notFound();
  const { day: dayParam, ids: idsParam } = await searchParams;
  // ?ids=a,b,c: alleen deze (aangevinkte) verkopers, ook als ze op geen dag staan.
  const ids = (idsParam ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean)
    .slice(0, 500);
  const day = eventDays(event).find((d) => d.value === dayParam) ?? null;

  const staff = await prisma.stallStaff.findMany({
    where: {
      eventId,
      isActive: true,
      ...(day ? { days: { has: day.value } } : {}),
      ...(ids.length > 0 ? { id: { in: ids } } : {}),
    },
    orderBy: { name: "asc" },
  });
  const cards = await Promise.all(
    staff.map(async (s) => ({ id: s.id, name: s.name, qr: await qrCodeDataUrl(staffLoginUrl(s.token)) })),
  );

  return (
    <main className="mx-auto max-w-4xl p-6 print:p-0">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <div>
          <h1 className="text-2xl font-bold">
            QR-codes verkopers — {event.name}
            {day ? ` — ${day.label}` : ""}
          </h1>
          <p className="text-sm text-neutral-600">
            Scan je eigen code met de camera van je telefoon: de app opent op jouw naam (Scanner en Kraamverkoop).
          </p>
        </div>
        <PrintButton />
      </div>
      {day && (
        <p className="mb-4 text-xl font-bold capitalize">
          {day.label} · {cards.length} {cards.length === 1 ? "verkoper" : "verkopers"}
        </p>
      )}
      <div className="grid grid-cols-2 gap-6 sm:grid-cols-3">
        {cards.map((c) => (
          <div
            key={c.id}
            className="flex break-inside-avoid flex-col items-center gap-2 rounded-xl border border-neutral-300 p-4"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={c.qr} alt={`QR-code van ${c.name}`} className="size-44" />
            <p className="text-lg font-bold">{c.name}</p>
            <p className="text-xs text-neutral-500">
              {event.name}
              {day ? ` · ${day.short}` : ""}
            </p>
          </div>
        ))}
        {cards.length === 0 && (
          <p className="text-sm text-neutral-600">
            {day ? `Nog geen actieve verkopers ingedeeld op ${day.label}.` : "Nog geen actieve verkopers."}
          </p>
        )}
      </div>
      <p className="mt-6 text-xs text-neutral-500">
        Bewaar deze lijst bij de kraam. Kwijt of in verkeerde handen? Maak in de admin een nieuwe QR-code of zet de
        verkoper uit.
      </p>
    </main>
  );
}
