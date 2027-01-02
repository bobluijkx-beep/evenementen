import Link from "next/link";
import { redirect } from "next/navigation";
import { getScannerActor } from "@/lib/actor";
import { ScannerClient } from "../scanner-client";

export default async function ScanPage() {
  const actor = await getScannerActor();
  if (!actor) redirect("/login");

  return (
    // Precies één scherm hoog (h-dvh): camera en uitslag passen zonder scrollen.
    <main className="mx-auto flex h-dvh max-w-md flex-col p-3">
      <div className="mb-3 flex shrink-0 items-center justify-between">
        <Link
          href="/"
          className="rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground shadow-sm"
        >
          ← Start
        </Link>
        <div className="flex items-center gap-2">
          <Link
            href="/scan/bestellingen"
            className="rounded-lg border border-border px-3 py-1.5 text-sm font-semibold shadow-sm"
          >
            Bestellingen
          </Link>
          <span className="max-w-32 truncate text-sm text-muted-foreground">{actor.label}</span>
        </div>
      </div>
      <ScannerClient />
    </main>
  );
}
