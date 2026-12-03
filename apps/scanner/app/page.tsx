import Link from "next/link";
import { redirect } from "next/navigation";
import { ScanLine, ShoppingBasket } from "lucide-react";
import { Button } from "@lions/ui";
import { getScannerActor } from "@/lib/actor";
import { signOut, staffSignOut } from "./actions/auth";
import { InstallButton } from "./install-button";

/** Startscherm: kies Scanner (tickets en afhaalbewijzen) of Kraamverkoop (kassa). Verkopers komen
 * hier via hun QR-code, beheerders/deurpersoneel via de inlog. */
export default async function StartPage() {
  const actor = await getScannerActor();
  if (!actor) redirect("/login");

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">Ingelogd als</p>
          <p className="font-semibold">{actor.label}</p>
          {actor.kind === "staff" && <p className="text-xs text-muted-foreground">{actor.staff.event.name}</p>}
        </div>
        <form action={actor.kind === "staff" ? staffSignOut : signOut}>
          <Button type="submit" variant="outline" size="sm">
            Afmelden
          </Button>
        </form>
      </div>

      <Link
        href="/scan"
        className="flex flex-1 flex-col items-center justify-center gap-2 rounded-3xl bg-primary p-5 text-2xl font-bold text-primary-foreground shadow-lg active:scale-[0.99]"
      >
        <ScanLine aria-hidden className="size-14" />
        Scanner
        <span className="text-sm font-normal opacity-90">Tickets en afhaalbewijzen</span>
      </Link>
      {actor.kind === "staff" ? (
        <Link
          href="/kassa"
          className="flex flex-1 flex-col items-center justify-center gap-2 rounded-3xl bg-amber-500 p-5 text-2xl font-bold text-black shadow-lg active:scale-[0.99]"
        >
          <ShoppingBasket aria-hidden className="size-14" />
          Kraamverkoop
          <span className="text-sm font-normal opacity-80">Verkoop in de kraam registreren</span>
        </Link>
      ) : (
        <p className="rounded-2xl border border-border p-4 text-center text-sm text-muted-foreground">
          De kraamverkoop opent via de persoonlijke QR-code van een verkoper (admin → Verkopers).
        </p>
      )}
      <InstallButton staffCode={actor.kind === "staff" ? actor.staff.token : null} />
    </main>
  );
}
