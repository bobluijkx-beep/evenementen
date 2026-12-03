import { notFound } from "next/navigation";
import type { Data } from "@puckeditor/core";
import { prisma, getEventPublicUrl } from "@lions/core";
import type { EmailTemplateType } from "@lions/db";
import { emailStarter, type EmailStarterKind } from "@lions/ui/email-builder/server";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { defaultAccentFor } from "../../accent";
import { TemplateEmailEditor } from "./template-email-editor";

export const metadata = { title: "E-mailbouwer — Lionsclub Voorschoten" };

const LABELS: Record<string, string> = {
  ORDER_CONFIRMATION: "Orderbevestiging",
  DONATION_CONFIRMATION: "Bedankmail donatie",
  PAYMENT_FAILED: "Betaling mislukt",
  PAYMENT_REMINDER: "Betaalherinnering",
  CANCELLED: "Bestelling geannuleerd",
  CANCELLATION_REFUND: "Annulering: terugbetaling",
  CANCELLATION_PARTIAL: "Annulering: deels doneren",
  CANCELLATION_DONATE: "Annulering: donatie",
};

/** E-mailbouwer voor een order-/annuleringsmail van één evenement. */
export default async function TemplateEmailBuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ type: string }>;
  searchParams: Promise<{ eventId?: string }>;
}) {
  const actor = await requireStaffRole(["ADMIN", "EDITOR"]);
  const { type } = await params;
  const { eventId } = await searchParams;
  if (!(type in LABELS)) notFound();
  const { selected: event } = await getSelectedEvent(actor, eventId);
  if (!event) notFound();

  const existing = await prisma.emailTemplate.findUnique({
    where: { eventId_type_language: { eventId: event.id, type: type as EmailTemplateType, language: "nl" } },
  });
  const hasTickets = (await prisma.product.count({ where: { eventId: event.id, kind: "TICKET" } })) > 0;
  const kind: EmailStarterKind =
    type === "ORDER_CONFIRMATION"
      ? hasTickets
        ? "order-tickets"
        : "order-product"
      : type === "DONATION_CONFIRMATION"
        ? "donation"
        : type === "PAYMENT_FAILED" || type === "PAYMENT_REMINDER"
          ? "payment-failed"
          : type === "CANCELLED"
            ? "cancelled"
            : "cancellation";
  const accent = defaultAccentFor(event.theme);
  const initialData =
    (existing?.design as Data | null | undefined) ??
    emailStarter(kind, {
      subject: existing?.subject ?? `${LABELS[type]} — {{event_naam}}`,
      eventUrl: getEventPublicUrl(event),
      accent,
    });

  return (
    <TemplateEmailEditor
      eventId={event.id}
      type={type}
      title={`${LABELS[type]} — ${event.name}`}
      backHref={`/content/emails/${type}?eventId=${event.id}`}
      initialData={initialData}
      defaultAccent={accent}
    />
  );
}
