import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma, scopeEventsForActor, getEventPublicUrl, FIXED_EVENT_PAGES } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { createCustomPage, deleteCustomPage } from "../actions";

export const metadata = { title: "Paginabouwer — Lionsclub Voorschoten" };

const fmt = (d: Date) =>
  d.toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Amsterdam" });

/** Overzicht van alle te ontwerpen pagina's van één evenement: vaste pagina's, aanvullende secties
 * bij productoverzicht/winkelwagen/afrekenen, en eigen pagina's (aanmaken en verwijderen). */
export default async function EventPagesOverview({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: Promise<{ fout?: string }>;
}) {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const { eventId } = await params;
  const { fout } = await searchParams;
  const found = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  const [event] = found ? await scopeEventsForActor(actor, [found]) : [];
  if (!event) notFound();

  const pages = await prisma.eventPage.findMany({
    where: { eventId },
    select: { path: true, title: true, publishedAt: true, updatedAt: true },
    orderBy: { createdAt: "asc" },
  });
  const byPath = new Map(pages.map((p) => [p.path, p]));
  const custom = pages.filter((p) => !FIXED_EVENT_PAGES.some((f) => f.path === p.path));
  const siteUrl = getEventPublicUrl(event);

  const status = (path: string) => {
    const p = byPath.get(path);
    if (!p) return <span className="text-neutral-500">Nog niet ontworpen</span>;
    if (p.publishedAt) return <span className="text-green-700">Gepubliceerd {fmt(p.publishedAt)}</span>;
    return <span className="text-amber-700">Concept (nog niet live)</span>;
  };

  return (
    <main className="mx-auto max-w-3xl px-5 py-10">
      <Link href="/" className="text-sm text-neutral-600 hover:underline">
        ← Terug naar de admin
      </Link>
      <h1 className="mt-4 text-2xl font-bold">Pagina&apos;s van {event.name}</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Website:{" "}
        <a href={siteUrl} target="_blank" rel="noreferrer" className="underline">
          {siteUrl.replace(/^https?:\/\//, "")}
        </a>
      </p>

      <h2 className="mt-8 text-sm font-semibold tracking-wide text-neutral-500 uppercase">Vaste pagina&apos;s</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {FIXED_EVENT_PAGES.map((p) => (
          <li
            key={p.path || "home"}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-300 px-4 py-3"
          >
            <div>
              <p className="font-medium">{p.label}</p>
              <p className="text-xs text-neutral-500">{p.description}</p>
              <p className="mt-1 text-xs">{status(p.path)}</p>
            </div>
            <Link
              href={`/paginabouwer/${eventId}/bewerken?pad=${encodeURIComponent(p.path)}`}
              className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-neutral-700"
            >
              {byPath.has(p.path) ? "Bewerken" : "Ontwerpen"}
            </Link>
          </li>
        ))}
      </ul>

      <h2 className="mt-8 text-sm font-semibold tracking-wide text-neutral-500 uppercase">Eigen pagina&apos;s</h2>
      <ul className="mt-3 flex flex-col gap-2">
        {custom.map((p) => (
          <li
            key={p.path}
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-300 px-4 py-3"
          >
            <div>
              <p className="font-medium">{p.title}</p>
              <p className="text-xs text-neutral-500">
                {siteUrl.replace(/^https?:\/\//, "")}/{p.path}
              </p>
              <p className="mt-1 text-xs">{status(p.path)}</p>
            </div>
            <div className="flex items-center gap-2">
              <form action={deleteCustomPage}>
                <input type="hidden" name="eventId" value={eventId} />
                <input type="hidden" name="path" value={p.path} />
                <button
                  type="submit"
                  className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm hover:bg-neutral-100"
                >
                  Verwijderen
                </button>
              </form>
              <Link
                href={`/paginabouwer/${eventId}/bewerken?pad=${encodeURIComponent(p.path)}`}
                className="rounded-md bg-neutral-900 px-3 py-1.5 text-sm font-semibold text-white hover:bg-neutral-700"
              >
                Bewerken
              </Link>
            </div>
          </li>
        ))}
        {custom.length === 0 && <li className="text-sm text-neutral-500">Nog geen eigen pagina&apos;s.</li>}
      </ul>

      <form
        action={createCustomPage}
        className="mt-4 flex flex-wrap items-end gap-3 rounded-lg border border-dashed border-neutral-400 p-4"
      >
        <input type="hidden" name="eventId" value={eventId} />
        <label className="flex flex-col gap-1 text-sm">
          Titel
          <input
            name="title"
            required
            placeholder="bv. Zakelijk bestellen"
            className="w-56 rounded-md border border-neutral-300 px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Adres (optioneel)
          <input
            name="path"
            placeholder="bv. zakelijk"
            className="w-44 rounded-md border border-neutral-300 px-3 py-2"
          />
        </label>
        <button
          type="submit"
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700"
        >
          + Nieuwe pagina
        </button>
        {fout === "adres" && (
          <p className="w-full text-sm text-red-700">
            Vul een titel in; het adres mag geen bestaande pagina (producten, contact, …) zijn.
          </p>
        )}
        {fout === "bestaat" && <p className="w-full text-sm text-red-700">Er is al een pagina met dit adres.</p>}
        <p className="w-full text-xs text-neutral-500">
          Een eigen pagina komt op {siteUrl.replace(/^https?:\/\//, "")}/&lt;adres&gt;. Zet hem daarna in het menu via
          Website → Kopbalk.
        </p>
      </form>
    </main>
  );
}
