import "server-only";
import { getMollieApiKey } from "../settings/settings";

/* Kraambetalingen via de Mollie-API (method "pointofsale"): een betaling naar een terminal (Tap to
 * Pay-telefoon) sturen, de status opvragen en een lopende betaling afbreken. Rechtstreeks via de REST-API,
 * zodat terminalId en pointofsale zeker goed worden doorgegeven. */

const API = "https://api.mollie.com/v2";

export class MolliePosError extends Error {}

async function call(organizationId: string, path: string, init: RequestInit = {}) {
  const key = await getMollieApiKey(organizationId);
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers ?? {}) },
    cache: "no-store",
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  if (!res.ok) {
    const detail = typeof data.detail === "string" ? data.detail : `HTTP ${res.status}`;
    throw new MolliePosError(`Mollie: ${detail}`);
  }
  return data;
}

const toValue = (cents: number) => (cents / 100).toFixed(2);
const toCents = (v: unknown) =>
  v && typeof v === "object" && "value" in v ? Math.round(Number((v as { value: string }).value) * 100) : 0;

export interface PosPaymentState {
  id: string;
  status: string;
  amountCents: number;
}

export async function createPosPayment(params: {
  organizationId: string;
  terminalId: string;
  amountCents: number;
  description: string;
  webhookUrl: string | null;
  metadata: Record<string, string>;
}): Promise<PosPaymentState> {
  const data = await call(params.organizationId, "/payments", {
    method: "POST",
    body: JSON.stringify({
      amount: { currency: "EUR", value: toValue(params.amountCents) },
      description: params.description,
      method: "pointofsale",
      terminalId: params.terminalId,
      ...(params.webhookUrl ? { webhookUrl: params.webhookUrl } : {}),
      metadata: params.metadata,
    }),
  });
  return { id: String(data.id), status: String(data.status), amountCents: toCents(data.amount) };
}

export async function getPosPayment(organizationId: string, paymentId: string): Promise<PosPaymentState> {
  const data = await call(organizationId, `/payments/${encodeURIComponent(paymentId)}`);
  return { id: String(data.id), status: String(data.status), amountCents: toCents(data.amount) };
}

/** Lopende betaling afbreken; false als Mollie dat niet (meer) toestaat. */
export async function cancelPosPayment(organizationId: string, paymentId: string): Promise<boolean> {
  try {
    await call(organizationId, `/payments/${encodeURIComponent(paymentId)}`, { method: "DELETE" });
    return true;
  } catch {
    return false;
  }
}

export interface MollieTerminal {
  id: string;
  description: string | null;
  status: string;
  brand: string | null;
  model: string | null;
  createdAt: string;
}

/** Eén terminal opvragen (bv. om te weten of het een Tap-terminal of een telefoon is); null bij een fout. */
export async function getMollieTerminal(organizationId: string, terminalId: string): Promise<MollieTerminal | null> {
  try {
    const t = await call(organizationId, `/terminals/${encodeURIComponent(terminalId)}`);
    return {
      id: String(t.id),
      description: typeof t.description === "string" ? t.description : null,
      status: String(t.status ?? ""),
      brand: typeof t.brand === "string" ? t.brand : null,
      model: typeof t.model === "string" ? t.model : null,
      createdAt: String(t.createdAt ?? ""),
    };
  } catch {
    return null;
  }
}

/** Gekoppelde terminals (ook Tap to Pay-telefoons) van het Mollie-profiel. */
export async function listMollieTerminals(organizationId: string): Promise<MollieTerminal[]> {
  const out: MollieTerminal[] = [];
  let path: string | null = "/terminals?limit=250";
  for (let page = 0; path && page < 10; page++) {
    const data = await call(organizationId, path);
    const list = ((data._embedded as { terminals?: Record<string, unknown>[] } | undefined)?.terminals ?? []).map(
      (t) => ({
        id: String(t.id),
        description: (t.description as string | null) ?? null,
        status: String(t.status),
        brand: (t.brand as string | null) ?? null,
        model: (t.model as string | null) ?? null,
        createdAt: String(t.createdAt),
      }),
    );
    out.push(...list);
    const next = (data._links as { next?: { href?: string } | null } | undefined)?.next?.href;
    path = next ? next.replace(API, "") : null;
  }
  return out;
}
