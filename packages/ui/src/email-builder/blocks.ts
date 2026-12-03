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
};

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

const row = (inner: string, padding = "0 32px") => `<tr><td style="padding:${padding};">${inner}</td></tr>`;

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
  | { type: "Share"; props: { text?: string } };

/** HTML van één sectie (een of meer <tr>-rijen binnen de 600px-tabel van compile.ts). */
export function blockHtml(block: { type: string; props: Record<string, unknown> }, theme: EmailTheme): string {
  const p = block.props as Record<string, string | boolean | undefined>;
  const align = p.align === "center" ? "center" : "left";
  switch (block.type) {
    case "Heading": {
      const size = p.size === "medium" ? 22 : 30;
      return row(
        `<h1 style="margin:0 0 12px;font-size:${size}px;line-height:1.2;font-weight:bold;text-align:${align};color:${theme.textColor};">${esc(String(p.text ?? ""))}</h1>`,
      );
    }
    case "Text":
      return row(`<div style="text-align:${align};">${richText(String(p.text ?? ""), theme)}</div>`);
    case "Button": {
      if (!p.label) return "";
      return row(
        `<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${align}" style="margin:8px ${align === "center" ? "auto" : "0"} 18px;"><tr><td style="border-radius:10px;background:${theme.accentColor};"><a href="${safeHref(String(p.link ?? ""))}" style="display:inline-block;padding:14px 26px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:10px;">${esc(String(p.label))}</a></td></tr></table>`,
      );
    }
    case "Image": {
      if (!p.image) return "";
      const width = p.width === "half" ? 268 : 536;
      const img = `<img src="${esc(String(p.image))}" width="${width}" alt="${esc(String(p.alt ?? ""))}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;border-radius:12px;margin:${p.width === "half" ? "0 auto" : "0"};">`;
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
    case "Share":
      return row(
        `${p.text ? richText(String(p.text), theme) : ""}<p style="margin:0 0 18px;"><a href="{{whatsapp_share_link}}" style="display:inline-block;margin-right:8px;padding:10px 16px;border-radius:8px;background:#25d366;color:#ffffff;font-weight:bold;text-decoration:none;">Deel via WhatsApp</a><a href="{{facebook_share_link}}" style="display:inline-block;padding:10px 16px;border-radius:8px;background:#1877f2;color:#ffffff;font-weight:bold;text-decoration:none;">Deel op Facebook</a></p>`,
      );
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
  };
}
