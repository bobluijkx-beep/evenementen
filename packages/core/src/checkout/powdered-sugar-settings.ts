import "server-only";
import type { Event } from "@lions/db";
import { getSetting, setSetting } from "../settings/settings";
import { readPowderedSugarConfig, type PowderedSugarConfig } from "./powdered-sugar";

type EventRef = Pick<Event, "id" | "organizationId">;
export const powderedSugarKey = (eventId: string) => `powdered_sugar:${eventId}`;

export async function loadPowderedSugarConfig(event: EventRef): Promise<PowderedSugarConfig> {
  return readPowderedSugarConfig(await getSetting(event.organizationId, powderedSugarKey(event.id)));
}

export async function savePowderedSugarConfig(event: EventRef, config: PowderedSugarConfig): Promise<void> {
  await setSetting(event.organizationId, powderedSugarKey(event.id), JSON.stringify(config));
}
