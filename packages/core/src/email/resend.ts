import "server-only";

const RESEND_API_URL = "https://api.resend.com/emails";

export interface EmailAttachment {
  filename: string;
  /** Base64-encoded content, zoals Resend verwacht. */
  content: string;
  /** Voor een afbeelding in de mail zelf (inline): verwijs ernaar met <img src="cid:<contentId>">. Zo hoeft
   * de mailclient niets van internet te laden (veel clients blokkeren dat bij een nieuwe afzender). */
  contentId?: string;
}

export type SendEmailResult =
  { ok: true; messageId: string | null; error: null } | { ok: false; messageId: null; error: string };

/** Zelfde raw-fetch-patroon als lib/services/notifications.ts in het HR-portal-project,
 * uitgebreid met bijlagen (ticket-PDF + ICS-agenda-item). Verwacht kant-en-klare,
 * al-omlijste HTML (`params.html`) — de keuze/toepassing van een EmailLayout gebeurt bij
 * de aanroeper (order-confirmation.ts/bulk-campaign.ts, via renderWithLayout), omdat
 * alleen die weet welke lay-out bij dit specifieke type/deze campagne hoort. */
export async function sendEmail(params: {
  to: string | string[];
  subject: string;
  html: string;
  attachments?: EmailAttachment[];
  /** Bv. voor het contactformulier (apps/web/app/contact): laat het clubadres direct op
   * de bezoeker reageren i.p.v. op het (vaak no-reply) verzendadres. */
  replyTo?: string;
  /** Afwijkende afzender, bv. die van een evenement (eventSender). Weigert Resend die (domein nog
   * niet geverifieerd), dan gaat de mail alsnog uit vanaf RESEND_FROM_EMAIL, met naam en
   * antwoordadres van de gewenste afzender — een orderbevestiging mag nooit blijven hangen op een
   * nog niet afgeronde domeininstelling. */
  from?: { name?: string | null; email?: string | null; replyTo?: string | null };
  /** Extra e-mailkoppen, bv. List-Unsubscribe voor mailings (buildUnsubscribeHeaders). */
  headers?: Record<string, string>;
}): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const defaultFrom = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !defaultFrom) {
    return { ok: false, messageId: null, error: "Resend is niet geconfigureerd." };
  }

  const name = params.from?.name?.trim() || null;
  const email = params.from?.email?.trim() || null;
  const defaultAddress = defaultFrom.match(/<([^>]+)>/)?.[1] ?? defaultFrom;
  const format = (displayName: string | null, address: string) =>
    displayName ? `${displayName.replace(/["<>]/g, "")} <${address}>` : address;

  const replyTo = params.replyTo ?? (params.from?.replyTo?.trim() || undefined);

  const preferred = email ? format(name, email) : name ? format(name, defaultAddress) : defaultFrom;
  const first = await postToResend(apiKey, params, preferred, replyTo);
  if (first.ok || !email || !first.domainRejected) return first.result;

  // Eigen afzenderdomein (nog) niet geverifieerd: alsnog versturen vanaf het standaardadres.
  console.warn(`Afzender ${email} geweigerd door Resend; terugval op ${defaultAddress}.`);
  const fallback = await postToResend(apiKey, params, format(name, defaultAddress), replyTo ?? email);
  return fallback.result;
}

async function postToResend(
  apiKey: string,
  params: {
    to: string | string[];
    subject: string;
    html: string;
    attachments?: EmailAttachment[];
    headers?: Record<string, string>;
  },
  from: string,
  replyTo: string | undefined,
): Promise<{ ok: boolean; domainRejected: boolean; result: SendEmailResult }> {
  try {
    const res = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: params.to,
        subject: params.subject,
        html: params.html,
        attachments: params.attachments?.map(({ contentId, ...a }) =>
          contentId ? { ...a, content_id: contentId } : a,
        ),
        reply_to: replyTo,
        headers: params.headers,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      // 403 "domain is not verified" / 422 ongeldig from-adres.
      const domainRejected = res.status === 403 || (res.status === 422 && /from|domain/i.test(body));
      return {
        ok: false,
        domainRejected,
        result: { ok: false, messageId: null, error: `Resend ${res.status}: ${body.slice(0, 300)}` },
      };
    }
    const data = (await res.json()) as { id?: string };
    return { ok: true, domainRejected: false, result: { ok: true, messageId: data.id ?? null, error: null } };
  } catch (err) {
    return {
      ok: false,
      domainRejected: false,
      result: { ok: false, messageId: null, error: err instanceof Error ? err.message : "Onbekende fout" },
    };
  }
}

/** Afzender van een evenement voor sendEmail({ from }). */
export function eventSender(event: {
  senderName: string | null;
  senderEmail: string | null;
  replyToEmail: string | null;
}) {
  return { name: event.senderName, email: event.senderEmail, replyTo: event.replyToEmail };
}
