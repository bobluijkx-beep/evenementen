/* E-mailsecties van de e-mailbouwer als pure HTML-strings: tabellen en inline stijlen, want
 * Outlook, Gmail en Apple Mail ondersteunen geen moderne CSS. Dezelfde functies leveren de
 * voorvertoning in de editor (config.tsx) en de verzendklare HTML (compile.ts), zodat wat je ziet
 * ook is wat er verstuurd wordt. Placeholders ({{voornaam}}, {{bestelling}}, ...) blijven staan en
 * worden pas bij het versturen ingevuld (packages/core/src/email). */

export interface EmailTheme {
  accentColor: string;
  textColor: string;
  backgroundColor: string;
  fontFamily: string;
  /** Lettertype van koppen; standaard hetzelfde als de tekst. */
  headingFontFamily: string;
  /** Kleur van een donker vlak (Openingsblok/Kerngegevens "donker"), bv. het nachtblauw van de website. */
  darkColor: string;
  /** Kleur van een zacht vlak, bv. het crème van de website. */
  softColor: string;
}

export const FONT_OPTIONS = [
  { label: "Arial (strak)", value: "Arial, Helvetica, sans-serif" },
  { label: "Verdana (breed, leesbaar)", value: "Verdana, Geneva, sans-serif" },
  { label: "Georgia (klassiek)", value: "Georgia, 'Times New Roman', serif" },
  { label: "Trebuchet (vriendelijk)", value: "'Trebuchet MS', Arial, sans-serif" },
];

export const DEFAULT_THEME: EmailTheme = {
  accentColor: "#1d4ed8",
  textColor: "#1f2937",
  backgroundColor: "#ffffff",
  fontFamily: FONT_OPTIONS[0].value,
  headingFontFamily: FONT_OPTIONS[0].value,
  darkColor: "#0f172a",
  softColor: "#f5f1e8",
};

/** Leesbare tekstkleur op een achtergrond: donker op licht (bv. goud), wit op donker. */
export function textOn(background: string): string {
  const hex = background.replace("#", "");
  const full = hex.length === 3 ? hex.replace(/./g, (c) => c + c) : hex;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  return luminance > 0.45 ? "#111827" : "#ffffff";
}

