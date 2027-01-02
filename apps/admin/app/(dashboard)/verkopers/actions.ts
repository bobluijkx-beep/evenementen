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

export type BulkStaffOp =
  "activate" | "deactivate" | "setTerminal" | "posOn" | "posOff" | "addDay" | "removeDay" | "cashOn" | "cashOff";

/** Bulkopdracht voor de aangevinkte verkopers (Verkopers → selectie). Alleen verkopers van dit evenement. */
export async function bulkUpdateStaff(
  eventId: string,
  ids: string[],
  op: BulkStaffOp,
  value?: string,
): Promise<{ error?: string; message?: string }> {
  const actor = await requireStaffRole(["ADMIN"]);
  const event = await editableEvent(actor, eventId);
  if (!event) return { error: "Evenement niet gevonden." };
  const staff = await prisma.stallStaff.findMany({
    where: { eventId, id: { in: ids.slice(0, 500) } },
    select: { id: true, name: true, days: true, posTerminalId: true },
  });
  if (staff.length === 0) return { error: "Geen verkopers geselecteerd." };
  const where = { id: { in: staff.map((s) => s.id) } };
  let message = "";
  switch (op) {
    case "activate":
    case "deactivate": {
      const n = (await prisma.stallStaff.updateMany({ where, data: { isActive: op === "activate" } })).count;
      message = `${n} verkoper${n === 1 ? "" : "s"} ${op === "activate" ? "aangezet" : "uitgezet"}.`;
      break;
    }
    case "setTerminal": {
      const terminalId = value && TERMINAL_ID_PATTERN.test(value) ? value : null;
      // Zonder terminal kan de pinkoppeling niet aan staan.
      const n = (
        await prisma.stallStaff.updateMany({
          where,
          data: terminalId ? { posTerminalId: terminalId } : { posTerminalId: null, usePosTerminal: false },
        })
      ).count;
      message = terminalId
        ? `Terminal ingesteld bij ${n} verkoper${n === 1 ? "" : "s"}.`
        : `Terminal weggehaald bij ${n}.`;
      break;
    }
    case "posOn": {
      const withTerminal = staff.filter((s) => s.posTerminalId).map((s) => s.id);
      const n = (
        await prisma.stallStaff.updateMany({ where: { id: { in: withTerminal } }, data: { usePosTerminal: true } })
      ).count;
      const skipped = staff.length - withTerminal.length;
      message = `Pinkoppeling aan bij ${n}.${skipped > 0 ? ` ${skipped} overgeslagen: nog geen terminal gekozen.` : ""}`;
      break;
    }
    case "posOff": {
      const n = (await prisma.stallStaff.updateMany({ where, data: { usePosTerminal: false } })).count;
      message = `Pinkoppeling uit bij ${n}.`;
      break;
    }
    case "addDay":
    case "removeDay": {
      const day = eventDays(event).find((d) => d.value === value);
      if (!day) return { error: "Kies een dag." };
      let n = 0;
      for (const s of staff) {
        const has = s.days.includes(day.value);
        if (op === "addDay" && !has) {
          await prisma.stallStaff.update({ where: { id: s.id }, data: { days: [...s.days, day.value].sort() } });
          n++;
        } else if (op === "removeDay" && has) {
          await prisma.stallStaff.update({
            where: { id: s.id },
            data: { days: s.days.filter((d) => d !== day.value) },
          });
          n++;
        }
      }
      message = `${n} verkoper${n === 1 ? "" : "s"} ${op === "addDay" ? "ingedeeld op" : "gehaald van"} ${day.label}.`;
      break;
    }
    case "cashOn":
    case "cashOff": {
      const n = (await prisma.stallStaff.updateMany({ where, data: { canManageCash: op === "cashOn" } })).count;
      message = `Kasbeheer ${op === "cashOn" ? "aan" : "uit"} bij ${n}.`;
      break;
    }
    default:
      return { error: "Onbekende opdracht." };
  }
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "stall_staff_bulk_updated",
    entityType: "event",
    entityId: eventId,
    metadata: { op, value: value ?? null, names: staff.map((s) => s.name) },
  });
  revalidatePath("/verkopers");
  return { message };
}

