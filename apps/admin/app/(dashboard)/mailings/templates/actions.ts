"use server";

import { Prisma } from "@lions/db";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma, logAudit } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";

export interface TemplateActionState {
  error?: string;
}

/** Zelfde patroon als content/pages/actions.ts: één actie voor aanmaken én bewerken, die
 * aan een meegegeven verborgen "id"-veld ziet welke van de twee het is. */
export async function saveTemplate(_prevState: TemplateActionState, formData: FormData): Promise<TemplateActionState> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const id = String(formData.get("id") ?? "") || null;
  const name = String(formData.get("name") ?? "").trim();
  const subject = String(formData.get("subject") ?? "").trim();
  const bodyHtml = String(formData.get("bodyHtml") ?? "");
  const layoutId = String(formData.get("layoutId") ?? "") || null;
  const eventIdRaw = String(formData.get("eventId") ?? "") || null;

  if (!name) return { error: "Vul een naam in." };
  if (!subject) return { error: "Vul een onderwerp in." };
  if (!bodyHtml.trim()) return { error: "Vul een inhoud in." };

  const eventId = eventIdRaw
    ? ((
        await prisma.event.findFirst({
          where: { id: eventIdRaw, organizationId: actor.organizationId },
          select: { id: true },
        })
      )?.id ?? null)
    : null;

  if (id) {
    const existing = await prisma.mailingTemplate.findUnique({ where: { id } });
    if (!existing || existing.organizationId !== actor.organizationId) return { error: "Template niet gevonden." };

    // Ontwerp uit de e-mailbouwer alleen loslaten als de HTML zelf is aangepast; bij alleen een andere
    // naam, onderwerp of lay-out blijft het ontwerp (met het nieuwe onderwerp) bewaard.
    const keepDesign = existing.design !== null && bodyHtml === existing.bodyHtml;
    const design = keepDesign ? withSubject(existing.design, subject) : Prisma.DbNull;
    await prisma.mailingTemplate.update({
      where: { id },
      data: { name, subject, bodyHtml, layoutId, eventId, design },
    });
    await logAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: "mailing_template_updated",
      entityType: "mailing_template",
      entityId: id,
      metadata: { name },
    });
  } else {
    const created = await prisma.mailingTemplate.create({
      data: { organizationId: actor.organizationId, name, subject, bodyHtml, layoutId, eventId },
    });
    await logAudit({
      organizationId: actor.organizationId,
      actorUserId: actor.id,
      action: "mailing_template_created",
      entityType: "mailing_template",
      entityId: created.id,
      metadata: { name },
    });
  }

  redirect("/mailings/templates");
}

/** Onderwerp ook in het ontwerp van de e-mailbouwer zetten (daar staat het in root.props.subject). */
function withSubject(design: Prisma.JsonValue, subject: string): Prisma.InputJsonValue {
  const d = (design ?? {}) as { root?: { props?: Record<string, unknown> } };
  return { ...d, root: { ...d.root, props: { ...d.root?.props, subject } } } as Prisma.InputJsonValue;
}

/** Kopie van een template (bv. de vorige nieuwsbrief als basis voor een nieuwe); een ontworpen kopie
 * opent meteen in de e-mailbouwer. */
export async function duplicateTemplate(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const id = String(formData.get("id") ?? "");
  const existing = await prisma.mailingTemplate.findUnique({ where: { id } });
  if (!existing || existing.organizationId !== actor.organizationId) return;
  const name =
    String(formData.get("name") ?? "")
      .trim()
      .slice(0, 120) || `${existing.name} (kopie)`;

  const created = await prisma.mailingTemplate.create({
    data: {
      organizationId: actor.organizationId,
      name,
      subject: existing.subject,
      bodyHtml: existing.bodyHtml,
      layoutId: existing.layoutId,
      eventId: existing.eventId,
      design: existing.design ?? Prisma.DbNull,
    },
  });

  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "mailing_template_duplicated",
    entityType: "mailing_template",
    entityId: id,
    metadata: { name: existing.name, copyId: created.id, copyName: name },
  });

  revalidatePath("/mailings/templates");
  redirect(existing.design ? `/emailbouwer/mailing/${created.id}` : `/mailings/templates/${created.id}`);
}

/** Alleen de naam wijzigen (ontwerp en inhoud blijven ongemoeid). */
export async function renameTemplate(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "")
    .trim()
    .slice(0, 120);
  const existing = await prisma.mailingTemplate.findUnique({ where: { id } });
  if (!name || !existing || existing.organizationId !== actor.organizationId) return;
  await prisma.mailingTemplate.update({ where: { id }, data: { name } });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "mailing_template_renamed",
    entityType: "mailing_template",
    entityId: id,
    metadata: { from: existing.name, to: name },
  });
  revalidatePath("/mailings/templates");
}

export async function deleteTemplate(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN"]);
  const id = String(formData.get("id") ?? "");
  const existing = await prisma.mailingTemplate.findUnique({ where: { id } });
  if (!existing || existing.organizationId !== actor.organizationId) return;

  await prisma.mailingTemplate.delete({ where: { id } });

  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "mailing_template_deleted",
    entityType: "mailing_template",
    entityId: id,
    metadata: { name: existing.name },
  });

  revalidatePath("/mailings/templates");
}
