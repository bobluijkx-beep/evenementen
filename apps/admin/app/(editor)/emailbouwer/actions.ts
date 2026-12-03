"use server";

import { redirect } from "next/navigation";
import { prisma, logAudit, scopeEventsForActor, getEventPublicUrl, type AppUser } from "@lions/core";
import type { EmailTemplateType, Prisma } from "@lions/db";
import { compileEmail, emailStarter } from "@lions/ui/email-builder/server";
import { requireStaffRole } from "@/lib/require-role";
import { defaultAccentFor } from "./accent";

export interface EmailActionResult {
  ok: boolean;
  error?: string;
}

const VALID_TYPES: EmailTemplateType[] = [
  "ORDER_CONFIRMATION",
  "DONATION_CONFIRMATION",
  "PAYMENT_FAILED",
  "PAYMENT_REMINDER",
  "CANCELLED",
  "CANCELLATION_REFUND",
  "CANCELLATION_PARTIAL",
  "CANCELLATION_DONATE",
];

async function findEditableEvent(actor: AppUser, eventId: string) {
  const event = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  if (!event) return null;
  const [scoped] = await scopeEventsForActor(actor, [event]);
  return scoped ?? null;
}

function parseDesign(data: unknown): { design: Prisma.InputJsonValue; subject: string; bodyHtml: string } | null {
  if (typeof data !== "object" || data === null || !Array.isArray((data as { content?: unknown }).content)) return null;
  const json = JSON.stringify(data);
  if (json.length > 1_000_000) return null;
  const { subject, bodyHtml } = compileEmail(data);
  return { design: JSON.parse(json) as Prisma.InputJsonValue, subject, bodyHtml };
}

/** Ontwerp van een order-/annuleringsmail opslaan: ontwerp + verzendklare HTML + onderwerp. */
export async function saveEmailTemplateDesign(
  eventId: string,
  type: string,
  data: unknown,
): Promise<EmailActionResult> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const event = await findEditableEvent(actor, eventId);
  if (!event) return { ok: false, error: "Evenement niet gevonden." };
  if (!VALID_TYPES.includes(type as EmailTemplateType)) return { ok: false, error: "Onbekend soort e-mail." };
  const parsed = parseDesign(data);
  if (!parsed) return { ok: false, error: "Het ontwerp kon niet worden opgeslagen." };
  if (!parsed.subject)
    return { ok: false, error: "Vul het onderwerp in (klik op de achtergrond van de mail, rechts bovenaan)." };

  const template = await prisma.emailTemplate.upsert({
    where: { eventId_type_language: { eventId, type: type as EmailTemplateType, language: "nl" } },
    create: {
      eventId,
      type: type as EmailTemplateType,
      language: "nl",
      subject: parsed.subject,
      bodyHtml: parsed.bodyHtml,
      design: parsed.design,
    },
    update: { subject: parsed.subject, bodyHtml: parsed.bodyHtml, design: parsed.design },
  });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "email_template_designed",
    entityType: "email_template",
    entityId: template.id,
    metadata: { type },
  });
  return { ok: true };
}

/** Ontwerp van een mailingtemplate opslaan. */
export async function saveMailingDesign(templateId: string, data: unknown): Promise<EmailActionResult> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const existing = await prisma.mailingTemplate.findUnique({ where: { id: templateId } });
  if (!existing || existing.organizationId !== actor.organizationId)
    return { ok: false, error: "Template niet gevonden." };
  const parsed = parseDesign(data);
  if (!parsed) return { ok: false, error: "Het ontwerp kon niet worden opgeslagen." };
  if (!parsed.subject)
    return { ok: false, error: "Vul het onderwerp in (klik op de achtergrond van de mail, rechts bovenaan)." };

  await prisma.mailingTemplate.update({
    where: { id: templateId },
    data: { subject: parsed.subject, bodyHtml: parsed.bodyHtml, design: parsed.design },
  });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "mailing_template_designed",
    entityType: "mailing_template",
    entityId: templateId,
    metadata: { name: existing.name },
  });
  return { ok: true };
}

/** Nieuwe mailingtemplate met een startontwerp, daarna door naar de bouwer. */
export async function createDesignedMailing(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const name = String(formData.get("name") ?? "")
    .trim()
    .slice(0, 120);
  const eventIdRaw = String(formData.get("eventId") ?? "");
  if (!name) redirect("/emailbouwer/mailing/nieuw?fout=naam");
  const event = eventIdRaw ? await findEditableEvent(actor, eventIdRaw) : null;

  const design = emailStarter("mailing", {
    subject: name,
    eventUrl: event ? getEventPublicUrl(event) : "https://",
    accent: defaultAccentFor(event?.theme),
  });
  const { subject, bodyHtml } = compileEmail(design);
  const created = await prisma.mailingTemplate.create({
    data: {
      organizationId: actor.organizationId,
      name,
      subject,
      bodyHtml,
      design: design as unknown as Prisma.InputJsonValue,
      eventId: event?.id ?? null,
    },
  });
  redirect(`/emailbouwer/mailing/${created.id}`);
}
