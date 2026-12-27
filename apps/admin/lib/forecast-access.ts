import "server-only";
import { redirect } from "next/navigation";
import { getForecastRoles, type AppUser } from "@lions/core";
import { requireStaffRole } from "./require-role";

/** Toegang tot "Voorspelling & bakkersbestelling": instelbaar per rol (standaard alleen beheerders). */
export async function requireForecastAccess(): Promise<AppUser> {
  const actor = await requireStaffRole(["ADMIN", "FINANCE", "EDITOR", "DOOR_STAFF"]);
  const roles = await getForecastRoles(actor.organizationId);
  if (!roles.includes(actor.role)) redirect("/geen-toegang");
  return actor;
}
