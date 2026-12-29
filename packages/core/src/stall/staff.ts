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

/** Actieve verkoper bij deze code, met zijn (gepubliceerde/actieve) evenement; anders null. */
export async function findStaffByToken(token: string | undefined | null) {
  if (!token || token.length < 20 || token.length > 100) return null;
  const staff = await prisma.stallStaff.findUnique({
    where: { token },
    include: {
      event: {
        select: {
          id: true,
          name: true,
          organizationId: true,
          isVisible: true,
          theme: true,
          startsAt: true,
          endsAt: true,
        },
      },
    },
  });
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
