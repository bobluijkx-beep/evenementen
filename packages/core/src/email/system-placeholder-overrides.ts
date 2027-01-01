import "server-only";
import { prisma } from "../db";

export interface SystemPlaceholderDef {
  key:
    | "locatie"
    | "tickets_sectie"
    | "merchandise"
    | "songverzoek"
    | "afhaal_instructie"
    | "bezorg_instructie"
    | "donatie_bedankje"
    | "afhaal_tijdslot";
  label: string;
  /** Of het template het {{waarde}}-token gebruikt om de berekende waarde in te voegen
   * (locatie/merchandise) — tickets_sectie heeft geen losse waarde, is puur aan/uit. */
  hasValue: boolean;
  defaultTemplate: string;
  helpText: string;
}

/** De enige vier systeem-placeholders (packages/core/src/email/placeholders.ts) waarvan
 * de bewoording zelf aanpasbaar is, in plaats van dat alleen de onderliggende waarde
 * (koper/order) verandert — zie de admin-sectie /content/emails/placeholders. */
export const SYSTEM_PLACEHOLDER_DEFS: SystemPlaceholderDef[] = [
  {
    key: "locatie",
    label: "Locatie ({{locatie}})",
    hasValue: true,
    defaultTemplate: "{{waarde}}",
    helpText:
      "{{waarde}} wordt vervangen door de locatienaam van het event. Staat er geen locatie bij het event, dan blijft {{waarde}} leeg — een vaste tekst ervoor of erna staat er dan nog steeds.",
  },
  {
    key: "tickets_sectie",
    label: "Tickets-vermelding ({{tickets_sectie}})",
    hasValue: false,
    defaultTemplate:
      "<p>Jouw tickets (met QR-code) vind je als bijlage bij deze e-mail. Neem ze mee op jouw telefoon of geprint naar het evenement.</p>",
    helpText: "Wordt alleen getoond als de bestelling ook echt tickets bevat.",
  },
  {
    key: "merchandise",
    label: "Feestartikelen-vermelding ({{merchandise}})",
    hasValue: true,
    defaultTemplate: "<p>Ook besteld: {{waarde}}.</p>",
    helpText:
      '{{waarde}} wordt vervangen door de lijst bestelde feestartikelen, elk op een eigen regel (bv. "2x Muntje" en "1x Waaier" onder elkaar) — net als op het ticket-PDF. Wordt alleen getoond als de bestelling ook echt feestartikelen bevat.',
  },
  {
    key: "songverzoek",
    label: "Muziekverzoek-uitnodiging ({{songverzoek}})",
    hasValue: true,
    defaultTemplate:
      '<p>Wil je een nummer horen op het feest? <a href="{{waarde}}">Vraag hier max. 2 nummers aan</a>.</p>',
    helpText:
      "{{waarde}} wordt vervangen door de unieke verzoeklink van deze koper. Wordt alleen getoond bij een geslaagde bestelling met tickets.",
  },
  {
    key: "afhaal_instructie",
    label: "Instructie bij afhalen ({{afhaal_instructie}})",
    hasValue: false,
    defaultTemplate: "Neem het afhaalbewijs uit de bijlage mee (op jouw telefoon of geprint): we scannen de QR-code.",
    helpText:
      "Staat op de plek van {{afhaal_instructie}} als de koper voor afhalen koos. Bij bezorgen komt daar de tekst hieronder te staan.",
  },
  {
    key: "afhaal_tijdslot",
    label: "Afhaal-tijdslot ({{afhaal_tijdslot}})",
    hasValue: true,
    defaultTemplate:
      "<strong>Jouw tijdslot voor het afhalen: {{waarde}} uur.</strong> Zo voorkomen we lange rijen bij de kraam. Lukt het niet op dat moment? Kom dan gerust op een ander moment binnen de afhaaltijden. Met de bijlage afhaalafspraak.ics zet je het tijdslot direct in je agenda.",
    helpText:
      '{{waarde}} wordt bv. "donderdag 31 december, 12:30–13:00". Alleen bij afhaalbestellingen met een tijdslot (admin → Tijdslots afhalen). Staat {{afhaal_tijdslot}} niet in het template, dan komt dit vanzelf in plaats van de algemene afhaalinformatie ({{afhaalinfo}}).',
  },
  {
    key: "bezorg_instructie",
    label: "Instructie bij bezorgen ({{afhaal_instructie}})",
    hasValue: false,
    defaultTemplate:
      "We bezorgen jouw bestelling op het adres hierboven. Het bezorgbewijs zit als bijlage bij deze e-mail; toon deze aan de bezorger.",
    helpText:
      'Staat op de plek van {{afhaal_instructie}} als de koper voor thuisbezorgen koos. De titel {{afhaal_titel}} wordt dan automatisch "Bezorgen" in plaats van "Afhalen".',
  },
  {
    key: "donatie_bedankje",
    label: "Bedankje voor een donatie ({{donatie_bedankje}})",
    hasValue: true,
    defaultTemplate:
      "<p><strong>Hartelijk dank voor jouw extra donatie van {{waarde}}!</strong> Daarmee steun je de goede doelen van de Lionsclub nog meer.</p>",
    helpText:
      "{{waarde}} wordt vervangen door het gedoneerde bedrag (bv. €10,00). Wordt alleen getoond als de bestelling een donatie bevat, direct onder het besteloverzicht.",
  },
];

const VALUE_TOKEN = "{{waarde}}";

/** Haalt de (eventueel aangepaste) templates op voor alle drie de placeholders — org-breed,
 * valt terug op de meegeleverde standaardtekst voor elke key zonder eigen rij. */
export async function getSystemPlaceholderTemplates(organizationId: string): Promise<Record<string, string>> {
  const rows = await prisma.systemPlaceholderOverride.findMany({ where: { organizationId } });
  const overrides = new Map(rows.map((row) => [row.key, row.template]));
  return Object.fromEntries(
    SYSTEM_PLACEHOLDER_DEFS.map((def) => [def.key, overrides.get(def.key) ?? def.defaultTemplate]),
  );
}

/** Vult een systeem-placeholder-template in: vervangt {{waarde}} (indien aanwezig) door de
 * berekende waarde. Losse string-substitutie i.p.v. renderTemplate() hergebruiken — dat
 * laatste doet {{content}}/de systeemvars op het buitenste niveau, dit is een kleinere,
 * eerdere stap die de uitkomst daarvan levert. */
export function renderSystemPlaceholder(template: string, value: string): string {
  return template.split(VALUE_TOKEN).join(value);
}
