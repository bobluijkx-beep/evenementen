import { blockHtml, themeFromRoot, wrapEmail } from "./blocks";

/** Ontwerp uit de e-mailbouwer (Puck-data) -> onderwerp en verzendklare HTML. Draait zowel in de
 * browser (voorvertoning) als op de server (opslaan), zonder React-rendering. */
export function compileEmail(data: unknown): { subject: string; bodyHtml: string } {
  const d = (data ?? {}) as { root?: { props?: Record<string, unknown> }; content?: unknown[] };
  const rootProps = d.root?.props ?? {};
  const theme = themeFromRoot(rootProps);
  const blocks = Array.isArray(d.content) ? d.content : [];
  const rows = blocks
    .map((b) => {
      const block = b as { type?: unknown; props?: unknown };
      if (typeof block.type !== "string" || typeof block.props !== "object" || block.props === null) return "";
      return blockHtml({ type: block.type, props: block.props as Record<string, unknown> }, theme);
    })
    .join("");
  return {
    subject: String(rootProps.subject ?? "").trim(),
    bodyHtml: wrapEmail(rows, theme),
  };
}

/** Voorbeeldwaarden voor de voorvertoning in de editor (bij versturen vult het systeem de echte in). */
export const SAMPLE_EMAIL_VARS: Record<string, string> = {
  voornaam: "Jan",
  event_naam: "Oliebollenverkoop",
  bestelnummer: "PQ7R8S9T",
  totaalbedrag: "€36,25",
  afhaalinfo: "Ophalen op 31 december tussen 09:00 en 15:00<br>Adres van de ophaallocatie, Voorschoten",
  afhaal_titel: "Afhalen",
  afhaal_instructie: "Neem het afhaalbewijs uit de bijlage mee (op jouw telefoon of geprint): we scannen de QR-code.",
  bezorgadres: "Dorpsstraat 1<br>2251 AA Voorschoten",
  telefoon: "06 12345678",
  aantal_tickets: "2",
  ticketcode: "ABC123",
  datum: "31 december 2026",
  locatie: "Voorschoten",
  tickets_sectie: '<p style="margin:0 0 14px;">Jouw tickets zitten als bijlage bij deze e-mail.</p>',
  merchandise: "",
  songverzoek: "",
  afmeldlink: '<a href="#">Afmelden</a>',
  ticketlink: "#",
  keuzelink: "#",
  deadline: "15 december",
  whatsapp_share_link: "#",
  facebook_share_link: "#",
  bedrag: "€25,00",
  terugbetaald_bedrag: "€25,00",
  gedoneerd_bedrag: "€0,00",
  eerdere_donatie: "",
  bestelling:
    '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin:4px 0 12px;">' +
    ["10x Oliebol met krenten|€15,75", "6x Oliebol zonder krenten|€9,90", "4x Appelbeignet|€10,60"]
      .map((l) => {
        const [label, amount] = l.split("|");
        return `<tr><td style="padding:4px 12px 4px 0;"><div style="width:48px;height:48px;border-radius:6px;background:#e5e7eb;"></div></td><td style="padding:4px 12px 4px 0;">${label}</td><td style="padding:4px 0;text-align:right;">${amount}</td></tr>`;
      })
      .join("") +
    "</table>",
};

export function fillSampleVars(html: string): string {
  return html.replace(/\{\{([a-z_]+)\}\}/g, (m, key: string) => SAMPLE_EMAIL_VARS[key] ?? m);
}
