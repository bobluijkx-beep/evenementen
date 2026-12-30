"use server";

import { revalidatePath } from "next/cache";
import { prisma, logAudit, scopeEventsForActor, generateStaffToken, type AppUser } from "@lions/core";
import { requireStaffRole } from "@/lib/require-role";
import { eventDays } from "@/lib/event-days";
import { loadDefaultTerminal, saveDefaultTerminal, TERMINAL_ID_PATTERN } from "@/lib/pos-default-terminal";

async function editableEvent(actor: AppUser, eventId: string) {
  const event = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  if (!event) return null;
  const [scoped] = await scopeEventsForActor(actor, [event]);
  return scoped ?? null;
}

async function staffOfOrg(actor: AppUser, staffId: string) {
  const staff = await prisma.stallStaff.findUnique({ where: { id: staffId }, include: { event: true } });
  return staff && staff.event.organizationId === actor.organizationId ? staff : null;
}

export async function addStaff(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN"]);
  const eventId = String(formData.get("eventId") ?? "");
  const names = String(formData.get("names") ?? "")
    .split(/\n|,/)
    .map((n) => n.trim().slice(0, 80))
    .filter(Boolean);
  if (!(await editableEvent(actor, eventId)) || names.length === 0) return;
  // Standaardterminal (bv. de Tap-terminal) alvast invullen; de pinkoppeling zelf blijft uit.
  const posTerminalId = await loadDefaultTerminal(actor.organizationId, eventId);
  for (const name of names.slice(0, 50)) {
    await prisma.stallStaff.create({ data: { eventId, name, token: generateStaffToken(), posTerminalId } });
  }
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "stall_staff_added",
    entityType: "event",
    entityId: eventId,
    metadata: { names },
  });
  revalidatePath("/verkopers");
}

/** Aan/uit: een uitgezette verkoper kan de app niet meer openen (ook niet met zijn oude QR-code). */
export async function toggleStaff(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN"]);
  const staff = await staffOfOrg(actor, String(formData.get("staffId") ?? ""));
  if (!staff) return;
  await prisma.stallStaff.update({ where: { id: staff.id }, data: { isActive: !staff.isActive } });
  revalidatePath("/verkopers");
}

/** Nieuwe QR-code (bv. kwijtgeraakt): de oude werkt direct niet meer. */
export async function renewStaffCode(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN"]);
  const staff = await staffOfOrg(actor, String(formData.get("staffId") ?? ""));
  if (!staff) return;
  await prisma.stallStaff.update({ where: { id: staff.id }, data: { token: generateStaffToken() } });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "stall_staff_code_renewed",
    entityType: "stall_staff",
    entityId: staff.id,
    metadata: { name: staff.name },
  });
  revalidatePath("/verkopers");
}

/** Verwijderen kan alleen als er nog geen verkopen op zijn naam staan; anders uitzetten. */
export async function deleteStaff(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN"]);
  const staff = await staffOfOrg(actor, String(formData.get("staffId") ?? ""));
  if (!staff) return;
  const sales = await prisma.stallSale.count({ where: { staffId: staff.id } });
  if (sales > 0) {
    await prisma.stallStaff.update({ where: { id: staff.id }, data: { isActive: false } });
  } else {
    await prisma.stallStaff.delete({ where: { id: staff.id } });
  }
  revalidatePath("/verkopers");
}

export interface StaffSettingsState {
  error?: string;
  /** Tijdstip van de laatste geslaagde opslag (sluit het venster). */
  savedAt?: number;
}

/** Instellingen van één verkoper (venster op Verkopers): naam, actief en de dagen in de kraam. */
export async function updateStaff(_prev: StaffSettingsState, formData: FormData): Promise<StaffSettingsState> {
  const actor = await requireStaffRole(["ADMIN"]);
  const staff = await staffOfOrg(actor, String(formData.get("staffId") ?? ""));
  if (!staff || !(await editableEvent(actor, staff.eventId))) return { error: "Verkoper niet gevonden." };
  const name = String(formData.get("name") ?? "")
    .trim()
    .slice(0, 80);
  if (!name) return { error: "Vul een naam in." };
  const allowed = new Set(eventDays(staff.event).map((d) => d.value));
  const days = [...new Set(formData.getAll("days").map(String))].filter((d) => allowed.has(d)).sort();
  const isActive = formData.get("isActive") === "1";
  const canManageCash = formData.get("canManageCash") === "1";
  const terminalRaw = String(formData.get("posTerminalId") ?? "").trim();
  const posTerminalId = /^term_[A-Za-z0-9]{4,64}$/.test(terminalRaw) ? terminalRaw : null;
  const usePosTerminal = formData.get("usePosTerminal") === "1";
  if (usePosTerminal && !posTerminalId) return { error: "Kies de telefoon (Tap to Pay) van deze verkoper." };
  await prisma.stallStaff.update({
    where: { id: staff.id },
    data: { name, days, isActive, canManageCash, usePosTerminal, posTerminalId },
  });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "stall_staff_updated",
    entityType: "stall_staff",
    entityId: staff.id,
    metadata: { name, previousName: staff.name, days, isActive, canManageCash, usePosTerminal, posTerminalId },
  });
  revalidatePath("/verkopers");
  return { savedAt: Date.now() };
}

/** Standaardterminal van het evenement opslaan (voor nieuwe verkopers) en desgewenst invullen bij bestaande
 * verkopers die nog geen terminal hebben. Zet de pinkoppeling (usePosTerminal) nooit aan of uit. */
export async function saveDefaultTerminalAction(formData: FormData): Promise<void> {
  const actor = await requireStaffRole(["ADMIN"]);
  const eventId = String(formData.get("eventId") ?? "");
  if (!(await editableEvent(actor, eventId))) return;
  const raw = String(formData.get("terminalId") ?? "").trim();
  const terminalId = TERMINAL_ID_PATTERN.test(raw) ? raw : null;
  await saveDefaultTerminal(actor.organizationId, eventId, terminalId);
  let filled = 0;
  if (terminalId && formData.get("applyExisting") === "1") {
    filled = (
      await prisma.stallStaff.updateMany({
        where: { eventId, posTerminalId: null },
        data: { posTerminalId: terminalId },
      })
    ).count;
  }
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "pos_default_terminal_updated",
    entityType: "event",
    entityId: eventId,
    metadata: { terminalId, filledExisting: filled },
  });
  revalidatePath("/verkopers");
}
