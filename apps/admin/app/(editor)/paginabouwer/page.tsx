import Link from "next/link";
import { redirect } from "next/navigation";
import { requireStaffRole } from "@/lib/require-role";
import { listActiveEvents } from "@/lib/admin-events";

export const metadata = { title: "Paginabouwer — Lionsclub Voorschoten" };

/** Menu-ingang "Paginabouwer": bij één actief evenement direct de bouwer daarvan, anders een keuze. */
export default async function PageBuilderIndex() {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const events = await listActiveEvents(actor);
  if (events.length === 1) redirect(`/paginabouwer/${events[0].id}`);

  return (
    <main className="mx-auto max-w-xl px-5 py-12">
      <Link href="/" className="text-sm text-neutral-600 hover:underline">
        ← Terug naar de admin
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Paginabouwer</h1>
      {events.length === 0 ? (
        <p className="mt-3 text-neutral-600">Er is geen actief evenement. Zet er een op actief bij Evenementen.</p>
      ) : (
        <>
          <p className="mt-1 text-neutral-600">Van welk evenement wil je de startpagina bewerken?</p>
          <ul className="mt-6 flex flex-col gap-3">
            {events.map((e) => (
              <li key={e.id}>
                <Link
                  href={`/paginabouwer/${e.id}`}
                  className="block rounded-lg border border-neutral-300 px-4 py-3 font-medium hover:border-neutral-500"
                >
                  {e.name}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
