import Link from "next/link";
import { redirect } from "next/navigation";
import { getScannerActor } from "@/lib/actor";
import { ScannerClient } from "../scanner-client";

export default async function ScanPage() {
  const actor = await getScannerActor();
  if (!actor) redirect("/login");

  return (
    <main className="mx-auto max-w-md p-4">
      <div className="mb-4 flex items-center justify-between">
        <Link href="/" className="rounded-lg border border-border px-3 py-1.5 text-sm font-medium">
          ← Start
        </Link>
        <span className="text-sm text-muted-foreground">{actor.label}</span>
      </div>
      <ScannerClient />
    </main>
  );
}
