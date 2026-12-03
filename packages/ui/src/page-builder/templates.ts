import type { Data } from "@puckeditor/core";

/* Kant-en-klare indelingen om mee te beginnen in de paginabouwer. De teksten zijn voorbeelden die
 * de redactie overschrijft; foto's zijn leeg ("Kies een foto"). */

export interface StarterTemplate {
  key: string;
  label: string;
  description: string;
  data: Data;
}

let seq = 0;
const block = (type: string, props: Record<string, unknown>) => ({ type, props: { id: `${type}-${++seq}`, ...props } });

const salesPage = (): Data => ({
  ...({
    root: { props: { headingFont: "serif" } },
    content: [
      block("Hero", {
        eyebrow: "Oliebollen bestellen & ophalen",
        title: "Verse oliebollen en appelbeignets voor het goede doel",
        text: "Bestel online en haal jouw bestelling op oudejaarsdag op. De volledige opbrengst gaat naar goede doelen in Voorschoten.",
        primaryLabel: "Direct bestellen",
        primaryLink: "/producten",
        secondaryLabel: "Zo werkt het",
        secondaryLink: "#zo-werkt-het",
        note: "Gebakken door vrijwilligers van Lionsclub Voorschoten",
        image: "",
        imagePosition: "right",
        background: "soft",
      }),
      block("StatsBar", {
        items: [
          { icon: "pin", label: "Ophalen", value: "In Voorschoten" },
          { icon: "clock", label: "Ophaaldag", value: "31 december" },
          { icon: "heart", label: "Opbrengst", value: "100% goede doelen" },
        ],
        background: "soft",
      }),
      block("Products", {
        eyebrow: "Assortiment",
        title: "Kies jouw favorieten",
        text: "Hoe meer je bestelt, hoe voordeliger — de korting zie je direct bij elk product en in de winkelwagen.",
        maxItems: 8,
        buttonLabel: "Bekijk alle producten",
        background: "default",
      }),
      block("FeatureSplit", {
        eyebrow: "Voor het goede doel",
        title: "Elke oliebol helpt",
        text: "Met de opbrengst steunen we lokale projecten. Zo maak je van jouw oudejaarstraditie iets extra's.",
        items: [
          { icon: "check", title: "Ambachtelijk gebakken", text: "Vers op de dag zelf." },
          {
            icon: "sparkles",
            title: "Warm uit de pan",
            text: "Ophalen wanneer het jou uitkomt binnen de ophaaltijden.",
          },
          { icon: "users", title: "Door vrijwilligers", text: "Alle leden van de club bakken en verkopen mee." },
        ],
        primaryLabel: "Bestel nu",
        primaryLink: "/producten",
        image: "",
        imagePosition: "right",
        background: "primary",
      }),
      block("Columns", {
        eyebrow: "Zo werkt het",
        title: "In drie stappen",
        columns: 3,
        items: [
          { icon: "gift", title: "1. Kies", text: "Kies jouw producten in de webshop." },
          { icon: "euro", title: "2. Betaal", text: "Reken veilig af met iDEAL." },
          {
            icon: "pin",
            title: "3. Haal op",
            text: "Haal jouw bestelling op de ophaaldag op met jouw bevestigingsmail.",
          },
        ],
        background: "default",
      }),
      block("Location", {
        eyebrow: "Ophalen",
        title: "Waar en wanneer",
        address: "Adres van de ophaallocatie\nVoorschoten",
        hours: [{ day: "31 december", time: "09:00 – 15:00" }],
        mapQuery: "",
        background: "soft",
      }),
      block("Faq", {
        title: "Veelgestelde vragen",
        items: [
          { question: "Waar haal ik mijn bestelling op?", answer: "Vul hier de ophaallocatie in." },
          { question: "Kan ik mijn bestelling laten bezorgen?", answer: "Vul hier in of en waar jullie bezorgen." },
          {
            question: "Kan ik een grote bestelling plaatsen voor mijn bedrijf?",
            answer: "Neem contact met ons op via de contactpagina.",
          },
          { question: "Waar gaat de opbrengst naartoe?", answer: "Vertel hier welke goede doelen jullie steunen." },
        ],
        background: "default",
      }),
      block("CtaBand", {
        title: "Bestel vandaag nog jouw oliebollen",
        text: "Op = op. Zorg dat je er op tijd bij bent.",
        buttonLabel: "Naar de webshop",
        buttonLink: "/producten",
        background: "primary",
      }),
    ],
  } as unknown as Data),
});

