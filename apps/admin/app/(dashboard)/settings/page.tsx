import {
  getMollieMode,
  hasMollieApiKey,
  getContactFormRecipients,
  getCartReminderText,
  getWhatsappShareMessageTemplate,
  getDashboardCostSettings,
  getEventFixedCosts,
  prisma,
  loadEventYearInfo,
  loadPowderedSugarConfig,
  countsForPowderedSugar,
  loadInvoiceSettings,
} from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { MollieSettingsForm } from "./mollie-settings-form";
import { ContactFormRecipientsForm } from "./contact-form-recipients-form";
import { CartReminderForm } from "./cart-reminder-form";
import { WhatsappShareForm } from "./whatsapp-share-form";
import { DashboardCostsForm } from "./dashboard-costs-form";
import { WorkingYearForm } from "./working-year-form";
import { PowderedSugarForm } from "./powdered-sugar-form";
import { InvoiceSettingsForm } from "./invoice-settings-form";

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
    yearInfo,
    invoiceSettings,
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
    loadEventYearInfo(actor.organizationId),
    loadInvoiceSettings(actor.organizationId),
  ]);
  // Poedersuiker: de evenementen van het werkjaar die producten verkopen.
  const sugarEvents = await prisma.event.findMany({
    where: { organizationId: actor.organizationId, isVisible: true, products: { some: { kind: "MERCHANDISE" } } },
    orderBy: { startsAt: "desc" },
    select: {
      id: true,
      organizationId: true,
      name: true,
      products: { where: { kind: "MERCHANDISE" }, orderBy: { name: "asc" }, select: { id: true, name: true } },
    },
  });
  const powderedSugarEvents = await Promise.all(
    sugarEvents.map(async (e) => {
      const config = await loadPowderedSugarConfig(e);
      return {
        id: e.id,
        name: e.name,
        enabled: config.enabled,
        perUnits: config.perUnits,
        priceCents: config.priceCents,
        products: e.products.map((p) => ({ ...p, counts: countsForPowderedSugar(config, p) })),
      };
    }),
  );
  const eventsWithCosts = await Promise.all(
    events.map(async (e) => ({ ...e, fixedCents: await getEventFixedCosts(actor.organizationId, e.id) })),
  );

  return (
    <div className="flex flex-col gap-6">
      <WorkingYearForm
        years={yearInfo.years}
        workingYear={yearInfo.workingYear}
        nextYear={yearInfo.alreadyPrepared ? null : yearInfo.nextYear}
        toCopy={yearInfo.toCopy}
        canEdit={actor.role === "ADMIN"}
      />
      <PowderedSugarForm events={powderedSugarEvents} />
      <InvoiceSettingsForm settings={invoiceSettings} />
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
