import type { EmailTemplateType } from "@lions/db";
import type { RenderableTemplate } from "./template-engine";

/** Fallback zolang er nog geen EmailTemplate-rij voor dit event/type bestaat (de
 * bewerkbare templates + editor zijn onderdeel van fase 2). */
export const defaultEmailTemplates: Record<EmailTemplateType, RenderableTemplate> = {
  DONATION_CONFIRMATION: {
    subject: "Bedankt voor jouw donatie",
    bodyHtml: `
      <p>Beste {{voornaam}},</p>
      <p>Hartelijk dank voor jouw donatie van <strong>{{donatie_bedrag}}</strong>! Jouw betaling is gelukt.</p>
      <p>Met jouw gift steunt Lionsclub Voorschoten de goede doelen. Daar zijn we je heel dankbaar voor.</p>
      <p>Met vriendelijke groet,<br/>Lionsclub Voorschoten</p>
      <p style="margin-top:24px;font-size:12px;color:#8a8a8d;">Kenmerk van jouw donatie: {{bestelnummer}}. Wil je geen e-mails meer van ons ontvangen? {{afmeldlink}}.</p>
    `.trim(),
  },
  ORDER_CONFIRMATION: {
    subject: "Jouw bestelling voor {{event_naam}}",
    bodyHtml: `
      <p>Beste {{voornaam}},</p>
      <p>Bedankt voor jouw bestelling voor <strong>{{event_naam}}</strong> op {{datum}} in
      {{locatie}}.</p>
      {{tickets_sectie}}
      {{merchandise}}
      {{songverzoek}}
      <p>Tot dan!<br/>Lionsclub Voorschoten</p>
      <p style="margin-top:24px;font-size:12px;color:#8a8a8d;">Wil je geen e-mails meer van ons ontvangen? {{afmeldlink}}.</p>
    `.trim(),
  },
  PAYMENT_FAILED: {
    subject: "Betaling niet gelukt: bestelling van {{besteltijd}}",
    bodyHtml: `
      <p>Beste {{voornaam}},</p>
      <p>De betaling van jouw bestelling voor <strong>{{event_naam}}</strong> van <strong>{{besteltijd}}</strong>
      (bestelnummer {{bestelnummer}}) is niet gelukt, geannuleerd of verlopen. Voor deze bestelling is niets
      afgeschreven en de tickets zijn niet gereserveerd.</p>
      <p><strong>Heb je daarna al opnieuw besteld en betaald?</strong> Dan is die nieuwe bestelling gewoon in orde;
      daarvoor krijg je een aparte bevestiging met de tickets. Deze e-mail gaat alleen over de bestelling
      hierboven.</p>
      <p>Nog niet opnieuw besteld? Ga terug naar de website en start een nieuwe bestelling.</p>
      <p>Lionsclub Voorschoten</p>
      <p style="margin-top:24px;font-size:12px;color:#8a8a8d;">Wil je geen e-mails meer van ons ontvangen? {{afmeldlink}}.</p>
    `.trim(),
  },
  PAYMENT_REMINDER: {
    subject: "Rond jouw bestelling voor {{event_naam}} af",
    bodyHtml: `
      <p>Beste {{voornaam}},</p>
      <p>Je bent bijna klaar! Jouw bestelling voor <strong>{{event_naam}}</strong> staat nog
      klaar, maar de betaling is nog niet afgerond.</p>
      <p>Lionsclub Voorschoten</p>
      <p style="margin-top:24px;font-size:12px;color:#8a8a8d;">Wil je geen e-mails meer van ons ontvangen? {{afmeldlink}}.</p>
    `.trim(),
  },
  CANCELLATION_REFUND: {
    subject: "Jouw terugbetaling voor {{event_naam}}",
    bodyHtml: `
      <p>Beste {{voornaam}},</p>
      <p>We hebben jouw terugbetaling van <strong>{{bedrag}}</strong> voor <strong>{{event_naam}}</strong>
      in gang gezet. Het bedrag wordt teruggestort op de rekening waarmee je hebt betaald; dat kan
      enkele werkdagen duren.</p>
      {{eerdere_donatie}}
      <p>Onze excuses dat het feest niet doorgaat.</p>
      <p>Lionsclub Voorschoten</p>
    `.trim(),
  },
  CANCELLATION_PARTIAL: {
    subject: "Jouw terugbetaling en donatie voor {{event_naam}}",
    bodyHtml: `
      <p>Beste {{voornaam}},</p>
      <p>Bedankt voor jouw keuze. Van jouw bestelling voor <strong>{{event_naam}}</strong> storten we
      <strong>{{terugbetaald_bedrag}}</strong> terug op de rekening waarmee je hebt betaald (dat kan
      enkele werkdagen duren) en doneer je <strong>{{gedoneerd_bedrag}}</strong> aan ons goede doel.
      Jouw tickets zijn komen te vervallen.</p>
      {{eerdere_donatie}}
      <p>Onze excuses dat het feest niet doorgaat — en bedankt voor jouw steun.</p>
      <p>Lionsclub Voorschoten</p>
    `.trim(),
  },
  CANCELLATION_DONATE: {
    subject: "Bedankt voor jouw donatie aan het goede doel",
    bodyHtml: `
      <p>Beste {{voornaam}},</p>
      <p>Hartelijk dank! Je hebt gekozen om <strong>{{bedrag}}</strong> van jouw bestelling voor
      <strong>{{event_naam}}</strong> te doneren aan ons goede doel. Jouw tickets zijn komen te vervallen
      en er wordt niets teruggestort.</p>
      {{eerdere_donatie}}
      <p>Onze excuses dat het feest niet doorgaat — en bedankt voor jouw steun.</p>
      <p>Lionsclub Voorschoten</p>
    `.trim(),
  },
  CANCELLED: {
    subject: "Jouw bestelling voor {{event_naam}} is geannuleerd",
    bodyHtml: `
      <p>Beste {{voornaam}},</p>
      <p>Jouw bestelling voor <strong>{{event_naam}}</strong> is geannuleerd.</p>
      <p>Lionsclub Voorschoten</p>
      <p style="margin-top:24px;font-size:12px;color:#8a8a8d;">Wil je geen e-mails meer van ons ontvangen? {{afmeldlink}}.</p>
    `.trim(),
  },
};

