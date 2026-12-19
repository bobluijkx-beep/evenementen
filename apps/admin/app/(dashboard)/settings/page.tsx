import {
  getMollieMode,
  hasMollieApiKey,
  getContactFormRecipients,
  getCartReminderText,
  getWhatsappShareMessageTemplate,
  getDashboardCostSettings,
  getEventFixedCosts,
  prisma,
} from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { MollieSettingsForm } from "./mollie-settings-form";
import { ContactFormRecipientsForm } from "./contact-form-recipients-form";
import { CartReminderForm } from "./cart-reminder-form";
import { WhatsappShareForm } from "./whatsapp-share-form";
import { DashboardCostsForm } from "./dashboard-costs-form";

export default async function SettingsPage() {
  const actor = await requireStaffRole(["ADMIN", "FINANCE"]);

  const [
    mode,
    hasTestKey,
    hasLiveKey,
    contactFormRecipients,
    cartReminderText,
    whatsappShareMessage,
    dashboardCosts,
    events,
  ] = await Promise.all([
    getMollieMode(actor.organizationId),
    hasMollieApiKey(actor.organizationId, "test"),
    hasMollieApiKey(actor.organizationId, "live"),
    getContactFormRecipients(actor.organizationId),
    getCartReminderText(actor.organizationId),
    getWhatsappShareMessageTemplate(actor.organizationId),
    getDashboardCostSettings(actor.organizationId),
    prisma.event.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { startsAt: "desc" },
      select: { id: true, name: true },
    }),
  ]);
  const eventsWithCosts = await Promise.all(
    events.map(async (e) => ({ ...e, fixedCents: await getEventFixedCosts(actor.organizationId, e.id) })),
  );

  return (
    <div className="flex flex-col gap-6">
      <MollieSettingsForm mode={mode} hasTestKey={hasTestKey} hasLiveKey={hasLiveKey} />
      <DashboardCostsForm
        online={dashboardCosts.online}
        stallCard={dashboardCosts.stallCard}
        events={eventsWithCosts}
      />
      <ContactFormRecipientsForm recipients={contactFormRecipients} />
      <CartReminderForm text={cartReminderText} />
      <WhatsappShareForm text={whatsappShareMessage} />
    </div>
  );
}
