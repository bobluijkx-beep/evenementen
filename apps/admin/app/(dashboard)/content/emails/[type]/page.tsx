import { notFound } from "next/navigation";
import { prisma, getDefaultEmailTemplate } from "@lions/core";
import type { EmailTemplateType } from "@lions/db";
import Link from "next/link";
import { Card, CardHeader, CardTitle, CardContent, buttonVariants } from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { EmailTemplateForm } from "../email-template-form";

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

export default async function EmailTemplateEditPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string }>;
  searchParams: Promise<{ eventId?: string }>;
}) {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const { type } = await params;
  const { eventId } = await searchParams;

  if (!VALID_TYPES.includes(type as EmailTemplateType)) notFound();
  const templateType = type as EmailTemplateType;

  const { selected: event } = await getSelectedEvent(actor, eventId);
  if (!event) notFound();
  if (templateType.startsWith("CANCELLATION_") && !event.isCancelled) notFound();
  // Zonder ticketproducten (productverkoop) geen ticket-placeholders en de productversie van de tekst.
  const hasTickets = (await prisma.product.count({ where: { eventId: event.id, kind: "TICKET" } })) > 0;

  const existing = await prisma.emailTemplate.findUnique({
    where: { eventId_type_language: { eventId: event.id, type: templateType, language: "nl" } },
  });
  const initial = existing ?? getDefaultEmailTemplate(templateType, { hasTickets });

  const [layouts, customPlaceholders] = await Promise.all([
    prisma.emailLayout.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, bodyHtml: true, isDefault: true },
    }),
    prisma.customPlaceholder.findMany({
      where: { organizationId: actor.organizationId },
      select: { key: true },
    }),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div>
            <p className="font-semibold">E-mailbouwer</p>
            <p className="text-sm text-muted-foreground">
              {existing?.design
                ? "Deze e-mail is ontworpen met de e-mailbouwer. Pas hem daar aan; HTML hieronder handmatig opslaan laat het ontwerp los."
                : "Ontwerp deze e-mail visueel met secties (kop, tekst, knop, besteloverzicht, afhaalinfo, ...)."}
            </p>
          </div>
          <Link
            href={`/emailbouwer/template/${templateType}?eventId=${event.id}`}
            className={buttonVariants({ size: "sm" })}
          >
            {existing?.design ? "Open de e-mailbouwer" : "Ontwerpen met de e-mailbouwer"}
          </Link>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>E-mailtemplate: {templateType}</CardTitle>
        </CardHeader>
        <CardContent>
          <EmailTemplateForm
            eventId={event.id}
            type={templateType}
            subject={initial.subject}
            bodyHtml={initial.bodyHtml}
            layoutId={existing?.layoutId ?? ""}
            layouts={layouts}
            customPlaceholderKeys={customPlaceholders.map((p) => p.key)}
            hasTickets={hasTickets}
          />
        </CardContent>
      </Card>
    </div>
  );
}
