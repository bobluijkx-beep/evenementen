import Link from "next/link";
import { redirect } from "next/navigation";
import { getScannerActor } from "@/lib/actor";
import { KasClient } from "./kas-client";

export const metadata = { title: "Kas" };

/** Kasboek van de kraam: alleen voor verkopers met het vinkje "Kasbeheer" (admin → Verkopers). */
export default async function KasPage() {
  const actor = await getScannerActor();
  if (!actor) redirect("/login");
  if (actor.kind !== "staff" || !actor.staff.canManageCash) {
    return (
      <main className="mx-auto max-w-md p-6 text-center">
        <p>Je hebt geen toegang tot de kas.</p>
        <Link href="/" className="mt-4 inline-block underline">
          Terug
        </Link>
      </main>
    );
  }
  return <KasClient staffName={actor.staff.name} eventName={actor.staff.event.name} />;
}
