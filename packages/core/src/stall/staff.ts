import "server-only";
import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { prisma } from "../db";
import { amsterdamYear } from "../events/next-year-shift";
import { pickStaffForYear } from "./staff-year";

/* Verkopers zonder account (StallStaff): een persoonlijke QR-code met een geheime code opent de
 * scanner-app (scannen + kraamverkoop) op hun naam. */

export const STAFF_COOKIE = "lions_staff";

export function generateStaffToken(): string {
  return randomBytes(24).toString("base64url");
}

const STAFF_EVENT_SELECT = {
  id: true,
  name: true,
  organizationId: true,
  isVisible: true,
  theme: true,
  startsAt: true,
  endsAt: true,
} as const;

/** Verkoper bij een QR-/inlogcode, voor het evenement van het gevraagde kalenderjaar (standaard nu). Een code van
 * een eerder of later jaar werkt ook: "Zet <jaar> klaar" kopieert de verkopers met previousStaffId, en hier wordt
 * uit die reeks de verkoper van het goede jaar gekozen (pickStaffForYear). Zo werken de QR-kaartjes en telefoons
 * elk jaar door (2028, 2029, …) en komt een verkoop nooit op een ander jaar terecht. Is het jaar nog niet
 * klaargezet, dan het laatste jaar ervóór (de app opent, maar legt niets vast: staffYearProblem). Staat de
 * verkoper in dat jaar uit, dan werkt de code niet. */
export async function findStaffByToken(token: string | undefined | null, year: number = amsterdamYear(new Date())) {
  if (!token || token.length < 20 || token.length > 100) return null;
  const found = await prisma.stallStaff.findUnique({
    where: { token },
    include: { event: { select: STAFF_EVENT_SELECT } },
  });
  if (!found) return null;
  const chain = [found];
  // Eerdere jaren
  for (let cur = found, hop = 0; cur.previousStaffId && hop < 10; hop++) {
    const prev = await prisma.stallStaff.findUnique({
      where: { id: cur.previousStaffId },
      include: { event: { select: STAFF_EVENT_SELECT } },
    });
    if (!prev) break;
    chain.push(prev);
    cur = prev;
  }
  // Latere jaren
  for (let cur = found, hop = 0; hop < 10; hop++) {
    const next = await prisma.stallStaff.findFirst({
      where: { previousStaffId: cur.id },
      orderBy: { createdAt: "desc" },
      include: { event: { select: STAFF_EVENT_SELECT } },
    });
    if (!next) break;
    chain.push(next);
    cur = next;
  }
  const staff = pickStaffForYear(chain, year);
  if (!staff || !staff.isActive) return null;
  return staff;
}

/** Link die in de QR-code van een verkoper staat. */
export function staffLoginUrl(token: string): string {
  const base = process.env.NEXT_PUBLIC_SCANNER_URL ?? "http://localhost:3002";
  return `${base.replace(/\/$/, "")}/m/${token}`;
}

export async function qrCodeDataUrl(text: string): Promise<string> {
  return QRCode.toDataURL(text, { margin: 1, width: 320 });
}
