import type { CSSProperties, ReactNode } from "react";
import {
  Check,
  Clock,
  Euro,
  Gift,
  Heart,
  Leaf,
  MapPin,
  Phone,
  Sparkles,
  Star,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "../lib/cn";
import { DonationIcon } from "../components/donation-icon";
import { PartnerLogo, type PartnerLogoColor } from "../components/partner-logo";

/* Secties van de paginabouwer (config.tsx). Bewust zonder hooks of browser-API's, zodat ze zowel op
 * de server (de publieke site, Puck <Render>) als in de editor (admin) renderen. Alle kleuren via de
 * thema-tokens (bg-background, text-primary, ...), zodat elke sectie vanzelf de huisstijl van het
 * evenement volgt — ook een thema als "Oud en nieuw". */

export interface PageBuilderProduct {
  id: string;
  name: string;
  priceCents: number;
  imageUrl: string | null;
  soldOut: boolean;
}

/** Wat de pagina naast de opgeslagen inhoud nodig heeft (Puck `metadata`). */
export interface PageBuilderMetadata {
  products?: PageBuilderProduct[];
  /** Link-voorvoegsel van het evenement: "" op het eigen domein, "/<slug>" elders. */
  basePath?: string;
  /** Alleen in de editor: thema van het evenement, zodat de voorvertoning klopt. */
  themeStyle?: Record<string, string>;
  isDark?: boolean;
  /** Voor het contactformulier: bij welk evenement het hoort en naar welke pagina het terugkeert. */
  eventId?: string;
  currentPath?: string;
  contactStatus?: "sent" | "missing" | "error";
  /** In de editor: formulier niet echt laten versturen. */
  isEditor?: boolean;
  /** Op de publieke site: de echte donatiekeuze (client-component met de winkelwagen) voor het
   * donatieblok; ontbreekt in de editor (dan een voorbeeldweergave) of als er geen donatieproduct is. */
  donation?: ReactNode;
  /** Standaardbedragen van het donatieproduct, voor de voorbeeldweergave in de editor. */
  donationPresetsCents?: number[];
  /** Partner van het evenement (admin → Website → Partner), voor het logo in het openingsblok. */
  partner?: { name: string; wordmarkUrl: string; badgeUrl: string; logoColor: PartnerLogoColor } | null;
}

export type SectionBackground = "default" | "soft" | "card" | "primary" | "contrast";
export type IconName =
  "check" | "sparkles" | "users" | "clock" | "truck" | "heart" | "star" | "pin" | "euro" | "gift" | "phone" | "leaf";

export const ICONS: Record<IconName, LucideIcon> = {
  check: Check,
  sparkles: Sparkles,
  users: Users,
  clock: Clock,
  truck: Truck,
  heart: Heart,
  star: Star,
  pin: MapPin,
  euro: Euro,
  gift: Gift,
  phone: Phone,
  leaf: Leaf,
};

export const ICON_OPTIONS: { label: string; value: IconName }[] = [
  { label: "Vinkje", value: "check" },
  { label: "Sterretjes", value: "sparkles" },
  { label: "Mensen", value: "users" },
  { label: "Klok", value: "clock" },
  { label: "Bezorgwagen", value: "truck" },
  { label: "Hart", value: "heart" },
  { label: "Ster", value: "star" },
  { label: "Locatie", value: "pin" },
  { label: "Euro", value: "euro" },
  { label: "Cadeau", value: "gift" },
  { label: "Telefoon", value: "phone" },
  { label: "Blad", value: "leaf" },
];

export const BACKGROUND_OPTIONS: { label: string; value: SectionBackground }[] = [
  { label: "Pagina", value: "default" },
  { label: "Zacht", value: "soft" },
  { label: "Kaart", value: "card" },
  { label: "Hoofdkleur", value: "primary" },
  { label: "Contrast (donker/licht omgekeerd)", value: "contrast" },
];

function Icon({ name, className }: { name?: string; className?: string }) {
  const Cmp = ICONS[(name as IconName) ?? "check"] ?? Check;
  return <Cmp aria-hidden className={cn("size-5 shrink-0", className)} />;
}

/** Interne links ("/producten", "/winkelwagen") krijgen het voorvoegsel van het evenement; externe
 * links, mail/telefoon en ankers blijven zoals ze zijn. */
export function resolveHref(link: string | undefined, basePath = ""): string {
  const href = (link ?? "").trim();
  if (!href) return "#";
  if (/^(https?:|mailto:|tel:|#)/i.test(href)) return href;
  if (href.startsWith("/")) {
    if (/^\/afmelden(\/|$|\?)/.test(href)) return href;
    return `${basePath}${href}` || "/";
  }
  return href;
}

/** Ankernaam van een blok: kleine letters, spaties → "-", alleen a-z, 0-9 en "-" (een "#" vooraan mag). */
export function normalizeAnchor(value: unknown): string {
  return String(value ?? "")
    .trim()
    .replace(/^#/, "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Eén regel tekst met eenvoudige opmaak: [linktekst](/producten), [tekst](#anker) of
 * [tekst](https://...), en **vet**. Alles verder is gewone tekst (geen HTML). */
export function InlineText({ line, basePath }: { line: string; basePath?: string }) {
  const out: ReactNode[] = [];
  const pattern = /\[([^\]]+)\]\(([^)\s]+)\)|\*\*(.+?)\*\*/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(line))) {
    if (match.index > last) out.push(line.slice(last, match.index));
    if (match[1] !== undefined) {
      const raw = match[2]!;
      const safe = /^(https?:|mailto:|tel:|#|\/)/i.test(raw);
      const href = safe ? resolveHref(raw, basePath) : "#";
      const external = /^https?:/i.test(raw);
      out.push(
        <a
          key={match.index}
          href={href}
          className="font-semibold underline underline-offset-2 hover:opacity-80"
          {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
        >
          {match[1]}
        </a>,
      );
    } else {
      out.push(<strong key={match.index}>{match[3]}</strong>);
    }
    last = match.index + match[0].length;
  }
  if (last < line.length) out.push(line.slice(last));
  return <>{out}</>;
}

/** Lap tekst met lege regels → alinea's; enkele regelovergang blijft een <br>. Links en vet: zie
 * InlineText. */
export function Paragraphs({ text, className, basePath }: { text?: string; className?: string; basePath?: string }) {
  const parts = (text ?? "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <>
      {parts.map((p, i) => (
        <p key={i} className={className}>
          {p.split("\n").map((line, j) => (
            <span key={j}>
              {j > 0 && <br />}
              <InlineText line={line} basePath={basePath} />
            </span>
          ))}
        </p>
      ))}
    </>
  );
}

const BG_CLASS: Record<SectionBackground, string> = {
  default: "bg-background text-foreground",
  soft: "bg-muted/60 text-foreground",
  card: "bg-card text-card-foreground",
  primary: "bg-primary text-primary-foreground",
  contrast: "bg-foreground text-background",
};

export function Section({
  background = "default",
  children,
  className,
  padding = "normal",
}: {
  background?: SectionBackground;
  children: ReactNode;
  className?: string;
  padding?: "normal" | "compact";
}) {
  return (
    <section
      className={cn(BG_CLASS[background] ?? BG_CLASS.default, padding === "compact" ? "py-8" : "py-14 md:py-20")}
    >
      <div className={cn("mx-auto w-full max-w-6xl px-5", className)}>{children}</div>
    </section>
  );
}

/** Op een gekleurde achtergrond moeten accenten (eyebrow-stip, iconen) niet in de hoofdkleur zelf. */
function accentClass(background?: SectionBackground) {
  return background === "primary" || background === "contrast" ? "text-current opacity-90" : "text-primary";
}

export function Eyebrow({
  text,
  background,
  center,
}: {
  text?: string;
  background?: SectionBackground;
  center?: boolean;
}) {
  if (!text) return null;
  return (
    <p
      className={cn(
        "mb-3 flex items-center gap-2 text-xs font-semibold tracking-[0.2em] uppercase",
        center && "justify-center",
      )}
    >
      <span
        className={cn("inline-block size-2.5 rounded-full", background === "primary" ? "bg-current" : "bg-primary")}
      />
      <span className={background === "primary" || background === "contrast" ? "opacity-90" : "text-foreground/80"}>
        {text}
      </span>
    </p>
  );
}

function ButtonLink({
  label,
  link,
  basePath,
  variant,
  background,
}: {
  label?: string;
  link?: string;
  basePath?: string;
  variant: "solid" | "outline";
  background?: SectionBackground;
}) {
  if (!label) return null;
  const onColored = background === "primary" || background === "contrast";
  const cls =
    variant === "solid"
      ? onColored
        ? "bg-background text-foreground hover:bg-background/90"
        : "bg-primary text-primary-foreground hover:bg-primary/90"
      : onColored
        ? "border-2 border-current hover:bg-white/10"
        : "border-2 border-primary/60 text-foreground hover:bg-primary/10";
  return (
    <a
      href={resolveHref(link, basePath)}
      className={cn(
        "inline-flex items-center justify-center rounded-xl px-6 py-3.5 text-base font-semibold transition-colors",
        cls,
      )}
    >
      {label}
    </a>
  );
}

function Picture({ src, className, alt = "" }: { src?: string; className?: string; alt?: string }) {
  if (!src) {
    return (
      <div className={cn("flex items-center justify-center bg-muted text-sm text-muted-foreground", className)}>
        Kies een foto
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} className={cn("object-cover", className)} />;
}

// Gewicht via een variabele: Anton (thema) heeft maar één gewicht, de schreefletter wordt zwaar.
const headingClass = "font-display leading-[1.05] tracking-tight [font-weight:var(--pb-heading-weight,400)]";

/* ---------------------------------------------------------------------------------------------- */

export interface HeroProps {
  eyebrow?: string;
  title: string;
  text?: string;
  primaryLabel?: string;
  primaryLink?: string;
  secondaryLabel?: string;
  secondaryLink?: string;
  note?: string;
  /** Logo van de partner (admin → Website) onder de knoppen tonen. */
  partnerLogo?: "yes" | "no";
  /** Regeltje voor het partnerlogo, bv. "Gebakken door". */
  partnerLabel?: string;
  image?: string;
  imagePosition?: "right" | "left" | "none";
  background?: SectionBackground;
}

export function HeroSection(props: HeroProps & { basePath?: string; metadata?: PageBuilderMetadata }) {
  const { imagePosition = "right", background = "soft" } = props;
  const hasImage = imagePosition !== "none";
  return (
    <Section background={background}>
      <div className={cn("grid items-center gap-10", hasImage && "md:grid-cols-2")}>
        <div className={cn(imagePosition === "left" && "md:order-2", !hasImage && "mx-auto max-w-3xl text-center")}>
          <Eyebrow text={props.eyebrow} background={background} center={!hasImage} />
          <h1 className={cn(headingClass, "text-4xl sm:text-5xl lg:text-6xl")}>{props.title}</h1>
          {props.text && (
            <div className="mt-5 text-lg opacity-85 sm:text-xl">
              <Paragraphs text={props.text} basePath={props.basePath} />
            </div>
          )}
          <div className={cn("mt-8 flex flex-wrap gap-3", !hasImage && "justify-center")}>
            <ButtonLink
              label={props.primaryLabel}
              link={props.primaryLink}
              basePath={props.basePath}
              variant="solid"
              background={background}
            />
            <ButtonLink
              label={props.secondaryLabel}
              link={props.secondaryLink}
              basePath={props.basePath}
              variant="outline"
              background={background}
            />
          </div>
          {props.partnerLogo === "yes" && (
            <HeroPartner label={props.partnerLabel} metadata={props.metadata} center={!hasImage} />
          )}
          {props.note && <p className="mt-5 text-sm opacity-80">{props.note}</p>}
        </div>
        {hasImage && (
          <Picture src={props.image} className="aspect-[4/3] w-full rounded-3xl shadow-xl md:aspect-[5/4]" />
        )}
      </div>
    </Section>
  );
}

function HeroPartner({ label, metadata, center }: { label?: string; metadata?: PageBuilderMetadata; center: boolean }) {
  const partner = metadata?.partner;
  const src = partner?.wordmarkUrl || partner?.badgeUrl;
  if (!partner || !src) {
    // Alleen in de editor een hint; op de site gewoon niets.
    return metadata?.isEditor ? (
      <p className="mt-6 text-sm italic opacity-70">
        Partnerlogo: stel eerst een partner met logo in bij Website → Partner.
      </p>
    ) : null;
  }
  return (
    <div className={cn("mt-7 flex flex-wrap items-center gap-x-4 gap-y-2", center && "justify-center")}>
      {label && <span className="text-xs font-semibold tracking-[0.2em] uppercase opacity-75">{label}</span>}
      <PartnerLogo
        src={src}
        alt={partner.name}
        // In het openingsblok altijd de tekstkleur van het blok (de achtergrond verschilt per blok en
        // thema; de themakleur kan er wegvallen, bv. goud op crème). Originele kleuren blijven origineel.
        color={partner.logoColor === "original" ? "original" : "text"}
        className={partner.wordmarkUrl ? "h-9 sm:h-11" : "h-14 sm:h-16"}
      />
    </div>
  );
}

export interface FeatureSplitProps {
  eyebrow?: string;
  title: string;
  text?: string;
  items?: { icon?: IconName; title?: string; text?: string }[];
  primaryLabel?: string;
  primaryLink?: string;
  secondaryLabel?: string;
  secondaryLink?: string;
  image?: string;
  imagePosition?: "right" | "left";
  background?: SectionBackground;
}

export function FeatureSplitSection(props: FeatureSplitProps & { basePath?: string }) {
  const { background = "primary", imagePosition = "right" } = props;
  return (
    <Section background={background}>
      <div className="grid items-center gap-10 md:grid-cols-[1.15fr_1fr]">
        <div className={cn(imagePosition === "left" && "md:order-2")}>
          <Eyebrow text={props.eyebrow} background={background} />
          <h2 className={cn(headingClass, "text-3xl sm:text-4xl lg:text-5xl")}>{props.title}</h2>
          {props.text && (
            <div className="mt-4 text-lg opacity-90">
              <Paragraphs text={props.text} basePath={props.basePath} />
            </div>
          )}
          {(props.items ?? []).length > 0 && (
            <ul className="mt-6 flex flex-col gap-4">
              {(props.items ?? []).map((item, i) => (
                <li key={i} className="flex gap-3">
                  <Icon name={item.icon} className={cn("mt-0.5", accentClass(background))} />
                  <div>
                    {item.title && <p className="font-semibold">{item.title}</p>}
                    {item.text && (
                      <div className="opacity-85">
                        <Paragraphs text={item.text} basePath={props.basePath} />
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-8 flex flex-wrap gap-3">
            <ButtonLink
              label={props.primaryLabel}
              link={props.primaryLink}
              basePath={props.basePath}
              variant="solid"
              background={background}
            />
            <ButtonLink
              label={props.secondaryLabel}
              link={props.secondaryLink}
              basePath={props.basePath}
              variant="outline"
              background={background}
            />
          </div>
        </div>
        <Picture src={props.image} className="aspect-[4/3] w-full rounded-3xl shadow-xl" />
      </div>
    </Section>
  );
}

export interface StatsBarProps {
  items?: { icon?: IconName; label?: string; value?: string }[];
  background?: SectionBackground;
}

export function StatsBarSection({ items = [], background = "soft" }: StatsBarProps) {
  return (
    <Section background={background} padding="compact">
      <div className="grid gap-6 border-y border-border/70 py-6 sm:grid-cols-2 lg:grid-flow-col lg:grid-cols-none lg:auto-cols-fr">
        {items.map((item, i) => (
          <div key={i} className={cn("flex items-center gap-3", i > 0 && "lg:border-l lg:border-border/70 lg:pl-6")}>
            <Icon name={item.icon} className={cn("size-6", accentClass(background))} />
            <div>
              {item.label && (
                <p className="text-xs font-semibold tracking-[0.15em] uppercase opacity-70">{item.label}</p>
              )}
              {item.value && <p className="text-lg font-semibold">{item.value}</p>}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

export interface FaqProps {
  eyebrow?: string;
  title: string;
  intro?: string;
  /** visible "no" = verborgen op de website (wel bewaard); ontbreekt = zichtbaar. */
  items?: { question?: string; answer?: string; visible?: string }[];
  background?: SectionBackground;
}

export function FaqSection({
  eyebrow,
  title,
  intro,
  items = [],
  background = "default",
  basePath,
  isEditor = false,
}: FaqProps & { basePath?: string; isEditor?: boolean }) {
  // Op de website alleen de zichtbare vragen; in de editor ook de verborgen, vaag en met een label.
  const shown = isEditor ? items : items.filter((item) => item.visible !== "no");
  const firstVisible = shown.findIndex((item) => item.visible !== "no");
  return (
    <Section background={background}>
      <Eyebrow text={eyebrow} background={background} />
      <h2 className={cn(headingClass, "text-3xl sm:text-4xl lg:text-5xl")}>{title}</h2>
      {intro && (
        <div className="mt-3 max-w-3xl text-lg opacity-85">
          <Paragraphs text={intro} basePath={basePath} />
        </div>
      )}
      <div className="mx-auto mt-10 flex max-w-4xl flex-col gap-4">
        {shown.map((item, i) => (
          <details
            key={i}
            open={i === firstVisible}
            className={cn(
              "group rounded-2xl border border-border bg-card px-6 py-5 text-card-foreground open:border-primary/50",
              item.visible === "no" && "border-dashed opacity-50",
            )}
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display text-lg [font-weight:var(--pb-heading-weight,400)] [&::-webkit-details-marker]:hidden">
              <span>
                {item.question}
                {item.visible === "no" && (
                  <span className="ml-2 rounded bg-muted px-2 py-0.5 align-middle font-sans text-xs font-medium">
                    verborgen op de website
                  </span>
                )}
              </span>
              <span aria-hidden className="text-primary transition-transform group-open:rotate-180">
                ▾
              </span>
            </summary>
            <div className="mt-3 text-base opacity-85">
              <Paragraphs text={item.answer} basePath={basePath} />
            </div>
          </details>
        ))}
      </div>
    </Section>
  );
}

export interface ProductsProps {
  eyebrow?: string;
  title?: string;
  text?: string;
  maxItems?: number;
  buttonLabel?: string;
  background?: SectionBackground;
}

export function ProductsSection(props: ProductsProps & { products?: PageBuilderProduct[]; basePath?: string }) {
  const { background = "default", maxItems = 8 } = props;
  const products = (props.products ?? []).slice(0, Math.max(1, maxItems));
  const euro = (c: number) => `€${(c / 100).toFixed(2).replace(".", ",")}`;
  return (
    <Section background={background}>
      <div className="text-center">
        <Eyebrow text={props.eyebrow} background={background} center />
        {props.title && <h2 className={cn(headingClass, "text-3xl sm:text-4xl lg:text-5xl")}>{props.title}</h2>}
        {props.text && (
          <div className="mx-auto mt-3 max-w-2xl text-lg opacity-85">
            <Paragraphs text={props.text} basePath={props.basePath} />
          </div>
        )}
      </div>
      {products.length === 0 ? (
        <p className="mt-8 text-center text-sm opacity-70">Hier verschijnen de actieve producten van dit evenement.</p>
      ) : (
        <div className="mt-10 flex flex-wrap justify-center gap-5">
          {products.map((p) => (
            <a
              key={p.id}
              href={resolveHref(`/producten/${p.id}`, props.basePath)}
              className="group w-[calc(50%-0.625rem)] overflow-hidden rounded-2xl border border-border bg-card text-card-foreground shadow-sm transition-shadow hover:shadow-lg sm:w-[calc(33.333%-0.84rem)] lg:w-[calc(25%-0.94rem)]"
            >
              <Picture
                src={p.imageUrl ?? undefined}
                className="aspect-square w-full bg-white transition-transform group-hover:scale-[1.02]"
              />
              <div className="p-4">
                <p className="font-semibold">{p.name}</p>
                <p className="mt-1 text-sm opacity-75">{p.soldOut ? "Uitverkocht" : euro(p.priceCents)}</p>
              </div>
            </a>
          ))}
        </div>
      )}
      {props.buttonLabel && (
        <div className="mt-10 flex justify-center">
          <ButtonLink
            label={props.buttonLabel}
            link="/producten"
            basePath={props.basePath}
            variant="solid"
            background={background}
          />
        </div>
      )}
    </Section>
  );
}

export interface DonationProps {
  eyebrow?: string;
  title?: string;
  text?: string;
  background?: SectionBackground;
  basePath?: string;
}

/** Donatieblok ("Geen oliebollen nodig? Steun wel het goede doel"): kop + tekst, met daaronder de
 * echte bedragkeuze van de site (metadata.donation). In de editor een voorbeeld van de knoppen. */
export function DonationSection(
  props: DonationProps & { donation?: ReactNode; presetsCents?: number[]; isEditor?: boolean },
) {
  const { background = "soft" } = props;
  const presets = props.presetsCents && props.presetsCents.length > 0 ? props.presetsCents : [500, 1000, 2500];
  const euro = (c: number) => (c % 100 === 0 ? `€${c / 100}` : `€${(c / 100).toFixed(2).replace(".", ",")}`);
  return (
    <Section background={background}>
      <div className="mx-auto max-w-2xl text-center">
        <DonationIcon className="mx-auto mb-4 size-16 text-[var(--donation-primary,var(--primary))]" />
        <Eyebrow text={props.eyebrow} background={background} center />
        {props.title && <h2 className={cn(headingClass, "text-3xl sm:text-4xl")}>{props.title}</h2>}
        {props.text && (
          <div className="mx-auto mt-3 max-w-2xl text-lg opacity-85">
            <Paragraphs text={props.text} basePath={props.basePath} />
          </div>
        )}
      </div>
      <div className="mx-auto mt-8 max-w-xl text-left">
        {props.donation ??
          (props.isEditor ? (
            <div className="rounded-2xl border-2 border-primary bg-[var(--donation-primary,#fff)] p-5 text-neutral-900">
              <div className="flex flex-wrap gap-2">
                {[...presets.map(euro), "Ander bedrag"].map((label) => (
                  <span
                    key={label}
                    className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium"
                  >
                    {label}
                  </span>
                ))}
              </div>
              <p className="mt-3 text-xs text-neutral-500">
                Voorbeeld: op de website kiest de bezoeker hier een bedrag en legt de donatie in de winkelwagen.
              </p>
            </div>
          ) : (
            <p className="text-center text-sm opacity-70">
              Doneren is op dit moment niet mogelijk (geen actief donatieproduct).
            </p>
          ))}
      </div>
    </Section>
  );
}

export interface TextBlockProps {
  eyebrow?: string;
  title?: string;
  text?: string;
  align?: "left" | "center";
  background?: SectionBackground;
}

export function TextBlockSection({
  eyebrow,
  title,
  text,
  align = "left",
  background = "default",
  basePath,
}: TextBlockProps & { basePath?: string }) {
  return (
    <Section background={background}>
      <div className={cn("max-w-3xl", align === "center" && "mx-auto text-center")}>
        <Eyebrow text={eyebrow} background={background} center={align === "center"} />
        {title && <h2 className={cn(headingClass, "text-3xl sm:text-4xl")}>{title}</h2>}
        <div className="mt-4 flex flex-col gap-4 text-lg opacity-90">
          <Paragraphs text={text} basePath={basePath} />
        </div>
      </div>
    </Section>
  );
}

export interface ColumnsProps {
  eyebrow?: string;
  title?: string;
  columns?: 2 | 3 | 4;
  items?: { icon?: IconName; title?: string; text?: string }[];
  /** Knop gecentreerd onder de kolommen; leeg = geen knop. */
  buttonLabel?: string;
  buttonLink?: string;
  background?: SectionBackground;
}

export function ColumnsSection({
  eyebrow,
  title,
  columns = 3,
  items = [],
  background = "default",
  buttonLabel,
  buttonLink,
  basePath,
}: ColumnsProps & { basePath?: string }) {
  const grid =
    { 2: "md:grid-cols-2", 3: "md:grid-cols-3", 4: "md:grid-cols-2 lg:grid-cols-4" }[columns] ?? "md:grid-cols-3";
  return (
    <Section background={background}>
      {(eyebrow || title) && (
        <div className="mb-10 text-center">
          <Eyebrow text={eyebrow} background={background} center />
          {title && <h2 className={cn(headingClass, "text-3xl sm:text-4xl lg:text-5xl")}>{title}</h2>}
        </div>
      )}
      <div className={cn("grid gap-5", grid)}>
        {items.map((item, i) => (
          <div key={i} className="rounded-2xl border border-border bg-card p-6 text-card-foreground">
            <span className="mb-4 inline-flex size-11 items-center justify-center rounded-xl bg-primary/15 text-primary">
              <Icon name={item.icon} />
            </span>
            {item.title && (
              <p className="font-display text-xl [font-weight:var(--pb-heading-weight,400)]">{item.title}</p>
            )}
            {item.text && (
              <div className="mt-2 opacity-85">
                <Paragraphs text={item.text} basePath={basePath} />
              </div>
            )}
          </div>
        ))}
      </div>
      {buttonLabel && (
        <div className="mt-8 flex justify-center">
          <ButtonLink
            label={buttonLabel}
            link={buttonLink}
            basePath={basePath}
            variant="solid"
            background={background}
          />
        </div>
      )}
    </Section>
  );
}

export interface GalleryProps {
  title?: string;
  images?: { image?: string; caption?: string }[];
  background?: SectionBackground;
}

export function GallerySection({ title, images = [], background = "default" }: GalleryProps) {
  return (
    <Section background={background}>
      {title && <h2 className={cn(headingClass, "mb-8 text-center text-3xl sm:text-4xl")}>{title}</h2>}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        {images.map((img, i) => (
          <figure key={i} className="overflow-hidden rounded-2xl">
            <Picture src={img.image} className="aspect-square w-full" />
            {img.caption && <figcaption className="mt-2 text-sm opacity-75">{img.caption}</figcaption>}
          </figure>
        ))}
      </div>
    </Section>
  );
}

export interface CtaBandProps {
  title: string;
  text?: string;
  buttonLabel?: string;
  buttonLink?: string;
  background?: SectionBackground;
}

export function CtaBandSection(props: CtaBandProps & { basePath?: string }) {
  const { background = "primary" } = props;
  return (
    <Section background={background}>
      <div className="flex flex-col items-center gap-5 text-center">
        <h2 className={cn(headingClass, "max-w-3xl text-3xl sm:text-4xl lg:text-5xl")}>{props.title}</h2>
        {props.text && (
          <div className="max-w-2xl text-lg opacity-90">
            <Paragraphs text={props.text} basePath={props.basePath} />
          </div>
        )}
        <ButtonLink
          label={props.buttonLabel}
          link={props.buttonLink}
          basePath={props.basePath}
          variant="solid"
          background={background}
        />
      </div>
    </Section>
  );
}

export interface LocationProps {
  eyebrow?: string;
  title?: string;
  address?: string;
  hours?: { day?: string; time?: string }[];
  mapQuery?: string;
  background?: SectionBackground;
}

export function LocationSection({
  eyebrow,
  title,
  address,
  hours = [],
  mapQuery,
  background = "soft",
  basePath,
}: LocationProps & { basePath?: string }) {
  const query = (mapQuery || address || "").replace(/\n/g, ", ").trim();
  return (
    <Section background={background}>
      <div className="grid items-start gap-10 md:grid-cols-2">
        <div>
          <Eyebrow text={eyebrow} background={background} />
          {title && <h2 className={cn(headingClass, "text-3xl sm:text-4xl")}>{title}</h2>}
          {address && (
            <div className="mt-5 flex gap-3 text-lg">
              <Icon name="pin" className={cn("mt-1", accentClass(background))} />
              <div>
                <Paragraphs text={address} basePath={basePath} />
              </div>
            </div>
          )}
          {hours.length > 0 && (
            <dl className="mt-6 flex flex-col gap-2">
              {hours.map((h, i) => (
                <div key={i} className="flex justify-between gap-6 border-b border-border/60 pb-2">
                  <dt className="font-semibold">{h.day}</dt>
                  <dd className="opacity-85">{h.time}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {query ? (
          <iframe
            title="Kaart"
            src={`https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`}
            loading="lazy"
            className="aspect-[4/3] w-full rounded-3xl border-0 shadow-xl"
          />
        ) : (
          <Picture className="aspect-[4/3] w-full rounded-3xl" />
        )}
      </div>
    </Section>
  );
}

export interface ImageBlockProps {
  image?: string;
  caption?: string;
  width?: "contained" | "wide";
  background?: SectionBackground;
}

export function ImageBlockSection({ image, caption, width = "contained", background = "default" }: ImageBlockProps) {
  return (
    <Section background={background} padding="compact" className={width === "contained" ? "max-w-4xl" : undefined}>
      <Picture src={image} className="aspect-[16/9] w-full rounded-3xl shadow-lg" />
      {caption && <p className="mt-3 text-center text-sm opacity-75">{caption}</p>}
    </Section>
  );
}

export function SpacerSection({ size = "medium" }: { size?: "small" | "medium" | "large" }) {
  return <div className={{ small: "h-6", medium: "h-14", large: "h-28" }[size] ?? "h-14"} aria-hidden />;
}

export interface ContactFormProps {
  eyebrow?: string;
  title?: string;
  intro?: string;
  buttonLabel?: string;
  background?: SectionBackground;
}

const fieldClass =
  "w-full rounded-xl border border-input bg-background px-4 py-3 text-base text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/30";

/** Contactformulier zonder JavaScript: post naar /api/contact (apps/web), dat het bericht naar de
 * club mailt en terugstuurt naar deze pagina met ?verzonden=1 of ?fout=... (metadata.contactStatus). */
export function ContactFormSection(props: ContactFormProps & { metadata?: PageBuilderMetadata }) {
  const { background = "default", metadata } = props;
  const status = metadata?.contactStatus;
  return (
    <Section background={background}>
      <div className="mx-auto max-w-2xl">
        <Eyebrow text={props.eyebrow} background={background} />
        {props.title && <h2 className={cn(headingClass, "text-3xl sm:text-4xl")}>{props.title}</h2>}
        {props.intro && (
          <div className="mt-3 text-lg opacity-85">
            <Paragraphs text={props.intro} basePath={props.metadata?.basePath} />
          </div>
        )}
        {status === "sent" ? (
          <p role="status" className="mt-8 rounded-2xl border border-primary/50 bg-primary/10 px-5 py-4 text-base">
            Bedankt voor jouw bericht! We reageren zo snel mogelijk.
          </p>
        ) : (
          <form
            method="post"
            action={metadata?.isEditor ? undefined : "/api/contact"}
            className="mt-8 flex flex-col gap-4 rounded-3xl border border-border bg-card p-6 text-card-foreground"
          >
            <input type="hidden" name="eventId" value={metadata?.eventId ?? ""} />
            <input type="hidden" name="return" value={metadata?.currentPath ?? "/"} />
            {/* Honeypot tegen spambots: verborgen voor mensen. */}
            <input
              type="text"
              name="website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="absolute left-[-9999px] h-0 w-0 opacity-0"
            />
            {status === "missing" && (
              <p className="text-sm text-destructive">Vul jouw naam, e-mailadres en bericht in.</p>
            )}
            {status === "error" && (
              <p className="text-sm text-destructive">Versturen is niet gelukt. Probeer het later nog eens.</p>
            )}
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Naam
              <input name="naam" required className={fieldClass} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              E-mailadres
              <input name="email" type="email" required className={fieldClass} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Bericht
              <textarea name="bericht" required rows={5} className={fieldClass} />
            </label>
            <button
              type="submit"
              className="mt-2 inline-flex w-fit items-center justify-center rounded-xl bg-primary px-6 py-3.5 text-base font-semibold text-primary-foreground hover:bg-primary/90"
            >
              {props.buttonLabel || "Versturen"}
            </button>
          </form>
        )}
      </div>
    </Section>
  );
}

/** Wrapper om de hele pagina: koppen-lettertype en (alleen in de editor) het thema van het evenement. */
export function PageRoot({
  children,
  headingFont = "theme",
  metadata,
}: {
  children: ReactNode;
  headingFont?: "theme" | "serif";
  metadata?: PageBuilderMetadata;
}) {
  const style: CSSProperties = {
    ...(metadata?.themeStyle as CSSProperties | undefined),
    ...(headingFont === "serif"
      ? ({ "--font-display": "var(--font-fraunces)", "--pb-heading-weight": "800" } as CSSProperties)
      : {}),
  };
  return (
    <div
      className={cn("pb-root", metadata?.isDark && "dark", metadata?.themeStyle && "bg-background text-foreground")}
      style={style}
    >
      {children}
    </div>
  );
}