export interface StaffSettingsChoice {
  /** Aan of uit (kan de app openen of niet); weglaten = niet wijzigen. */
  isActive?: boolean;
  /** "default" = standaard terminal van het evenement, "none" = geen terminal, of een term_-id. */
  terminal?: string;
  /** "linked" = kassa stuurt het bedrag naar de terminal, "manual" = bedrag zelf intikken op de terminal. */
  payMode?: "linked" | "manual";
}

/** Selectie van verkopers in één keer instellen: status, terminal en manier van pinnen (Verkopers → selectie). */
export async function applyStaffSettings(
  eventId: string,
  ids: string[],
  choice: StaffSettingsChoice,
): Promise<{ error?: string; message?: string }> {
  const actor = await requireStaffRole(["ADMIN"]);
  if (!(await editableEvent(actor, eventId))) return { error: "Evenement niet gevonden." };
  const staff = await prisma.stallStaff.findMany({
    where: { eventId, id: { in: ids.slice(0, 500) } },
    select: { id: true, name: true, posTerminalId: true },
  });
  if (staff.length === 0) return { error: "Geen verkopers geselecteerd." };
  if (choice.isActive === undefined && choice.terminal === undefined && choice.payMode === undefined)
    return { error: "Kies eerst wat je wilt wijzigen." };

  let terminalId: string | null | undefined = undefined;
  if (choice.terminal === "default") {
    terminalId = await loadDefaultTerminal(actor.organizationId, eventId);
    if (!terminalId) return { error: "Er is nog geen standaard terminal ingesteld (onderaan deze pagina)." };
  } else if (choice.terminal === "none") terminalId = null;
  else if (choice.terminal !== undefined) {
    if (!TERMINAL_ID_PATTERN.test(choice.terminal)) return { error: "Onbekende terminal." };
    terminalId = choice.terminal;
  }

  let linked = 0;
  let skipped = 0;
  for (const s of staff) {
    const finalTerminal = terminalId === undefined ? s.posTerminalId : terminalId;
    const data: { isActive?: boolean; posTerminalId?: string | null; usePosTerminal?: boolean } = {};
    if (choice.isActive !== undefined) data.isActive = choice.isActive;
    if (terminalId !== undefined) data.posTerminalId = terminalId;
    // Zonder terminal kan er niet via de koppeling gepind worden: dan handmatig.
    if (choice.payMode === "manual" || !finalTerminal) data.usePosTerminal = false;
    else if (choice.payMode === "linked") {
      data.usePosTerminal = true;
      linked++;
    }
    if (choice.payMode === "linked" && !finalTerminal) skipped++;
    await prisma.stallStaff.update({ where: { id: s.id }, data });
  }

  const n = staff.length;
  const parts = [
    choice.isActive !== undefined ? (choice.isActive ? "actief" : "inactief") : null,
    terminalId !== undefined ? (terminalId ? "terminal ingesteld" : "terminal weggehaald") : null,
    choice.payMode === "linked" ? `koppeling met de app aan bij ${linked}` : null,
    choice.payMode === "manual" ? "bedrag handmatig invoeren" : null,
  ].filter(Boolean);
  const message =
    `${n} verkoper${n === 1 ? "" : "s"}: ${parts.join(", ")}.` +
    (skipped > 0 ? ` ${skipped} zonder terminal: die pinnen handmatig tot er een terminal is gekozen.` : "");
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "stall_staff_bulk_settings",
    entityType: "event",
    entityId: eventId,
    metadata: { ...choice, terminalId: terminalId ?? null, names: staff.map((s) => s.name) },
  });
  revalidatePath("/verkopers");
  return { message };
}