const ticketPage = (): Data => ({
  ...({
    root: { props: { headingFont: "theme" } },
    content: [
      block("Hero", {
        eyebrow: "Datum · locatie",
        title: "Naam van het evenement",
        text: "Korte, uitnodigende omschrijving van het evenement.",
        primaryLabel: "Koop tickets",
        primaryLink: "/producten",
        secondaryLabel: "Programma",
        secondaryLink: "#programma",
        image: "",
        imagePosition: "right",
        background: "default",
      }),
      block("Columns", {
        eyebrow: "Programma",
        title: "Wat kun je verwachten",
        columns: 3,
        items: [
          { icon: "clock", title: "20:00 — Deuren open", text: "" },
          { icon: "sparkles", title: "21:00 — Optreden", text: "" },
          { icon: "star", title: "01:00 — Einde", text: "" },
        ],
        background: "default",
      }),
      block("Products", {
        eyebrow: "Tickets",
        title: "Koop jouw tickets",
        maxItems: 8,
        buttonLabel: "",
        background: "card",
      }),
      block("Faq", {
        title: "Veelgestelde vragen",
        items: [{ question: "Vraag", answer: "Antwoord" }],
        background: "default",
      }),
      block("CtaBand", {
        title: "Zien we je daar?",
        buttonLabel: "Koop tickets",
        buttonLink: "/producten",
        background: "primary",
      }),
    ],
  } as unknown as Data),
});

const contactPage = (): Data => ({
  ...({
    root: { props: { headingFont: "theme" } },
    content: [
      block("Hero", {
        eyebrow: "Contact",
        title: "Vragen? We helpen je graag",
        text: "Stuur ons een bericht via het formulier, of kom langs op de ophaaldag.",
        imagePosition: "none",
        background: "soft",
      }),
      block("ContactForm", {
        title: "Stuur ons een bericht",
        intro: "",
        buttonLabel: "Versturen",
        background: "default",
      }),
      block("Location", {
        eyebrow: "Ophalen",
        title: "Waar en wanneer",
        address: "Adres van de ophaallocatie\nVoorschoten",
        hours: [{ day: "31 december", time: "09:00 – 15:00" }],
        mapQuery: "",
        background: "soft",
      }),
    ],
  } as unknown as Data),
});

const infoPage = (): Data => ({
  ...({
    root: { props: { headingFont: "theme" } },
    content: [
      block("Hero", {
        eyebrow: "",
        title: "Titel van de pagina",
        text: "Korte inleiding.",
        imagePosition: "right",
        background: "soft",
      }),
      block("TextBlock", {
        title: "",
        text: "Schrijf hier de inhoud van de pagina.",
        align: "left",
        background: "default",
      }),
      block("CtaBand", {
        title: "Bestel direct",
        buttonLabel: "Naar de webshop",
        buttonLink: "/producten",
        background: "primary",
      }),
    ],
  } as unknown as Data),
});

/** Startpunten voor de contactpagina en voor eigen informatiepagina's. */
export const CONTACT_TEMPLATE: StarterTemplate = {
  key: "contact",
  label: "Contactpagina",
  description: "Opening, contactformulier en ophaallocatie.",
  data: contactPage(),
};

export const INFO_TEMPLATE: StarterTemplate = {
  key: "info",
  label: "Informatiepagina",
  description: "Opening met foto, tekst en een balk met knop — bv. Over ons of Zakelijk.",
  data: infoPage(),
};

export const STARTER_TEMPLATES: StarterTemplate[] = [
  {
    key: "verkoop",
    label: "Verkoopactie (bv. oliebollen)",
    description:
      "Opening met foto, kenmerkenbalk, producten, goede-doelenblok, stappen, ophaallocatie, vragen en een slotbalk.",
    data: salesPage(),
  },
  {
    key: "evenement",
    label: "Evenement met tickets (bv. feest)",
    description: "Opening, programma, tickets, vragen en een slotbalk.",
    data: ticketPage(),
  },
  {
    key: "leeg",
    label: "Lege pagina",
    description: "Begin met een lege pagina.",
    data: { root: { props: {} }, content: [] },
  },
];
