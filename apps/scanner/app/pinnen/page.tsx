import Link from "next/link";
import { redirect } from "next/navigation";
import { getMollieMode, listMollieTerminals, prisma, type MollieTerminal } from "@lions/core";
import { getScannerActor } from "@/lib/actor";
import { linkPhoneAction, unlinkPhoneAction } from "./actions";

export const metadata = { title: "Pinnen instellen" };
export const dynamic = "force-dynamic";

const TZ = "Europe/Amsterdam";
const when = (d: Date | string) =>
  new Date(d).toLocaleString("nl-NL", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TZ,
  });
/** De losse Tap-terminal heeft merk "Tap"; al het andere is een telefoon met Tap to Pay. */
const isPhone = (t: MollieTerminal) => t.brand !== "Tap";
const label = (t: MollieTerminal) => t.description || [t.brand, t.model].filter(Boolean).join(" ") || "Telefoon";

/** Pinnen instellen door de verkoper zelf: de telefoon met Tap to Pay koppelen aan de kassa en zien of de verbinding
 * met Mollie in orde is. */
export default async function PosSetupPage({
  searchParams,
}: {
  searchParams: Promise<{ gekoppeld?: string; fout?: string }>;
}) {
  const actor = await getScannerActor();
  if (!actor) redirect("/login");
  if (actor.kind !== "staff") redirect("/");
  const staff = actor.staff;
  const { gekoppeld, fout } = await searchParams;
  const orgId = staff.event.organizationId;

  const [mode, terminals, colleagues, lastPaid] = await Promise.all([
    getMollieMode(orgId).catch(() => null),
    listMollieTerminals(orgId).catch(() => null),
    prisma.stallStaff.findMany({
      where: { eventId: staff.eventId, usePosTerminal: true, posTerminalId: { not: null }, id: { not: staff.id } },
      select: { name: true, posTerminalId: true },
    }),
    staff.posTerminalId
      ? prisma.stallPosPayment.findFirst({
          where: { terminalId: staff.posTerminalId, status: "paid" },
          orderBy: { createdAt: "desc" },
          select: { createdAt: true },
        })
      : null,
  ]);
  const linked = staff.usePosTerminal && staff.posTerminalId ? staff.posTerminalId : null;
  const mine = linked ? (terminals?.find((t) => t.id === linked) ?? null) : null;
  const phones = (terminals ?? []).filter(isPhone).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const recent = Date.now() - 2 * 60 * 60 * 1000;

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 p-3">
      <div className="flex items-center justify-between gap-2 text-sm">
        <Link href="/" className="rounded-lg bg-primary px-3 py-1.5 font-semibold text-primary-foreground shadow-sm">
          ← Start
        </Link>
        <h1 className="text-lg font-bold">Pinnen instellen</h1>
      </div>

      {gekoppeld && (
        <p className="rounded-xl bg-green-100 px-3 py-2 text-sm text-green-900">
          Gekoppeld. Kies in de kassa voortaan Kaart: het bedrag gaat dan vanzelf naar je telefoon.
        </p>
      )}
      {fout && <p className="rounded-xl bg-red-100 px-3 py-2 text-sm text-red-900">{fout}</p>}

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="font-bold">Jouw koppeling</h2>
        {linked ? (
          <>
            <p className="mt-1 text-lg">{mine ? label(mine) : "Telefoon"}</p>
            {terminals === null ? (
              <p className="mt-2 rounded-lg bg-amber-100 px-2 py-1 text-sm text-amber-900">
                Mollie is nu niet bereikbaar; de verbinding kan niet gecontroleerd worden.
              </p>
            ) : !mine ? (
              <p className="mt-2 rounded-lg bg-red-100 px-2 py-1 text-sm text-red-900">
                Deze telefoon staat niet (meer) bij Mollie. Koppel hem opnieuw in de app Tap to Pay en kies hem
                hieronder.
              </p>
            ) : mine.status === "active" ? (
              <p className="mt-2 rounded-lg bg-green-100 px-2 py-1 text-sm font-semibold text-green-900">
                ✓ Verbonden met Mollie
              </p>
            ) : (
              <p className="mt-2 rounded-lg bg-amber-100 px-2 py-1 text-sm text-amber-900">
                Mollie meldt: {mine.status}. Open de app Tap to Pay en rond het koppelen daar af.
              </p>
            )}
            <p className="mt-2 text-sm text-muted-foreground">
              {lastPaid
                ? `Laatste geslaagde pinbetaling: ${when(lastPaid.createdAt)}.`
                : "Nog geen pinbetaling gedaan."}
            </p>
            <form action={unlinkPhoneAction} className="mt-3">
              <button
                type="submit"
                className="flex min-h-12 w-full items-center justify-center rounded-2xl border-2 border-foreground/25 text-lg font-bold"
              >
                Ontkoppelen (pinnen op een los apparaat)
              </button>
            </form>
          </>
        ) : (
          <p className="mt-1 text-sm text-muted-foreground">
            Nog niet gekoppeld. Pin je op een los apparaat, dan tik je na het pinnen zelf op Betaling gelukt.
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-border bg-card p-4">
        <h2 className="font-bold">{linked ? "Andere telefoon koppelen" : "Je telefoon koppelen"}</h2>
        <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
          <li>Installeer de app van Mollie voor Tap to Pay (App Store of Google Play).</li>
          <li>Open de app en koppel hem met de koppelcode van de club (vraag de beheerder om de QR-poster).</li>
          <li>Kom terug naar dit scherm, tik op Vernieuwen en kies hieronder jouw telefoon.</li>
        </ol>
        <Link
          href="/pinnen"
          prefetch={false}
          className="mt-3 flex min-h-12 items-center justify-center rounded-2xl border-2 border-foreground/25 text-lg font-bold"
        >
          Vernieuwen
        </Link>
        <ul className="mt-3 flex flex-col gap-2">
          {phones.map((t) => {
            const others = colleagues.filter((c) => c.posTerminalId === t.id).map((c) => c.name);
            const isMine = t.id === linked;
            return (
              <li key={t.id} className="rounded-xl border border-border p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{label(t)}</span>
                  {+new Date(t.createdAt) > recent && (
                    <span className="shrink-0 rounded-md bg-green-100 px-2 py-0.5 text-xs font-bold text-green-900">
                      Nieuw
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Aangemeld bij Mollie: {when(t.createdAt)}
                  {t.status !== "active" ? ` · ${t.status}` : ""}
                  {others.length > 0 ? ` · ook gekoppeld aan ${others.join(", ")}` : ""}
                </p>
                {isMine ? (
                  <p className="mt-2 text-sm font-semibold text-green-800">Dit is jouw telefoon.</p>
                ) : (
                  <form action={linkPhoneAction} className="mt-2">
                    <input type="hidden" name="terminalId" value={t.id} />
                    <button
                      type="submit"
                      className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-green-600 text-lg font-bold text-white shadow-sm active:scale-[0.98]"
                    >
                      Dit is mijn telefoon
                    </button>
                  </form>
                )}
              </li>
            );
          })}
          {terminals !== null && phones.length === 0 && (
            <li className="text-center text-sm text-muted-foreground">
              {mode === "test"
                ? "Mollie staat in testmodus: daarin zijn geen telefoons te koppelen."
                : "Nog geen telefoon bij Mollie aangemeld. Koppel eerst de app Tap to Pay (stap 2)."}
            </li>
          )}
          {terminals === null && (
            <li className="text-center text-sm text-muted-foreground">
              Mollie is nu niet bereikbaar. Probeer het zo opnieuw.
            </li>
          )}
        </ul>
      </section>

      <section className="rounded-2xl border border-border bg-card p-4 text-sm">
        <h2 className="font-bold">Zo blijft het pinnen stabiel</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>Laat de app Tap to Pay open staan (op de achtergrond is goed), sluit hem niet af.</li>
          <li>Zet meldingen van de Mollie-app aan: het bedrag komt binnen als melding.</li>
          <li>Android: zet batterijbesparing uit voor de Mollie-app.</li>
          <li>
            Komt een bedrag niet aan? Tik in de kassa op Opnieuw sturen: de oude betaling wordt eerst afgebroken, de
            klant betaalt nooit twee keer.
          </li>
        </ul>
      </section>
    </main>
  );
}
