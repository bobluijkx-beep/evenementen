"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Config, Data, Field } from "@puckeditor/core";
import { blockHtml, DEFAULT_THEME, FONT_OPTIONS, themeFromRoot, type EmailTheme } from "./blocks";
import { fillSampleVars } from "./compile";

/* Puck-configuratie van de e-mailbouwer (alleen in de admin). Elke sectie toont in de editor exact
 * de HTML die ook verstuurd wordt (blocks.ts), met voorbeeldwaarden voor de placeholders. */

const ThemeContext = createContext<EmailTheme>(DEFAULT_THEME);

function Preview({ block }: { block: { type: string; props: Record<string, unknown> } }) {
  const theme = useContext(ThemeContext);
  const rows = blockHtml(block, theme);
  if (!rows) {
    return (
      <div style={{ padding: 12, color: "#9ca3af", fontSize: 13, textAlign: "center" }}>
        (leeg — vul de velden rechts in)
      </div>
    );
  }
  const html = `<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:600px;margin:0 auto;border-collapse:collapse;background:${theme.backgroundColor};font-family:${theme.fontFamily};">${rows}</table>`;
  return <div dangerouslySetInnerHTML={{ __html: fillSampleVars(html) }} />;
}

const align = {
  type: "radio",
  label: "Uitlijning",
  options: [
    { label: "Links", value: "left" },
    { label: "Midden", value: "center" },
  ],
} as Field;

const placeholderHelp =
  "Tekst. Lege regel = nieuwe alinea, **vet**, [linktekst](https://...). Placeholders: {{voornaam}}, {{event_naam}}, {{bestelnummer}}, {{totaalbedrag}}, {{afhaalinfo}}, {{afhaal_instructie}}, ...";

type ImageFieldFactory = (label: string) => Field;

