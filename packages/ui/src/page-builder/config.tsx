import type { Config, Data, Field } from "@puckeditor/core";
import {
  BACKGROUND_OPTIONS,
  ColumnsSection,
  ContactFormSection,
  CtaBandSection,
  DonationSection,
  FaqSection,
  FeatureSplitSection,
  GallerySection,
  HeroSection,
  ICON_OPTIONS,
  ImageBlockSection,
  LocationSection,
  PageRoot,
  normalizeAnchor,
  ProductsSection,
  SpacerSection,
  StatsBarSection,
  TextBlockSection,
  type PageBuilderMetadata,
} from "./sections";

/* Puck-configuratie van de paginabouwer: welke secties er zijn, met welke invoervelden en
 * standaardwaarden. Gedeeld door de editor (apps/admin, met een upload-veld voor foto's) en de
 * publieke site (apps/web, <Render>). Teksten zijn bewust neutraal/voorbeeldmatig: de editor vult
 * ze per evenement in. */

type ImageFieldFactory = (label: string) => Field;
// Puck geeft per sectie een losse props-zak door; de secties typen hun eigen props.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyProps = any;

const textImageField: ImageFieldFactory = (label) => ({ type: "text", label: `${label} (URL)` });

const background = (label = "Achtergrond") => ({ type: "select", label, options: BACKGROUND_OPTIONS }) as Field;
const icon = { type: "select", label: "Icoon", options: ICON_OPTIONS } as Field;
/** Label van een tekstveld dat links en vet ondersteunt (zie Paragraphs in sections.tsx). */
const richText = (label: string) =>
  `${label} — lege regel = nieuwe alinea, [webshop](/producten) of [tekst](#anker) = link, **vet**`;
const linkHelp = "Link — bv. /producten, /winkelwagen, /contact, #anker of https://...";

function meta(puck: { metadata?: unknown } | undefined): PageBuilderMetadata {
  return (puck?.metadata ?? {}) as PageBuilderMetadata;
}

