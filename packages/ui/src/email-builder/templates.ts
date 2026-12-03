import type { Data } from "@puckeditor/core";

/* Startontwerpen voor de e-mailbouwer, met placeholders die bij het versturen worden ingevuld. */

export type EmailStarterKind =
  | "order-product"
  | "order-tickets"
  | "donation"
  | "payment-failed"
  | "cancelled"
  | "cancellation"
  | "mailing"
  | "empty";

let seq = 0;
const b = (type: string, props: Record<string, unknown>) => ({ type, props: { id: `${type}-${++seq}`, ...props } });

export function emailStarter(
  kind: EmailStarterKind,
  opts: { subject: string; eventUrl: string; accent: string },
): Data {
  const root = {
    props: {
      subject: opts.subject,
      accentColor: opts.accent,
      textColor: "#1f2937",
      backgroundColor: "#ffffff",
      fontFamily: "Arial, Helvetica, sans-serif",
    },
  };
  const footer = b("SmallPrint", {
    text: "Je ontvangt deze e-mail omdat je een bestelling hebt geplaatst bij {{event_naam}}. {{afmeldlink}}",
  });
  const content: unknown[] = [];
  switch (kind) {
    case "order-product":
      content.push(
        b("Heading", { text: "Bedankt voor jouw bestelling, {{voornaam}}!", size: "large", align: "left" }),
        b("Text", {
          text: "Jouw betaling is gelukt. Hieronder zie je wat je hebt besteld (bestelnummer {{bestelnummer}}).",
          align: "left",
        }),
        b("OrderSummary", { title: "Jouw bestelling", showTotal: true }),
        b("InfoBox", {
          title: "{{afhaal_titel}}",
          text: "{{afhaalinfo}}\n\n{{afhaal_instructie}}",
        }),
        b("Text", { text: "Met de opbrengst steunen we goede doelen. Bedankt voor jouw steun!", align: "left" }),
        b("Button", { label: "Naar de webshop", link: opts.eventUrl, align: "left" }),
        b("Divider", {}),
        footer,
      );
      break;
    case "donation":
      content.push(
        b("Heading", { text: "Hartelijk dank voor jouw donatie, {{voornaam}}!", size: "large", align: "left" }),
        b("Text", {
          text: "Jouw donatie van **{{donatie_bedrag}}** is in goede orde ontvangen.\n\nMet jouw gift steunt Lionsclub Voorschoten de goede doelen. Daar zijn we je heel dankbaar voor!",
          align: "left",
        }),
        b("Text", { text: "Met vriendelijke groet,\nLionsclub Voorschoten", align: "left" }),
        b("Divider", {}),
        b("SmallPrint", {
          text: "Kenmerk van jouw donatie: {{bestelnummer}}. Je ontvangt deze e-mail omdat je een donatie hebt gedaan via {{event_naam}}. {{afmeldlink}}",
        }),
      );
      break;
    case "order-tickets":
      content.push(
        b("Heading", { text: "Jouw tickets voor {{event_naam}}", size: "large", align: "left" }),
        b("Text", {
          text: "Hoi {{voornaam}},\n\nBedankt voor jouw bestelling! {{datum}} — {{locatie}}.",
          align: "left",
        }),
        b("Text", { text: "{{tickets_sectie}}", align: "left" }),
        b("OrderSummary", { title: "Jouw bestelling", showTotal: true }),
        b("Divider", {}),
        footer,
      );
      break;
    case "payment-failed":
      content.push(
        b("Heading", { text: "Jouw betaling is niet gelukt", size: "medium", align: "left" }),
        b("Text", {
          text: "Hoi {{voornaam}},\n\nHelaas is de betaling voor jouw bestelling bij **{{event_naam}}** niet gelukt, geannuleerd of verlopen. Er is niets afgeschreven.",
          align: "left",
        }),
        b("Button", { label: "Probeer het opnieuw", link: opts.eventUrl, align: "left" }),
        footer,
      );
      break;
    case "cancelled":
      content.push(
        b("Heading", { text: "Jouw bestelling is geannuleerd", size: "medium", align: "left" }),
        b("Text", { text: "Hoi {{voornaam}},\n\nJe bestelling bij **{{event_naam}}** is geannuleerd.", align: "left" }),
        footer,
      );
      break;
    case "cancellation":
      content.push(
        b("Heading", { text: "We hebben jouw keuze ontvangen", size: "medium", align: "left" }),
        b("Text", { text: "Hoi {{voornaam}},\n\nBedankt voor jouw keuze. {{eerdere_donatie}}", align: "left" }),
        footer,
      );
      break;
    case "mailing":
      content.push(
        b("Heading", { text: "Hoi {{voornaam}}!", size: "large", align: "left" }),
        b("Image", { image: "", link: "", alt: "", width: "full" }),
        b("Text", { text: "Schrijf hier jouw bericht.", align: "left" }),
        // {{ticketlink}}: de webshop, en de mailing telt mee bij admin → Campagnelinks.
        b("Button", { label: "Bestel nu", link: "{{ticketlink}}", align: "left" }),
        b("Share", { text: "Ken je iemand die dit ook leuk vindt? Deel het!" }),
      );
      break;
    case "empty":
      break;
  }
  return { root, content } as unknown as Data;
}
