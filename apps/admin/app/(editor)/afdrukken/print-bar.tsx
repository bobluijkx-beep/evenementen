"use client";

import Link from "next/link";

/** Balk boven een afdrukpagina (niet mee afgedrukt): terug, afdrukken en een tip voor de printinstellingen. */
export function PrintBar({ title, backHref, tip }: { title: string; backHref: string; tip?: string }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 print:hidden">
      <div>
        <Link href={backHref} className="text-sm text-neutral-600 underline underline-offset-2">
          ← Terug naar Afdrukken
        </Link>
        <h1 className="text-2xl font-bold">{title}</h1>
        {tip && <p className="max-w-2xl text-sm text-neutral-600">{tip}</p>}
      </div>
      <button
        type="button"
        onClick={() => window.print()}
        className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700"
      >
        Afdrukken
      </button>
    </div>
  );
}
