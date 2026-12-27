import { NextResponse } from "next/server";
import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import { takeMomentSnapshot } from "@lions/core";

async function handler(request: Request) {
  const body = await request.json().catch(() => null);
  const momentId = typeof body?.momentId === "string" ? body.momentId : null;
  if (!momentId) return NextResponse.json({ error: "Ontbrekend momentId" }, { status: 400 });
  // Idempotent: doet niets als de opname er al is, het moment verwijderd is of (na verplaatsen) later valt.
  const taken = await takeMomentSnapshot(momentId);
  return NextResponse.json({ ok: true, taken });
}

/** Door QStash aangeroepen op het tijdstip van een bestelmoment (voorspelling): legt de cijfers en het
 * advies vast. Verstuurt niets naar de bakker. Zelfde signature-patroon als send-bulk-batch. */
export async function POST(request: Request) {
  if (!process.env.QSTASH_CURRENT_SIGNING_KEY || !process.env.QSTASH_NEXT_SIGNING_KEY) {
    return NextResponse.json({ error: "QStash is niet geconfigureerd." }, { status: 503 });
  }
  return verifySignatureAppRouter(handler)(request);
}