/** Bouwt de configuratie; de admin geeft een upload-veld mee voor afbeeldingen. */
export function createEmailConfig(options: { imageField?: ImageFieldFactory; defaultAccent?: string } = {}): Config {
  const imageField: ImageFieldFactory = options.imageField ?? ((label) => ({ type: "text", label: `${label} (URL)` }));
  const render = (type: string) =>
    function Render({ puck: _puck, id: _id, ...props }: Record<string, unknown>) {
      return <Preview block={{ type, props }} />;
    };

  const components = {
    Heading: {
      label: "Kop",
      fields: {
        text: { type: "text", label: "Kop" },
        size: {
          type: "radio",
          label: "Grootte",
          options: [
            { label: "Groot", value: "large" },
            { label: "Middel", value: "medium" },
          ],
        },
        align,
      },
      defaultProps: { text: "Bedankt voor jouw bestelling, {{voornaam}}!", size: "large", align: "left" },
      render: render("Heading"),
    },
    Text: {
      label: "Tekst",
      fields: { text: { type: "textarea", label: placeholderHelp }, align },
      defaultProps: { text: "Hoi {{voornaam}},\n\nSchrijf hier jouw tekst.", align: "left" },
      render: render("Text"),
    },
    Button: {
      label: "Knop",
      fields: {
        label: { type: "text", label: "Tekst op de knop" },
        link: { type: "text", label: "Link (https://... of een placeholder zoals {{ticketlink}})" },
        align,
      },
      defaultProps: { label: "Bekijk de webshop", link: "https://", align: "left" },
      render: render("Button"),
    },
    Image: {
      label: "Afbeelding",
      fields: {
        image: imageField("Afbeelding"),
        link: { type: "text", label: "Link bij klikken (optioneel)" },
        alt: { type: "text", label: "Omschrijving (voor schermlezers)" },
        width: {
          type: "radio",
          label: "Breedte",
          options: [
            { label: "Volledig", value: "full" },
            { label: "Half", value: "half" },
            { label: "Klein (bv. een logo)", value: "small" },
          ],
        },
      },
      defaultProps: { image: "", link: "", alt: "", width: "full" },
      render: render("Image"),
    },
    ImageText: {
      label: "Afbeelding + tekst",
      fields: {
        image: imageField("Afbeelding"),
        title: { type: "text", label: "Titel" },
        text: { type: "textarea", label: placeholderHelp },
        imagePosition: {
          type: "radio",
          label: "Afbeelding",
          options: [
            { label: "Links", value: "left" },
            { label: "Rechts", value: "right" },
          ],
        },
      },
      defaultProps: { image: "", title: "Titel", text: "Korte tekst naast de afbeelding.", imagePosition: "left" },
      render: render("ImageText"),
    },
    OrderSummary: {
      label: "Besteloverzicht (met foto's)",
      fields: {
        title: { type: "text", label: "Titel" },
        showTotal: {
          type: "radio",
          label: "Totaal tonen",
          options: [
            { label: "Ja", value: true },
            { label: "Nee", value: false },
          ],
        },
      },
      defaultProps: { title: "Jouw bestelling", showTotal: true },
      render: render("OrderSummary"),
    },
    InfoBox: {
      label: "Infoblok (bv. afhalen)",
      fields: { title: { type: "text", label: "Titel" }, text: { type: "textarea", label: placeholderHelp } },
      defaultProps: {
        title: "{{afhaal_titel}}",
        text: "{{afhaalinfo}}\n\n{{afhaal_instructie}}",
      },
      render: render("InfoBox"),
    },
    Share: {
      label: "Delen (WhatsApp/Facebook)",
      fields: {
        text: { type: "textarea", label: "Tekst boven de knoppen" },
        whatsappText: {
          type: "textarea",
          label:
            "WhatsApp-bericht (wat de ontvanger kan doorsturen). {{ticketlink}} = de link van deze mailing; of zet er een eigen campagnelink in. Leeg = het algemene bericht uit Instellingen.",
        },
        facebookLink: {
          type: "text",
          label:
            "Facebook — link die gedeeld wordt. Zet hier een eigen campagnelink (bv. https://www.oliebollenlions.nl/k/abc12) om bezoekers via Facebook apart te meten. Leeg = de link van deze mailing.",
        },
        align,
      },
      defaultProps: {
        text: "Ken je iemand die ook oliebollen wil? Deel het!",
        whatsappText: "Bestel ook oliebollen voor het goede doel bij de Lionsclub: {{ticketlink}}",
        align: "center",
      },
      render: render("Share"),
    },
    Banner: {
      label: "Openingsblok (gekleurd vlak)",
      fields: {
        image: imageField("Foto bovenin (optioneel)"),
        eyebrow: { type: "text", label: "Bovenregel (klein, hoofdletters)" },
        title: { type: "text", label: "Kop" },
        text: { type: "textarea", label: placeholderHelp },
        buttonLabel: { type: "text", label: "Knop — tekst (leeg = geen knop)" },
        buttonLink: { type: "text", label: "Knop — link (bv. {{ticketlink}})" },
        background: {
          type: "radio",
          label: "Achtergrond",
          options: [
            { label: "Donker", value: "dark" },
            { label: "Zacht", value: "soft" },
            { label: "Wit", value: "white" },
          ],
        },
        align,
      },
      defaultProps: {
        eyebrow: "Nieuws",
        title: "Kop van het bericht",
        text: "Korte inleiding.",
        buttonLabel: "Bestel nu",
        buttonLink: "{{ticketlink}}",
        background: "dark",
        align: "left",
      },
      render: render("Banner"),
    },
    Highlights: {
      label: "Kerngegevens (max. 3 naast elkaar)",
      fields: {
        items: {
          type: "array",
          label: "Gegevens",
          max: 3,
          arrayFields: { label: { type: "text", label: "Bovenregel" }, value: { type: "text", label: "Tekst" } },
          defaultItemProps: { label: "Ophalen", value: "31 december" },
          getItemSummary: (item: { label?: string }) => item.label || "Gegeven",
        },
        background: {
          type: "radio",
          label: "Achtergrond",
          options: [
            { label: "Donker", value: "dark" },
            { label: "Zacht", value: "soft" },
            { label: "Wit", value: "white" },
          ],
        },
      },
      defaultProps: {
        items: [
          { label: "Ophalen", value: "Waar?" },
          { label: "Wanneer", value: "Datum en tijd" },
        ],
        background: "soft",
      },
      render: render("Highlights"),
    },
    Products: {
      label: "Producten (naast elkaar)",
      fields: {
        title: { type: "text", label: "Kop (optioneel)" },
        items: {
          type: "array",
          label: "Producten",
          arrayFields: {
            image: imageField("Foto"),
            name: { type: "text", label: "Naam" },
            price: { type: "text", label: "Prijs of korte tekst" },
            link: { type: "text", label: "Link (bv. {{ticketlink}})" },
          },
          defaultItemProps: { image: "", name: "Product", price: "€ 0,00", link: "{{ticketlink}}" },
          getItemSummary: (item: { name?: string }) => item.name || "Product",
        },
        columns: {
          type: "radio",
          label: "Naast elkaar",
          options: [
            { label: "2", value: "2" },
            { label: "3", value: "3" },
          ],
        },
      },
      defaultProps: { title: "", items: [], columns: "3" },
      render: render("Products"),
    },
    Divider: { label: "Scheidingslijn", fields: {}, defaultProps: {}, render: render("Divider") },
    Spacer: {
      label: "Witruimte",
      fields: {
        size: {
          type: "radio",
          label: "Hoogte",
          options: [
            { label: "Klein", value: "small" },
            { label: "Middel", value: "medium" },
            { label: "Groot", value: "large" },
          ],
        },
      },
      defaultProps: { size: "medium" },
      render: render("Spacer"),
    },
    SmallPrint: {
      label: "Kleine tekst",
      fields: { text: { type: "textarea", label: placeholderHelp } },
      defaultProps: { text: "Je ontvangt deze e-mail omdat je een bestelling hebt geplaatst bij {{event_naam}}." },
      render: render("SmallPrint"),
    },
  };

  return {
    categories: {
      tekst: { title: "Tekst", components: ["Heading", "Text", "SmallPrint"] },
      bestelling: { title: "Bestelling", components: ["OrderSummary", "InfoBox", "Button"] },
      vlakken: { title: "Vlakken (zoals de website)", components: ["Banner", "Highlights", "Products"] },
      beeld: { title: "Beeld", components: ["Image", "ImageText"] },
      overig: { title: "Overig", components: ["Share", "Divider", "Spacer"] },
    },
    root: {
      fields: {
        subject: { type: "text", label: "Onderwerp van de e-mail" },
        accentColor: { type: "text", label: "Accentkleur (bv. #00338d) — knoppen en lijnen" },
        textColor: { type: "text", label: "Tekstkleur" },
        backgroundColor: { type: "text", label: "Achtergrond van de mail" },
        fontFamily: { type: "select", label: "Lettertype", options: FONT_OPTIONS },
        headingFontFamily: {
          type: "select",
          label: "Lettertype koppen",
          options: [{ label: "Zelfde als de tekst", value: "" }, ...FONT_OPTIONS],
        },
        darkColor: { type: "text", label: "Kleur donker vlak (bv. #070e23)" },
        softColor: { type: "text", label: "Kleur zacht vlak (bv. #f2eee6)" },
      },
      defaultProps: {
        subject: "",
        accentColor: options.defaultAccent ?? DEFAULT_THEME.accentColor,
        textColor: DEFAULT_THEME.textColor,
        backgroundColor: DEFAULT_THEME.backgroundColor,
        fontFamily: DEFAULT_THEME.fontFamily,
        headingFontFamily: "",
        darkColor: DEFAULT_THEME.darkColor,
        softColor: DEFAULT_THEME.softColor,
      },
      render: ({
        children,
        puck: _puck,
        ...rootProps
      }: { children: ReactNode; puck?: unknown } & Record<string, unknown>) => {
        const theme = themeFromRoot(rootProps, options.defaultAccent);
        return (
          <ThemeContext.Provider value={theme}>
            <div style={{ background: "#eef0f3", padding: "28px 0", minHeight: "100vh" }}>
              <div
                style={{
                  width: 600,
                  margin: "0 auto",
                  background: theme.backgroundColor,
                  paddingTop: 28,
                  paddingBottom: 16,
                }}
              >
                {children}
              </div>
            </div>
          </ThemeContext.Provider>
        );
      },
    },
    components,
  } as unknown as Config;
}

export type { Data as EmailData };
