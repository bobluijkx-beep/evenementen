"use server";

import { redirect } from "next/navigation";
import { listMollieTerminals, logAudit, prisma } from "@lions/core";
import { getScannerActor } from "@/lib/actor";

async function requireStaff() {
  const actor = await getScannerActor();
  if (!actor || actor.kind !== "staff") redirect("/login");
  return actor.staff;
}

/** De verkoper koppelt zelf zijn telefoon (Tap to Pay) aan de kassa: kiest hem uit de telefoons die bij Mollie zijn
 * aangemeld. Zet ook "pinnen via de koppeling" aan voor deze verkoper. */
export async function linkPhoneAction(formData: FormData) {
  const staff = await requireStaff();
  const terminalId = String(formData.get("terminalId") ?? "");
  const terminals = await listMollieTerminals(staff.event.organizationId).catch(() => []);
  const terminal = terminals.find((t) => t.id === terminalId);
  if (!terminal) redirect("/pinnen?fout=" + encodeURIComponent("Die telefoon staat niet (meer) bij Mollie."));
  await prisma.stallStaff.update({
    where: { id: staff.id },
    data: { posTerminalId: terminal.id, usePosTerminal: true },
  });
  await logAudit({
    organizationId: staff.event.organizationId,
    action: "pos_terminal_self_linked",
    entityType: "StallStaff",
    entityId: staff.id,
    metadata: { name: staff.name, terminalId: terminal.id, previousTerminalId: staff.posTerminalId },
  });
  redirect("/pinnen?gekoppeld=1");
}

/** Pinnen via de koppeling uitzetten voor deze verkoper (dan weer "Betaling gelukt" na pinnen op een los apparaat). */
export async function unlinkPhoneAction() {
  const staff = await requireStaff();
  await prisma.stallStaff.update({ where: { id: staff.id }, data: { usePosTerminal: false } });
  await logAudit({
    organizationId: staff.event.organizationId,
    action: "pos_terminal_self_unlinked",
    entityType: "StallStaff",
    entityId: staff.id,
    metadata: { name: staff.name, terminalId: staff.posTerminalId },
  });
  redirect("/pinnen");
}