/** Standaardteksten voor een bestelling zonder tickets (productverkoop, bv. oliebollen): geen
 * datum/locatie van een feest, tickets of muziekverzoeken, wel wat er besteld is. */
const productEmailTemplates: Partial<Record<EmailTemplateType, RenderableTemplate>> = {
  ORDER_CONFIRMATION: {
    subject: "Jouw bestelling bij {{event_naam}}",
    bodyHtml: `
      <p>Beste {{voornaam}},</p>
      <p>Bedankt voor jouw bestelling bij <strong>{{event_naam}}</strong>!</p>
      <p><strong>Jouw bestelling:</strong></p>
      {{bestelling}}
      <p><strong>Totaal:</strong> {{totaalbedrag}}</p>
      <p>Met de opbrengst steun je het goede doel van Lionsclub Voorschoten. Hartelijk dank!</p>
      <p>Lionsclub Voorschoten</p>
      <p style="margin-top:24px;font-size:12px;color:#8a8a8d;">Wil je geen e-mails meer van ons ontvangen? {{afmeldlink}}.</p>
    `.trim(),
  },
  PAYMENT_FAILED: {
    subject: "Betaling niet gelukt: bestelling van {{besteltijd}}",
    bodyHtml: `
      <p>Beste {{voornaam}},</p>
      <p>De betaling van jouw bestelling bij <strong>{{event_naam}}</strong> van <strong>{{besteltijd}}</strong>
      (bestelnummer {{bestelnummer}}) is niet gelukt, geannuleerd of verlopen. Voor deze bestelling is niets
      afgeschreven en hij is niet gereserveerd. Het ging om:</p>
      {{bestelling}}
      <p><strong>Heb je daarna al opnieuw besteld en betaald?</strong> Dan is die nieuwe bestelling gewoon in orde;
      daarvoor krijg je een aparte bevestiging met het afhaalbewijs. Deze e-mail gaat alleen over de bestelling
      hierboven.</p>
      <p>Nog niet opnieuw besteld? Ga terug naar de website en plaats een nieuwe bestelling.</p>
      <p>Lionsclub Voorschoten</p>
      <p style="margin-top:24px;font-size:12px;color:#8a8a8d;">Wil je geen e-mails meer van ons ontvangen? {{afmeldlink}}.</p>
    `.trim(),
  },
};

/** Standaardtekst voor een type: bij een evenement/bestelling zonder tickets de productversie (als
 * die er is), anders de ticketversie. */
export function getDefaultEmailTemplate(type: EmailTemplateType, options: { hasTickets: boolean }): RenderableTemplate {
  return (!options.hasTickets && productEmailTemplates[type]) || defaultEmailTemplates[type];
}
