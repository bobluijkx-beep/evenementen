import "server-only";
import { randomBytes } from "node:crypto";
import QRCode from "qrcode";
import { prisma } from "../db";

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

/** Verkoper bij een QR-/inlogcode. Een code van een eerder jaar schuift door naar dezelfde verkoper in het
 * werkjaar: "Zet <jaar> klaar" kopieert de verkopers met previousStaffId, en zodra dat jaar het werkjaar is
 * (Event.isVisible) geldt de oude code voor de kopie. Zo werken de QR-kaartjes en de telefoons elk jaar door
 * (2028, 2029, …). Staat de verkoper in het werkjaar uit, dan werkt de code niet. Is het nieuwe jaar nog niet
 * actief, dan blijft de code bij het eigen jaar. */
export async function findStaffByToken(token: string | undefined | null) {
  if (!token || token.length < 20 || token.length > 100) return null;
  const found = await prisma.stallStaff.findUnique({
    where: { token },
    include: { event: { select: STAFF_EVENT_SELECT } },
  });
  if (!found) return null;
  let staff = found;
  let current = found;
  for (let hop = 0; hop < 10; hop++) {
    const next = await prisma.stallStaff.findFirst({
      where: { previousStaffId: current.id },
      orderBy: { createdAt: "desc" },
      include: { event: { select: STAFF_EVENT_SELECT } },
    });
    if (!next) break;
    current = next;
    if (next.event.isVisible) staff = next;
  }
  if (!staff.isActive) return null;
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
