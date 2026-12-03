import Link from "next/link";
import { notFound } from "next/navigation";
import type { Data } from "@puckeditor/core";
import { prisma, getEventPublicUrl } from "@lions/core";
import { emailStarter } from "@lions/ui/email-builder/server";
import { requireStaffRole } from "@/lib/require-role";
import { listAdminEvents } from "@/lib/admin-events";
import { createDesignedMailing } from "../../actions";
import { defaultAccentFor } from "../../accent";
import { MailingEmailEditor } from "./mailing-email-editor";

export const metadata = { title: "E-mailbouwer — Lionsclub Voorschoten" };

/** E-mailbouwer voor een mailingtemplate; /emailbouwer/mailing/nieuw vraagt eerst naam en evenement. */
export default async function MailingEmailBuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ fout?: string; opnieuw?: string }>;
}) {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const { id } = await params;
  const { fout, opnieuw } = await searchParams;

  if (id === "nieuw") {
    const events = await listAdminEvents(actor);
    return (
      <main className="mx-auto max-w-xl px-5 py-12">
        <Link href="/mailings/templates" className="text-sm text-neutral-600 hover:underline">
          ← Terug naar de templates
        </Link>
        <h1 className="mt-4 text-2xl font-bold">Nieuwe mailing ontwerpen</h1>
        <form action={createDesignedMailing} className="mt-6 flex flex-col gap-4">
          <label className="flex flex-col gap-1 text-sm">
            Naam (alleen voor jezelf, bv. &quot;Oliebollen — aankondiging&quot;)
            <input name="name" required className="rounded-md border border-neutral-300 px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Hoort bij evenement
            <select
              name="eventId"
              defaultValue={events.find((e) => e.isVisible)?.id ?? ""}
              className="rounded-md border border-neutral-300 px-3 py-2"
            >
              <option value="">Algemeen</option>
              {events.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                  {e.isVisible ? "" : " (inactief)"}
                </option>
              ))}
            </select>
          </label>
          {fout === "naam" && <p className="text-sm text-red-700">Vul een naam in.</p>}
          <button type="submit" className="w-fit rounded-md bg-neutral-900 px-4 py-2 text-sm font-semibold text-white">
            Verder naar de e-mailbouwer
          </button>
        </form>
      </main>
    );
  }

  const template = await prisma.mailingTemplate.findUnique({ where: { id }, include: { event: true } });
  if (!template || template.organizationId !== actor.organizationId) notFound();

  // Template zonder ontwerp maar met eigen HTML (gemaakt of bewerkt via het HTML-formulier): niet stilletjes
  // een leeg begin tonen, want Opslaan zou die HTML vervangen.
  if (template.design === null && template.bodyHtml.trim() !== "" && opnieuw !== "1") {
    return (
      <main className="mx-auto max-w-xl px-5 py-12">
        <Link href="/mailings/templates" className="text-sm text-neutral-600 hover:underline">
          ← Terug naar de templates
        </Link>
        <h1 className="mt-4 text-2xl font-bold">{template.name}</h1>
        <p className="mt-4 text-sm text-neutral-700">
          Deze template heeft geen ontwerp in de e-mailbouwer: hij is gemaakt of bewerkt als HTML. De e-mailbouwer zou
          daarom met een leeg begin openen, en Opslaan vervangt dan de huidige inhoud.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            href={`/mailings/templates/${template.id}`}
            className="rounded-md bg-neutral-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Bewerken als HTML
          </Link>
          <Link
            href={`/emailbouwer/mailing/${template.id}?opnieuw=1`}
            className="rounded-md border border-neutral-300 px-4 py-2 text-sm font-semibold"
          >
            Opnieuw ontwerpen in de e-mailbouwer
          </Link>
        </div>
      </main>
    );
  }

  const accent = defaultAccentFor(template.event?.theme);
  const initialData =
    (template.design as Data | null) ??
    emailStarter("mailing", {
      subject: template.subject,
      eventUrl: template.event ? getEventPublicUrl(template.event) : "https://",
      accent,
    });

  return (
    <MailingEmailEditor
      templateId={template.id}
      title={`Mailing — ${template.name}`}
      initialData={initialData}
      defaultAccent={accent}
    />
  );
}