function esc(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Alleen een geldige kleurcode doorlaten (#rgb/#rrggbb), anders de terugvalwaarde. */
export function safeColor(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(value.trim()) ? value.trim() : fallback;
}

/** Links: http(s), mailto, tel en placeholders ({{ticketlink}}); al het andere wordt "#". */
function safeHref(value: string | undefined): string {
  const href = (value ?? "").trim();
  if (/^(https?:\/\/|mailto:|tel:)/i.test(href) || /^\{\{[a-z_]+\}\}$/.test(href)) return esc(href);
  return "#";
}

/** Placeholders die gewone tekst opleveren en dus wél in een alinea horen (zie richText). */
const TEXT_PLACEHOLDERS = new Set(["{{afhaalinfo}}", "{{afhaal_instructie}}"]);

/** Tekst met eenvoudige opmaak: lege regel = nieuwe alinea, enter = nieuwe regel, **vet**,
 * [tekst](https://link). HTML in de tekst wordt onschadelijk gemaakt. */
export function richText(text: string | undefined, theme: EmailTheme, size = 16): string {
  const paragraphs = (text ?? "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return paragraphs
    .map((p) => {
      let html = esc(p)
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, url: string) => {
          const href = safeHref(url.replace(/&amp;/g, "&"));
          return `<a href="${href}" style="color:${theme.accentColor};text-decoration:underline;">${label}</a>`;
        })
        .replace(/\n/g, "<br>");
      // Losse placeholders die zelf HTML opleveren ({{bestelling}}, {{tickets_sectie}}, ...) niet in
      // een <p> laten staan.
      // {{afhaalinfo}} en {{afhaal_instructie}} zijn gewone tekst en krijgen dus wél de alinea-opmaak (en
      // daarmee ruimte ertussen).
      if (/^\{\{[a-z_]+\}\}$/.test(p) && !TEXT_PLACEHOLDERS.has(p)) return html;
      html = `<p style="margin:0 0 14px;font-size:${size}px;line-height:1.55;color:${theme.textColor};">${html}</p>`;
      return html;
    })
    .join("");
}

/** wa.me-link met een eigen bericht. {{ticketlink}} blijft staan (wordt per mailing ingevuld; zonder
 * {{ticketlink}} en zonder eigen link komt die achteraan). Leeg = het algemene bericht uit Instellingen. */
export function whatsappShareHref(text: string | undefined): string {
  const message = (text ?? "").trim();
  if (!message) return "{{whatsapp_share_link}}";
  const withLink =
    message.includes("{{ticketlink}}") || /https?:\/\//i.test(message) ? message : `${message} {{ticketlink}}`;
  return `https://wa.me/?text=${withLink
    .split("{{ticketlink}}")
    .map((part) => encodeURIComponent(part))
    .join("{{ticketlink}}")}`;
}

/** Facebook-deellink voor een eigen link (bv. een campagnelink /k/... om bezoekers via Facebook apart te
 * meten). Leeg of {{ticketlink}} = de link van deze mailing. Alleen http(s)-links. */
export function facebookShareHref(link: string | undefined): string {
  const url = (link ?? "").trim();
  if (!url || url.includes("{{ticketlink}}") || !/^https?:\/\/[^\s"<>]+$/i.test(url)) return "{{facebook_share_link}}";
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}

const row = (inner: string, padding = "0 32px") => `<tr><td style="padding:${padding};">${inner}</td></tr>`;

/** Knop in de accentkleur, met automatisch leesbare tekstkleur. */
function buttonHtml(label: string, link: string, align: "left" | "center", theme: EmailTheme): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${align}" style="margin:8px ${align === "center" ? "auto" : "0"} 18px;"><tr><td style="border-radius:10px;background:${theme.accentColor};"><a href="${safeHref(link)}" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:bold;color:${textOn(theme.accentColor)};text-decoration:none;border-radius:10px;">${esc(label)}</a></td></tr></table>`;
}

/** Kleuren van een vlak (Openingsblok, Kerngegevens): achtergrond, tekst en kleine bovenregel. */
function panelColors(background: unknown, theme: EmailTheme) {
  if (background === "dark") {
    return {
      bg: theme.darkColor,
      fg: textOn(theme.darkColor),
      eyebrow: theme.accentColor,
      muted: textOn(theme.darkColor),
    };
  }
  if (background === "white") {
    return { bg: theme.backgroundColor, fg: theme.textColor, eyebrow: theme.accentColor, muted: "#6b7280" };
  }
  return { bg: theme.softColor, fg: theme.textColor, eyebrow: "#6b7280", muted: "#6b7280" };
}

const eyebrowHtml = (text: string, color: string, align: string) =>
  text
    ? `<p style="margin:0 0 10px;font-size:12px;line-height:1.4;font-weight:bold;letter-spacing:2px;text-transform:uppercase;text-align:${align};color:${color};">${esc(text)}</p>`
    : "";

interface HighlightItem {
  label?: string;
  value?: string;
}
interface ProductItem {
  image?: string;
  name?: string;
  price?: string;
  link?: string;
}

export type EmailBlock =
  | { type: "Heading"; props: { text?: string; size?: "large" | "medium"; align?: "left" | "center" } }
  | { type: "Text"; props: { text?: string; align?: "left" | "center" } }
  | { type: "Button"; props: { label?: string; link?: string; align?: "left" | "center" } }
  | { type: "Image"; props: { image?: string; link?: string; width?: "full" | "half"; alt?: string } }
  | { type: "OrderSummary"; props: { title?: string; showTotal?: boolean } }
  | { type: "InfoBox"; props: { title?: string; text?: string } }
  | { type: "ImageText"; props: { image?: string; title?: string; text?: string; imagePosition?: "left" | "right" } }
  | { type: "Divider"; props: Record<string, never> }
  | { type: "Spacer"; props: { size?: "small" | "medium" | "large" } }
  | { type: "SmallPrint"; props: { text?: string } }
  | {
      type: "Share";
      props: { text?: string; whatsappText?: string; facebookLink?: string; align?: "left" | "center" };
    }
  | {
      type: "Banner";
      props: {
        eyebrow?: string;
        title?: string;
        text?: string;
        buttonLabel?: string;
        buttonLink?: string;
        image?: string;
        background?: "dark" | "soft" | "white";
        align?: "left" | "center";
      };
    }
  | { type: "Highlights"; props: { items?: HighlightItem[]; background?: "dark" | "soft" | "white" } }
  | { type: "Products"; props: { title?: string; items?: ProductItem[]; columns?: "2" | "3" } };

/** HTML van één sectie (een of meer <tr>-rijen binnen de 600px-tabel van compile.ts). */
export function blockHtml(block: { type: string; props: Record<string, unknown> }, theme: EmailTheme): string {
  const p = block.props as Record<string, string | boolean | undefined>;
  const align = p.align === "center" ? "center" : "left";
  switch (block.type) {
    case "Heading": {
      const size = p.size === "medium" ? 22 : 30;
      return row(
        `<h1 style="margin:0 0 12px;font-family:${esc(theme.headingFontFamily)};font-size:${size}px;line-height:1.2;font-weight:bold;text-align:${align};color:${theme.textColor};">${esc(String(p.text ?? ""))}</h1>`,
      );
    }
    case "Text":
      return row(`<div style="text-align:${align};">${richText(String(p.text ?? ""), theme)}</div>`);
    case "Button": {
      if (!p.label) return "";
      return row(buttonHtml(String(p.label), String(p.link ?? ""), align, theme));
    }
    case "Image": {
      if (!p.image) return "";
      const width = p.width === "small" ? 180 : p.width === "half" ? 268 : 536;
      const img = `<img src="${esc(String(p.image))}" width="${width}" alt="${esc(String(p.alt ?? ""))}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;border-radius:${p.width === "small" ? 0 : 12}px;margin:${p.width === "full" || !p.width ? "0" : "0 auto"};">`;
      return row(`${p.link ? `<a href="${safeHref(String(p.link))}">${img}</a>` : img}`, "4px 32px 18px");
    }
    case "OrderSummary":
      return row(
        `${p.title ? `<p style="margin:0 0 6px;font-size:16px;font-weight:bold;color:${theme.textColor};">${esc(String(p.title))}</p>` : ""}{{bestelling}}${
          p.showTotal === false
            ? ""
            : `<p style="margin:4px 0 18px;font-size:16px;color:${theme.textColor};"><strong>Totaal: {{totaalbedrag}}</strong></p>`
        }{{donatie_bedankje}}`,
      );
    case "InfoBox":
      return row(
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 18px;"><tr><td style="background:#f5f5f4;border-left:4px solid ${theme.accentColor};border-radius:8px;padding:16px 18px;">${
          p.title
            ? `<p style="margin:0 0 6px;font-size:16px;font-weight:bold;color:${theme.textColor};">${esc(String(p.title))}</p>`
            : ""
        }${richText(String(p.text ?? ""), theme, 15)}</td></tr></table>`,
      );
    case "ImageText": {
      const imgCell = `<td width="200" valign="top" style="padding:0 ${p.imagePosition === "right" ? "0 0 16px" : "16px 0 0"};">${
        p.image
          ? `<img src="${esc(String(p.image))}" width="200" alt="" style="display:block;width:200px;height:auto;border:0;border-radius:12px;">`
          : ""
      }</td>`;
      const textCell = `<td valign="top">${p.title ? `<p style="margin:0 0 8px;font-size:18px;font-weight:bold;color:${theme.textColor};">${esc(String(p.title))}</p>` : ""}${richText(String(p.text ?? ""), theme, 15)}</td>`;
      return row(
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 18px;"><tr>${
          p.imagePosition === "right" ? textCell + imgCell : imgCell + textCell
        }</tr></table>`,
      );
    }
    case "Divider":
      return row(`<hr style="border:0;border-top:1px solid #e5e7eb;margin:10px 0 22px;">`);
    case "Spacer": {
      const h = p.size === "small" ? 12 : p.size === "large" ? 48 : 24;
      return `<tr><td style="height:${h}px;line-height:${h}px;font-size:1px;">&nbsp;</td></tr>`;
    }
    case "SmallPrint":
      return row(
        `<div style="font-size:13px;line-height:1.5;color:#6b7280;">${richText(String(p.text ?? ""), { ...theme, textColor: "#6b7280" }, 13)}</div>`,
      );
    case "Share": {
      const center = p.align !== "left";
      const gap = center ? "0 4px 8px" : "0 8px 8px 0";
      return row(
        `<div style="text-align:${center ? "center" : "left"};">${p.text ? richText(String(p.text), theme) : ""}<p style="margin:0 0 10px;"><a href="${whatsappShareHref(p.whatsappText ? String(p.whatsappText) : "")}" style="display:inline-block;margin:${gap};padding:10px 16px;border-radius:8px;background:#25d366;color:#ffffff;font-weight:bold;text-decoration:none;">Deel via WhatsApp</a><a href="${esc(facebookShareHref(p.facebookLink ? String(p.facebookLink) : ""))}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#1877f2;color:#ffffff;font-weight:bold;text-decoration:none;margin:${gap};">Deel op Facebook</a></p></div>`,
      );
    }
    case "Banner": {
      const c = panelColors(p.background, theme);
      const panelTheme = { ...theme, textColor: c.fg };
      const image = p.image
        ? `<img src="${esc(String(p.image))}" width="520" alt="" style="display:block;width:100%;max-width:520px;height:auto;border:0;border-radius:12px;margin:0 0 22px;">`
        : "";
      const title = p.title
        ? `<h1 style="margin:0 0 14px;font-family:${esc(theme.headingFontFamily)};font-size:28px;line-height:1.15;font-weight:bold;text-align:${align};color:${c.fg};">${esc(String(p.title))}</h1>`
        : "";
      const button = p.buttonLabel ? buttonHtml(String(p.buttonLabel), String(p.buttonLink ?? ""), align, theme) : "";
      return row(
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;"><tr><td style="background:${c.bg};border-radius:16px;padding:28px 24px;text-align:${align};">${image}${eyebrowHtml(String(p.eyebrow ?? ""), c.eyebrow, align)}${title}<div style="text-align:${align};">${richText(String(p.text ?? ""), panelTheme)}</div>${button}</td></tr></table>`,
        "0 16px",
      );
    }
    case "Highlights": {
      const items = ((block.props.items as HighlightItem[] | undefined) ?? [])
        .filter((i) => i.label || i.value)
        .slice(0, 3);
      if (items.length === 0) return "";
      const c = panelColors(p.background, theme);
      // Vloeibare kolommen: naast elkaar waar het past, onder elkaar op een smalle telefoon.
      const colWidth = Math.floor(440 / items.length);
      const cells = items
        .map(
          (i) =>
            `<div style="display:inline-block;width:100%;max-width:${colWidth}px;vertical-align:top;"><div style="padding:6px 10px;">${eyebrowHtml(String(i.label ?? ""), c.eyebrow, "left").replace("margin:0 0 10px", "margin:0 0 4px")}<p style="margin:0;font-size:15px;line-height:1.4;font-weight:bold;color:${c.fg};">${esc(String(i.value ?? ""))}</p></div></div>`,
        )
        .join("");
      return row(
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 22px;"><tr><td style="background:${c.bg};border-radius:16px;padding:14px 12px;font-size:0;text-align:left;">${cells}</td></tr></table>`,
        "0 16px",
      );
    }
    case "Products": {
      const items = ((block.props.items as ProductItem[] | undefined) ?? []).filter((i) => i.name || i.image);
      if (items.length === 0) return "";
      const perRow = p.columns === "2" ? 2 : 3;
      // Vloeibare kolommen (zie Highlights): 432px tekstbreedte in de standaard-envelop.
      const colWidth = Math.floor(432 / perRow);
      const imgWidth = colWidth - 12;
      const cells = items
        .map((item) => {
          const href = safeHref(String(item.link ?? ""));
          const img = item.image
            ? `<img src="${esc(String(item.image))}" width="${imgWidth}" alt="${esc(String(item.name ?? ""))}" style="display:block;width:100%;max-width:${imgWidth}px;height:auto;border:0;border-radius:12px;margin:0 0 10px;">`
            : "";
          const name = item.name
            ? `<p style="margin:0 0 2px;font-size:15px;line-height:1.35;font-weight:bold;color:${theme.textColor};">${esc(String(item.name))}</p>`
            : "";
          const price = item.price
            ? `<p style="margin:0;font-size:15px;line-height:1.35;color:${theme.textColor};">${esc(String(item.price))}</p>`
            : "";
          const inner =
            href !== "#"
              ? `<a href="${href}" style="text-decoration:none;color:inherit;">${img}${name}</a>${price}`
              : `${img}${name}${price}`;
          return `<div style="display:inline-block;width:100%;max-width:${colWidth}px;vertical-align:top;"><div style="padding:0 6px 18px;">${inner}</div></div>`;
        })
        .join("");
      const title = p.title
        ? `<h2 style="margin:0 0 14px;font-family:${esc(theme.headingFontFamily)};font-size:24px;line-height:1.2;font-weight:bold;color:${theme.textColor};">${esc(String(p.title))}</h2>`
        : "";
      return row(
        `${title}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 4px;"><tr><td style="font-size:0;text-align:left;">${cells}</td></tr></table>`,
      );
    }
    default:
      return "";
  }
}