/** Bouwt de configuratie; de editor geeft een upload-veld mee voor foto's. */
export function createPageConfig(options: { imageField?: ImageFieldFactory } = {}): Config {
  const imageField = options.imageField ?? textImageField;

  const components = {
    Hero: {
      label: "Openingsblok (tekst + foto)",
      fields: {
        eyebrow: { type: "text", label: "Bovenregel (klein, hoofdletters)" },
        title: { type: "textarea", label: "Kop" },
        text: { type: "textarea", label: richText("Tekst") },
        primaryLabel: { type: "text", label: "Knop 1 — tekst" },
        primaryLink: { type: "text", label: `Knop 1 — ${linkHelp}` },
        secondaryLabel: { type: "text", label: "Knop 2 — tekst" },
        secondaryLink: { type: "text", label: `Knop 2 — ${linkHelp}` },
        note: { type: "text", label: "Regel onder de knoppen (bv. ★★★★★ of een openingstijd)" },
        partnerLogo: {
          type: "radio",
          label: "Logo van de partner tonen (in te stellen bij Website → Partner)",
          options: [
            { label: "Ja", value: "yes" },
            { label: "Nee", value: "no" },
          ],
        },
        partnerLabel: { type: "text", label: "Regeltje voor het partnerlogo (bv. Gebakken door)" },
        image: imageField("Foto"),
        imagePosition: {
          type: "radio",
          label: "Foto",
          options: [
            { label: "Rechts", value: "right" },
            { label: "Links", value: "left" },
            { label: "Geen", value: "none" },
          ],
        },
        background: background(),
      },
      defaultProps: {
        eyebrow: "Vers gebakken voor het goede doel",
        title: "Oliebollen bestellen bij de Lions",
        text: "Bestel online en haal jouw bestelling op oudejaarsdag op.",
        primaryLabel: "Direct bestellen",
        primaryLink: "/producten",
        secondaryLabel: "Meer informatie",
        secondaryLink: "#informatie",
        imagePosition: "right",
        background: "soft",
        partnerLogo: "no",
        partnerLabel: "Gebakken door",
      },
      render: ({ puck, ...props }: Record<string, unknown> & { puck?: { metadata?: unknown } }) => (
        <HeroSection {...(props as AnyProps)} basePath={meta(puck).basePath} metadata={meta(puck)} />
      ),
    },
    FeatureSplit: {
      label: "Tekst + foto met opsomming",
      fields: {
        eyebrow: { type: "text", label: "Bovenregel" },
        title: { type: "text", label: "Kop" },
        text: { type: "textarea", label: richText("Tekst") },
        items: {
          type: "array",
          label: "Opsomming",
          arrayFields: {
            icon,
            title: { type: "text", label: "Titel" },
            text: { type: "textarea", label: richText("Tekst") },
          },
          defaultItemProps: { icon: "check", title: "Nieuw punt", text: "" },
          getItemSummary: (item: { title?: string }) => item.title || "Punt",
        },
        primaryLabel: { type: "text", label: "Knop 1 — tekst" },
        primaryLink: { type: "text", label: `Knop 1 — ${linkHelp}` },
        secondaryLabel: { type: "text", label: "Knop 2 — tekst" },
        secondaryLink: { type: "text", label: `Knop 2 — ${linkHelp}` },
        image: imageField("Foto"),
        imagePosition: {
          type: "radio",
          label: "Foto",
          options: [
            { label: "Rechts", value: "right" },
            { label: "Links", value: "left" },
          ],
        },
        background: background(),
      },
      defaultProps: {
        eyebrow: "Waarom bij ons",
        title: "Ambachtelijk gebakken, voor een goed doel",
        text: "",
        items: [
          { icon: "check", title: "Vers gebakken", text: "Op de dag zelf, door vrijwilligers." },
          { icon: "heart", title: "Voor het goede doel", text: "De opbrengst gaat naar lokale projecten." },
        ],
        imagePosition: "right",
        background: "primary",
      },
      render: ({ puck, ...props }: Record<string, unknown> & { puck?: { metadata?: unknown } }) => (
        <FeatureSplitSection {...(props as AnyProps)} basePath={meta(puck).basePath} />
      ),
    },
    StatsBar: {
      label: "Kenmerkenbalk (icoon + label + waarde)",
      fields: {
        items: {
          type: "array",
          label: "Kenmerken",
          arrayFields: { icon, label: { type: "text", label: "Label" }, value: { type: "text", label: "Waarde" } },
          defaultItemProps: { icon: "check", label: "Label", value: "Waarde" },
          getItemSummary: (item: { label?: string }) => item.label || "Kenmerk",
          max: 4,
        },
        background: background(),
      },
      defaultProps: {
        items: [
          { icon: "pin", label: "Afhalen", value: "Voorschoten" },
          { icon: "clock", label: "Ophalen", value: "31 december" },
          { icon: "heart", label: "Opbrengst", value: "Goede doelen" },
        ],
        background: "soft",
      },
      render: ({ puck: _puck, ...props }: Record<string, unknown>) => <StatsBarSection {...(props as AnyProps)} />,
    },
    Products: {
      label: "Productenmodule (echte producten)",
      fields: {
        eyebrow: { type: "text", label: "Bovenregel" },
        title: { type: "text", label: "Kop" },
        text: { type: "textarea", label: richText("Tekst") },
        maxItems: { type: "number", label: "Maximaal aantal producten", min: 1, max: 24 },
        buttonLabel: { type: "text", label: "Knop naar alle producten (leeg = geen knop)" },
        background: background(),
      },
      defaultProps: {
        eyebrow: "Assortiment",
        title: "Bestel direct",
        text: "",
        maxItems: 8,
        buttonLabel: "Bekijk alle producten",
        background: "default",
      },
      render: ({ puck, ...props }: Record<string, unknown> & { puck?: { metadata?: unknown } }) => (
        <ProductsSection {...(props as AnyProps)} products={meta(puck).products} basePath={meta(puck).basePath} />
      ),
    },
    Donation: {
      label: "Donatie (bedrag kiezen)",
      fields: {
        eyebrow: { type: "text", label: "Bovenregel" },
        title: { type: "text", label: "Kop" },
        text: { type: "textarea", label: richText("Tekst") },
        background: background(),
      },
      defaultProps: {
        eyebrow: "Steun het goede doel",
        title: "Geen oliebollen nodig? Steun wel het goede doel",
        text: "Kies een bedrag of vul zelf een bedrag in. De hele opbrengst gaat naar de goede doelen van de Lionsclub.",
        background: "soft",
      },
      render: ({ puck, ...props }: Record<string, unknown> & { puck?: { metadata?: unknown } }) => (
        <DonationSection
          {...(props as AnyProps)}
          donation={meta(puck).donation}
          presetsCents={meta(puck).donationPresetsCents}
          isEditor={meta(puck).isEditor}
        />
      ),
    },
    Columns: {
      label: "Kolommen met iconen",
      fields: {
        eyebrow: { type: "text", label: "Bovenregel" },
        title: { type: "text", label: "Kop" },
        columns: {
          type: "radio",
          label: "Kolommen",
          options: [
            { label: "2", value: 2 },
            { label: "3", value: 3 },
            { label: "4", value: 4 },
          ],
        },
        items: {
          type: "array",
          label: "Kolommen",
          arrayFields: {
            icon,
            title: { type: "text", label: "Titel" },
            text: { type: "textarea", label: richText("Tekst") },
          },
          defaultItemProps: { icon: "check", title: "Titel", text: "Tekst" },
          getItemSummary: (item: { title?: string }) => item.title || "Kolom",
        },
        buttonLabel: { type: "text", label: "Knop onder de kolommen — tekst (leeg = geen knop)" },
        buttonLink: { type: "text", label: `Knop onder de kolommen — ${linkHelp}` },
        background: background(),
      },
      defaultProps: {
        eyebrow: "Zo werkt het",
        title: "In drie stappen",
        columns: 3,
        items: [
          { icon: "gift", title: "1. Kies", text: "Kies jouw producten in de webshop." },
          { icon: "euro", title: "2. Betaal", text: "Reken veilig af met iDEAL." },
          { icon: "pin", title: "3. Haal op", text: "Haal jouw bestelling op de afgesproken dag op." },
        ],
        background: "default",
      },
      render: ({ puck: _puck, ...props }: Record<string, unknown>) => <ColumnsSection {...(props as AnyProps)} />,
    },
    TextBlock: {
      label: "Tekst",
      fields: {
        eyebrow: { type: "text", label: "Bovenregel" },
        title: { type: "text", label: "Kop" },
        text: { type: "textarea", label: richText("Tekst") },
        align: {
          type: "radio",
          label: "Uitlijning",
          options: [
            { label: "Links", value: "left" },
            { label: "Midden", value: "center" },
          ],
        },
        background: background(),
      },
      defaultProps: {
        eyebrow: "",
        title: "Over ons",
        text: "Vertel hier iets over het evenement.",
        align: "left",
        background: "default",
      },
      render: ({ puck: _puck, ...props }: Record<string, unknown>) => <TextBlockSection {...(props as AnyProps)} />,
    },
    Faq: {
      label: "Veelgestelde vragen",
      fields: {
        eyebrow: { type: "text", label: "Bovenregel" },
        title: { type: "text", label: "Kop" },
        intro: { type: "textarea", label: richText("Inleiding") },
        items: {
          type: "array",
          label: "Vragen",
          arrayFields: {
            question: { type: "text", label: "Vraag" },
            answer: { type: "textarea", label: richText("Antwoord") },
            // Verbergen zonder te verwijderen: de vraag blijft bewaard en kan later weer aan.
            visible: {
              type: "radio",
              label: "Tonen op de website",
              options: [
                { label: "Ja", value: "yes" },
                { label: "Nee (verborgen)", value: "no" },
              ],
            },
          },
          defaultItemProps: { question: "Nieuwe vraag", answer: "", visible: "yes" },
          getItemSummary: (item: { question?: string; visible?: string }) =>
            `${item.visible === "no" ? "(verborgen) " : ""}${item.question || "Vraag"}`,
        },
        background: background(),
      },
      defaultProps: {
        title: "Veelgestelde vragen",
        items: [
          { question: "Waar kan ik mijn bestelling ophalen?", answer: "Vul hier de ophaallocatie in." },
          { question: "Wanneer kan ik ophalen?", answer: "Vul hier de ophaaltijden in." },
        ],
        background: "default",
      },
      render: ({ puck, ...props }: Record<string, unknown> & { puck?: { metadata?: unknown } }) => (
        <FaqSection {...(props as AnyProps)} isEditor={meta(puck).isEditor} />
      ),
    },
    Location: {
      label: "Locatie en tijden (met kaart)",
      fields: {
        eyebrow: { type: "text", label: "Bovenregel" },
        title: { type: "text", label: "Kop" },
        address: { type: "textarea", label: "Adres" },
        hours: {
          type: "array",
          label: "Tijden",
          arrayFields: { day: { type: "text", label: "Dag" }, time: { type: "text", label: "Tijd" } },
          defaultItemProps: { day: "31 december", time: "09:00 – 15:00" },
          getItemSummary: (item: { day?: string }) => item.day || "Dag",
        },
        mapQuery: { type: "text", label: "Kaart: zoekterm (leeg = adres)" },
        background: background(),
      },
      defaultProps: {
        eyebrow: "Ophalen",
        title: "Waar en wanneer",
        address: "Straat 1\n2251 AA Voorschoten",
        hours: [{ day: "31 december", time: "09:00 – 15:00" }],
        background: "soft",
      },
      render: ({ puck: _puck, ...props }: Record<string, unknown>) => <LocationSection {...(props as AnyProps)} />,
    },
    Gallery: {
      label: "Fotogalerij",
      fields: {
        title: { type: "text", label: "Kop" },
        images: {
          type: "array",
          label: "Foto's",
          arrayFields: { image: imageField("Foto"), caption: { type: "text", label: "Onderschrift" } },
          defaultItemProps: { image: "", caption: "" },
          getItemSummary: (item: { caption?: string }, i?: number) => item.caption || `Foto ${(i ?? 0) + 1}`,
        },
        background: background(),
      },
      defaultProps: { title: "", images: [{ image: "" }, { image: "" }, { image: "" }], background: "default" },
      render: ({ puck: _puck, ...props }: Record<string, unknown>) => <GallerySection {...(props as AnyProps)} />,
    },
    ImageBlock: {
      label: "Grote foto",
      fields: {
        image: imageField("Foto"),
        caption: { type: "text", label: "Onderschrift" },
        width: {
          type: "radio",
          label: "Breedte",
          options: [
            { label: "Smal", value: "contained" },
            { label: "Breed", value: "wide" },
          ],
        },
        background: background(),
      },
      defaultProps: { image: "", caption: "", width: "contained", background: "default" },
      render: ({ puck: _puck, ...props }: Record<string, unknown>) => <ImageBlockSection {...(props as AnyProps)} />,
    },
    CtaBand: {
      label: "Opvallende balk met knop",
      fields: {
        title: { type: "text", label: "Kop" },
        text: { type: "textarea", label: richText("Tekst") },
        buttonLabel: { type: "text", label: "Knop — tekst" },
        buttonLink: { type: "text", label: `Knop — ${linkHelp}` },
        background: background(),
      },
      defaultProps: {
        title: "Bestel nu jouw oliebollen",
        text: "",
        buttonLabel: "Naar de webshop",
        buttonLink: "/producten",
        background: "primary",
      },
      render: ({ puck, ...props }: Record<string, unknown> & { puck?: { metadata?: unknown } }) => (
        <CtaBandSection {...(props as AnyProps)} basePath={meta(puck).basePath} />
      ),
    },
    ContactForm: {
      label: "Contactformulier",
      fields: {
        eyebrow: { type: "text", label: "Bovenregel" },
        title: { type: "text", label: "Kop" },
        intro: { type: "textarea", label: richText("Tekst") },
        buttonLabel: { type: "text", label: "Knoptekst" },
        background: background(),
      },
      defaultProps: {
        eyebrow: "Contact",
        title: "Stuur ons een bericht",
        intro: "Vraag, opmerking of een grote bestelling? We reageren zo snel mogelijk.",
        buttonLabel: "Versturen",
        background: "default",
      },
      render: ({ puck, ...props }: Record<string, unknown> & { puck?: { metadata?: unknown } }) => (
        <ContactFormSection {...(props as AnyProps)} metadata={meta(puck)} />
      ),
    },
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
      render: ({ size }: { size?: "small" | "medium" | "large" }) => <SpacerSection size={size} />,
    },
  };

  // Elk blok: een optioneel anker (naam om naartoe te linken, bv. knop-link "#zo-werkt-het") en het
  // linkvoorvoegsel van het evenement voor links in de tekst ([webshop](/producten)).
  const anchorField = {
    type: "text",
    label: "Anker (naam om naartoe te linken, bv. zo-werkt-het; link er dan naartoe met #zo-werkt-het)",
  } as Field;
  for (const component of Object.values(components) as Array<{
    fields?: Record<string, Field>;
    render: (args: AnyProps) => React.ReactElement;
  }>) {
    component.fields = { ...component.fields, anchor: anchorField };
    const render = component.render;
    component.render = (args: AnyProps) => {
      const element = render({ ...args, basePath: meta(args?.puck).basePath });
      const id = normalizeAnchor(args?.anchor);
      // scroll-mt: de vaste kopbalk mag de bovenkant van het blok niet afdekken.
      return id ? (
        <div id={id} className="scroll-mt-28">
          {element}
        </div>
      ) : (
        element
      );
    };
  }

  return {
    categories: {
      opening: { title: "Opening", components: ["Hero", "StatsBar"] },
      inhoud: {
        title: "Inhoud",
        components: ["FeatureSplit", "Columns", "TextBlock", "Faq", "Location", "ContactForm"],
      },
      verkoop: { title: "Verkoop", components: ["Products", "Donation", "CtaBand"] },
      beeld: { title: "Beeld en ruimte", components: ["Gallery", "ImageBlock", "Spacer"] },
    },
    root: {
      fields: {
        headingFont: {
          type: "radio",
          label: "Lettertype koppen",
          options: [
            { label: "Thema", value: "theme" },
            { label: "Klassiek (schreef)", value: "serif" },
          ],
        },
      },
      defaultProps: { headingFont: "theme" },
      render: ({
        children,
        headingFont,
        puck,
      }: {
        children: React.ReactNode;
        headingFont?: "theme" | "serif";
        puck?: { metadata?: unknown };
      }) => (
        <PageRoot headingFont={headingFont} metadata={meta(puck)}>
          {children}
        </PageRoot>
      ),
    },
    components,
  } as unknown as Config;
}

/** Lege pagina als startpunt. */
export const EMPTY_PAGE = { root: { props: { headingFont: "theme" } }, content: [] } as unknown as Data;
