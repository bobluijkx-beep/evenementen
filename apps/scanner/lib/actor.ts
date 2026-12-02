import "server-only";
import { cookies } from "next/headers";
import { getCurrentUser, findStaffByToken, STAFF_COOKIE, type AppUser } from "@lions/core";
import { getSupabaseServerClient } from "./supabase-server";

export type ScannerActor =
  | { kind: "user"; user: AppUser; label: string }
  | {
      kind: "staff";
      staff: NonNullable<Awaited<ReturnType<typeof findStaffByToken>>>;
      label: string;
    };

/** Wie gebruikt de app: een verkoper via zijn QR-code (cookie) of een ingelogde gebruiker met de
 * rol ADMIN/DOOR_STAFF. Null = niemand (of geen geldige rol/code). */
export async function getScannerActor(): Promise<ScannerActor | null> {
  const token = (await cookies()).get(STAFF_COOKIE)?.value;
  if (token) {
    const staff = await findStaffByToken(token);
    if (staff) return { kind: "staff", staff, label: staff.name };
  }
  const user = await getCurrentUser(await getSupabaseServerClient());
  if (user && user.isActive !== false && (user.role === "ADMIN" || user.role === "DOOR_STAFF")) {
    return { kind: "user", user, label: user.email };
  }
  return null;
}