/** De hele e-mail-inhoud: een gecentreerde tabel van 600px breed. De gekozen EmailLayout
 * (logo/voettekst van de club) omlijst dit bij het versturen nog via {{content}}. */
export function wrapEmail(rowsHtml: string, theme: EmailTheme): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr><td align="center"><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:collapse;background:${theme.backgroundColor};font-family:${esc(theme.fontFamily)};"><tr><td style="height:28px;line-height:28px;font-size:1px;">&nbsp;</td></tr>${rowsHtml}<tr><td style="height:16px;line-height:16px;font-size:1px;">&nbsp;</td></tr></table></td></tr></table>`;
}

export function themeFromRoot(root: Record<string, unknown> | undefined, fallbackAccent?: string): EmailTheme {
  const r = root ?? {};
  const font = FONT_OPTIONS.find((f) => f.value === r.fontFamily)?.value ?? DEFAULT_THEME.fontFamily;
  return {
    accentColor: safeColor(r.accentColor, safeColor(fallbackAccent, DEFAULT_THEME.accentColor)),
    textColor: safeColor(r.textColor, DEFAULT_THEME.textColor),
    backgroundColor: safeColor(r.backgroundColor, DEFAULT_THEME.backgroundColor),
    fontFamily: font,
    headingFontFamily: FONT_OPTIONS.find((f) => f.value === r.headingFontFamily)?.value ?? font,
    darkColor: safeColor(r.darkColor, DEFAULT_THEME.darkColor),
    softColor: safeColor(r.softColor, DEFAULT_THEME.softColor),
  };
}
