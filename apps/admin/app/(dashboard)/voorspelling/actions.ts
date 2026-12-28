"use server";

import { revalidatePath } from "next/cache";
import {
  Q,
  SCENARIOS,
  applyReference,
  loadForecastSettings,
  logAudit,
  parseAmsterdamDatetimeLocal,
  prisma,
  saveForecastReference,
  saveForecastSettings,
  scheduleMomentSnapshot,
  setForecastRoles,
  takeForecastSnapshot,
  amsterdamDate,
  fillEventWeather,
  setWeatherAddress,
  type AppUser,
  type DeliveryKey,
  type ForecastSettings,
  type ReferenceData,
  type FixedScenarioKey,
  type ScenarioKey,
  FIXED_SCENARIOS,
} from "@lions/core";
import { Prisma, type UserRole } from "@lions/db";
import { requireForecastAccess } from "@/lib/forecast-access";

export interface ForecastActionState {
  error?: string;
  ok?: string;
}

const PATH = "/voorspelling";
const CALLBACK_URL = `${process.env.NEXT_PUBLIC_ADMIN_URL ?? "http://localhost:3001"}/api/qstash/forecast-snapshot`;

async function loadEvent(actor: AppUser, formData: FormData) {
  const eventId = String(formData.get("eventId") ?? "");
  const event = await prisma.event.findFirst({ where: { id: eventId, organizationId: actor.organizationId } });
  if (!event) throw new Error("Evenement niet gevonden.");
  return event;
}

const text = (formData: FormData, key: string) => String(formData.get(key) ?? "").trim();

function parseWhole(value: string, { min = 0, max = 1_000_000 } = {}): number | null {
  if (value === "") return null;
  if (!/^\d+$/.test(value)) return null;
  const n = Number(value);
  return n >= min && n <= max ? n : null;
}

/** Decimaal (komma of punt) binnen grenzen; geeft de genormaliseerde tekst terug ("1.40"). */
function parseDecimal(value: string, min: number, max: number): string | null {
  const q = Q.parse(value);
  if (!q || q.cmp(Q.parse(String(min))!) < 0 || q.cmp(Q.parse(String(max))!) > 0) return null;
  return value.replace(",", ".");
}

function parseLocal(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const d = parseAmsterdamDatetimeLocal(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ── Instellingen ───────────────────────────────────────────────────────────────────────────────

export async function saveForecastSettingsAction(
  _prev: ForecastActionState,
  formData: FormData,
): Promise<ForecastActionState> {
  const actor = await requireForecastAccess();
  const event = await loadEvent(actor, formData);
  const current = await loadForecastSettings(event);

  const webClose = parseLocal(text(formData, "webCloseAt"));
  const day1Close = parseLocal(text(formData, "day1CloseAt"));
  const day2Close = parseLocal(text(formData, "day2CloseAt"));
  if (!webClose || !day1Close || !day2Close) return { error: "Vul alle sluittijden in." };
  if (!(webClose < day1Close && day1Close < day2Close)) {
    return { error: "De volgorde moet zijn: webshop sluit, dan kraamdag 1, dan kraamdag 2." };
  }

  const pctRaw = text(formData, "alreadyInPercent");
  const alreadyInPercent = pctRaw === "" ? "" : parseDecimal(pctRaw, 0.1, 100);
  if (alreadyInPercent === null) return { error: '"% al binnen" moet tussen 0,1 en 100 liggen (of leeg).' };

  const products = [];
  for (const p of current.products) {
    const id = p.productId;
    const label = text(formData, `label_${id}`) || p.label;
    const prevWeb = parseWhole(text(formData, `prevWeb_${id}`));
    const prevStall1 = parseWhole(text(formData, `prevStall1_${id}`));
    const prevStall2 = parseWhole(text(formData, `prevStall2_${id}`));
    if (prevWeb === null || prevStall1 === null || prevStall2 === null) {
      return { error: `${label}: vul de cijfers van vorig jaar in als hele getallen.` };
    }
    const factor1 = parseDecimal(text(formData, `factor1_${id}`), 0.1, 5);
    const factor2 = {} as Record<FixedScenarioKey, string>;
    for (const s of FIXED_SCENARIOS) {
      const f = parseDecimal(text(formData, `factor2${s.key}_${id}`), 0.1, 5);
      if (f === null) return { error: `${label}: ophoogfactor ${s.label.toLowerCase()} moet tussen 0,1 en 5 liggen.` };
      factor2[s.key] = f;
    }
    if (factor1 === null) return { error: `${label}: ophoogfactor dag 1 moet tussen 0,1 en 5 liggen.` };
    const packSize = parseWhole(text(formData, `packSize_${id}`), { min: 1, max: 1000 });
    if (packSize === null) return { error: `${label}: verpakkingseenheid moet een heel getal ≥ 1 zijn.` };
    const ownPct = text(formData, `alreadyIn_${id}`);
    const productPct = ownPct === "" ? "" : parseDecimal(ownPct, 0.1, 100);
    if (productPct === null) return { error: `${label}: "% al binnen" moet tussen 0,1 en 100 liggen (of leeg).` };
    products.push({
      ...p,
      label,
      prevWeb,
      prevStall1,
      prevStall2,
      factor1,
      factor2,
      packSize,
      alreadyInPercent: productPct,
    });
  }

  const next: ForecastSettings = {
    ...current,
    webCloseAt: webClose.toISOString(),
    stallDays: [
      { date: amsterdamDate(day1Close), closeAt: day1Close.toISOString() },
      { date: amsterdamDate(day2Close), closeAt: day2Close.toISOString() },
    ],
    alreadyInPercent,
    carryOverLeftover: formData.get("carryOverLeftover") === "on",
    stallBasis: formData.get("stallBasis") === "lastYear" ? "lastYear" : "web",
    webCurve: formData.get("clearCurve") === "on" ? [] : current.webCurve,
    webCurveSource: formData.get("clearCurve") === "on" ? "" : current.webCurveSource,
    products,
  };
  await saveForecastSettings(event.id, next, actor.id);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_settings_updated",
    entityType: "Event",
    entityId: event.id,
  });
  revalidatePath(PATH);
  return { ok: "Instellingen opgeslagen." };
}

export async function setScenarioAction(formData: FormData): Promise<void> {
  const actor = await requireForecastAccess();
  const event = await loadEvent(actor, formData);
  const scenario = text(formData, "scenario") as ScenarioKey;
  if (!SCENARIOS.some((s) => s.key === scenario)) return;
  const current = await loadForecastSettings(event);
  // "Eigen %": één ophoogpercentage voor kraam dag 2 (0 = gelijk aan vorig jaar, negatief = minder).
  const pctRaw = text(formData, "customPercent");
  const customPercent = pctRaw === "" ? "0" : parseDecimal(pctRaw, -100, 400);
  if (customPercent === null) return;
  await saveForecastSettings(event.id, { ...current, scenario, customPercent }, actor.id);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_scenario_changed",
    entityType: "Event",
    entityId: event.id,
    metadata: { scenario, customPercent },
  });
  revalidatePath(PATH);
}

// ── Kraamstatus: uitverkocht + geschatte vraag ─────────────────────────────────────────────────

export async function setStallStatusAction(formData: FormData): Promise<void> {
  const actor = await requireForecastAccess();
  const event = await loadEvent(actor, formData);
  const productId = text(formData, "productId");
  const day = text(formData, "day") as DeliveryKey;
  const op = text(formData, "op");
  if (day !== "DAY1" && day !== "DAY2") return;
  const current = await loadForecastSettings(event);
  if (!current.products.some((p) => p.productId === productId)) return;

  const statusForProduct = { ...(current.stallStatus[productId] ?? {}) };
  const existing = statusForProduct[day] ?? { soldOutAt: null, estimatedDemand: null };
  if (op === "soldout") statusForProduct[day] = { ...existing, soldOutAt: new Date().toISOString() };
  else if (op === "undo") statusForProduct[day] = { soldOutAt: null, estimatedDemand: null };
  else if (op === "estimate") {
    const raw = text(formData, "estimatedDemand");
    const est = raw === "" ? null : parseWhole(raw);
    if (raw !== "" && est === null) return;
    // Een tijdstip invullen kan ook achteraf (bv. "uitverkocht om 13:00").
    const at = text(formData, "soldOutTime");
    let soldOutAt = existing.soldOutAt ?? new Date().toISOString();
    if (/^\d{2}:\d{2}$/.test(at)) {
      const date = current.stallDays[day === "DAY1" ? 0 : 1].date;
      soldOutAt = parseAmsterdamDatetimeLocal(`${date}T${at}`).toISOString();
    }
    statusForProduct[day] = { soldOutAt, estimatedDemand: est };
  } else return;

  await saveForecastSettings(
    event.id,
    { ...current, stallStatus: { ...current.stallStatus, [productId]: statusForProduct } },
    actor.id,
  );
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_stall_status",
    entityType: "Product",
    entityId: productId,
    metadata: { day, op, ...statusForProduct[day] },
  });
  revalidatePath(PATH);
}

// ── Bestelmomenten ─────────────────────────────────────────────────────────────────────────────

function parseMomentFields(formData: FormData):
  | { error: string }
  | {
      scheduledAt: Date;
      delivery: DeliveryKey;
      isFinal: boolean;
      note: string;
    } {
  const scheduledAt = parseLocal(text(formData, "scheduledAt"));
  if (!scheduledAt) return { error: "Vul datum en tijd in." };
  const delivery = text(formData, "delivery");
  if (delivery !== "DAY1" && delivery !== "DAY2") return { error: "Kies voor welke levering." };
  return {
    scheduledAt,
    delivery,
    isFinal: text(formData, "isFinal") === "true",
    note: text(formData, "note").slice(0, 500),
  };
}

export async function createMomentAction(_prev: ForecastActionState, formData: FormData): Promise<ForecastActionState> {
  const actor = await requireForecastAccess();
  const event = await loadEvent(actor, formData);
  const fields = parseMomentFields(formData);
  if ("error" in fields) return fields;
  const moment = await prisma.forecastOrderMoment.create({ data: { eventId: event.id, ...fields } });
  await scheduleMomentSnapshot(moment.id, fields.scheduledAt, CALLBACK_URL);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_moment_created",
    entityType: "ForecastOrderMoment",
    entityId: moment.id,
    metadata: { scheduledAt: fields.scheduledAt.toISOString(), delivery: fields.delivery, isFinal: fields.isFinal },
  });
  revalidatePath(PATH);
  return { ok: "Bestelmoment toegevoegd." };
}

async function loadMoment(actor: AppUser, formData: FormData) {
  const id = text(formData, "momentId");
  const moment = await prisma.forecastOrderMoment.findFirst({
    where: { id, event: { organizationId: actor.organizationId } },
    include: { event: true },
  });
  if (!moment) throw new Error("Bestelmoment niet gevonden.");
  return moment;
}

export async function updateMomentAction(_prev: ForecastActionState, formData: FormData): Promise<ForecastActionState> {
  const actor = await requireForecastAccess();
  const moment = await loadMoment(actor, formData);
  const fields = parseMomentFields(formData);
  if ("error" in fields) return fields;
  if (moment.orderedAt && fields.delivery !== moment.delivery) {
    return { error: 'Dit moment is al besteld: maak eerst "Besteld" ongedaan om de levering te wijzigen.' };
  }
  const moved = fields.scheduledAt.getTime() !== moment.scheduledAt.getTime();
  // Naar een later tijdstip verplaatst: opnieuw een momentopname op het nieuwe tijdstip.
  const resetSnapshot = moved && fields.scheduledAt > new Date();
  await prisma.forecastOrderMoment.update({
    where: { id: moment.id },
    data: { ...fields, ...(resetSnapshot ? { snapshotTakenAt: null } : {}) },
  });
  if (resetSnapshot) await scheduleMomentSnapshot(moment.id, fields.scheduledAt, CALLBACK_URL);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_moment_updated",
    entityType: "ForecastOrderMoment",
    entityId: moment.id,
    metadata: { scheduledAt: fields.scheduledAt.toISOString(), delivery: fields.delivery, isFinal: fields.isFinal },
  });
  revalidatePath(PATH);
  return { ok: "Bestelmoment opgeslagen." };
}

export async function deleteMomentAction(formData: FormData): Promise<void> {
  const actor = await requireForecastAccess();
  const moment = await loadMoment(actor, formData);
  // Momentopnames blijven in de geschiedenis (momentId wordt leeg).
  await prisma.forecastOrderMoment.delete({ where: { id: moment.id } });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_moment_deleted",
    entityType: "ForecastOrderMoment",
    entityId: moment.id,
    metadata: {
      scheduledAt: moment.scheduledAt.toISOString(),
      delivery: moment.delivery,
      orderedQuantities: moment.orderedQuantities,
    },
  });
  revalidatePath(PATH);
}

export async function markOrderedAction(_prev: ForecastActionState, formData: FormData): Promise<ForecastActionState> {
  const actor = await requireForecastAccess();
  const moment = await loadMoment(actor, formData);
  if (!moment.isFinal)
    return { error: "Een voorlopige lijst telt niet als besteld. Maak het moment eerst definitief." };
  if (moment.orderedAt) return { error: "Dit moment is al besteld." };
  const settings = await loadForecastSettings(moment.event);
  const quantities: Record<string, number> = {};
  for (const p of settings.products) {
    const raw = text(formData, `qty_${p.productId}`);
    const qty = raw === "" ? 0 : parseWhole(raw);
    if (qty === null) return { error: `${p.label}: vul een heel aantal in (0 of meer).` };
    quantities[p.productId] = qty;
  }
  await prisma.forecastOrderMoment.update({
    where: { id: moment.id },
    data: { orderedAt: new Date(), orderedBy: actor.email, orderedQuantities: quantities },
  });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_ordered",
    entityType: "ForecastOrderMoment",
    entityId: moment.id,
    metadata: { delivery: moment.delivery, quantities },
  });
  revalidatePath(PATH);
  return { ok: "Vastgelegd als besteld." };
}

export async function undoOrderedAction(formData: FormData): Promise<void> {
  const actor = await requireForecastAccess();
  const moment = await loadMoment(actor, formData);
  await prisma.forecastOrderMoment.update({
    where: { id: moment.id },
    data: { orderedAt: null, orderedBy: null, orderedQuantities: Prisma.DbNull },
  });
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_order_undone",
    entityType: "ForecastOrderMoment",
    entityId: moment.id,
    metadata: { previous: moment.orderedQuantities },
  });
  revalidatePath(PATH);
}

// ── Momentopnames ──────────────────────────────────────────────────────────────────────────────

export async function takeSnapshotNowAction(formData: FormData): Promise<void> {
  const actor = await requireForecastAccess();
  const event = await loadEvent(actor, formData);
  await takeForecastSnapshot({ event, createdBy: actor.email });
  revalidatePath(PATH);
}

export async function markSnapshotSeenAction(formData: FormData): Promise<void> {
  const actor = await requireForecastAccess();
  const id = text(formData, "snapshotId");
  await prisma.forecastSnapshot.updateMany({
    where: { id, event: { organizationId: actor.organizationId } },
    data: { seenAt: new Date() },
  });
  revalidatePath("/", "layout");
}

// ── Weer per uur ───────────────────────────────────────────────────────────────────────────────

const PRECIPITATION = ["DROOG", "MOTREGEN", "BUIEN", "REGEN", "SNEEUW"];

export async function saveWeatherAction(_prev: ForecastActionState, formData: FormData): Promise<ForecastActionState> {
  const actor = await requireForecastAccess();
  const event = await loadEvent(actor, formData);
  const date = text(formData, "date");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { error: "Ongeldige datum." };
  const hours = String(formData.get("hours") ?? "")
    .split(",")
    .map(Number)
    .filter((h) => Number.isInteger(h) && h >= 0 && h <= 23);
  for (const hour of hours) {
    const hourStart = parseAmsterdamDatetimeLocal(`${date}T${String(hour).padStart(2, "0")}:00`);
    const tempRaw = text(formData, `temp_${hour}`);
    const temp = tempRaw === "" ? null : Number(tempRaw.replace(",", "."));
    if (temp !== null && (!Number.isFinite(temp) || temp < -30 || temp > 45)) {
      return { error: `${hour}:00 — temperatuur moet een getal tussen -30 en 45 zijn.` };
    }
    const windRaw = text(formData, `wind_${hour}`);
    const wind = windRaw === "" ? null : parseWhole(windRaw, { min: 0, max: 12 });
    if (windRaw !== "" && wind === null) return { error: `${hour}:00 — wind in Beaufort (0–12).` };
    const precipRaw = text(formData, `precip_${hour}`);
    const precipitation = PRECIPITATION.includes(precipRaw) ? precipRaw : null;
    const note = text(formData, `note_${hour}`).slice(0, 200);
    const where = { eventId_hourStart: { eventId: event.id, hourStart } };
    const existing = await prisma.weatherObservation.findUnique({ where });
    if (temp === null && wind === null && !precipitation && !note) {
      await prisma.weatherObservation.deleteMany({ where: { eventId: event.id, hourStart } });
      continue;
    }
    // Gemeten (KNMI) blijft gemeten zolang de waarden niet zijn aangepast; anders telt het als handmatig.
    const unchanged =
      existing !== null &&
      existing.temperatureC === temp &&
      existing.windBft === wind &&
      (existing.precipitation ?? null) === precipitation;
    const data = {
      temperatureC: temp,
      windBft: wind,
      precipitation,
      note,
      source: unchanged ? existing.source : null,
    };
    await prisma.weatherObservation.upsert({ where, create: { eventId: event.id, hourStart, ...data }, update: data });
  }
  revalidatePath(PATH);
  return { ok: "Weer opgeslagen." };
}

export async function fetchWeatherAction(_prev: ForecastActionState, formData: FormData): Promise<ForecastActionState> {
  const actor = await requireForecastAccess();
  const event = await loadEvent(actor, formData);
  const result = await fillEventWeather(event, { force: true });
  revalidatePath(PATH);
  if (!result) return { ok: "Alles is al ingevuld." };
  return result.message.startsWith("Weer ophalen mislukt") ? { error: result.message } : { ok: result.message };
}

export async function saveWeatherAddressAction(
  _prev: ForecastActionState,
  formData: FormData,
): Promise<ForecastActionState> {
  const actor = await requireForecastAccess();
  const event = await loadEvent(actor, formData);
  const address = text(formData, "weatherAddress").slice(0, 200);
  await setWeatherAddress(event, address || null);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_weather_address_saved",
    entityType: "Event",
    entityId: event.id,
    metadata: { address: address || "(adres van de website)" },
  });
  const result = await fillEventWeather(event, { force: true });
  revalidatePath(PATH);
  return {
    ok: address
      ? `Adres opgeslagen. ${result?.message ?? ""}`
      : `Adres van de website wordt gebruikt. ${result?.message ?? ""}`,
  };
}

// ── Referentiejaar ─────────────────────────────────────────────────────────────────────────────

export async function saveReferenceAction(
  _prev: ForecastActionState,
  formData: FormData,
): Promise<ForecastActionState> {
  const actor = await requireForecastAccess();
  const event = await loadEvent(actor, formData);
  const label = text(formData, "label").slice(0, 100);
  if (!label) return { error: 'Geef de referentie een naam, bv. "Oliebollen 2026".' };
  await fillEventWeather(event, { force: true }).catch(() => null);
  const id = await saveForecastReference(event, label, actor.email);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_reference_saved",
    entityType: "ForecastReference",
    entityId: id,
    metadata: { label },
  });
  revalidatePath(PATH);
  return { ok: `Bewaard als "${label}".` };
}

export async function applyReferenceAction(formData: FormData): Promise<void> {
  const actor = await requireForecastAccess();
  const event = await loadEvent(actor, formData);
  const ref = await prisma.forecastReference.findFirst({
    where: { id: text(formData, "referenceId"), organizationId: actor.organizationId },
  });
  if (!ref) return;
  const current = await loadForecastSettings(event);
  await saveForecastSettings(
    event.id,
    applyReference(current, ref.data as unknown as ReferenceData, ref.label),
    actor.id,
  );
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_reference_applied",
    entityType: "ForecastReference",
    entityId: ref.id,
    metadata: { eventId: event.id },
  });
  revalidatePath(PATH);
}

// ── Toegang ────────────────────────────────────────────────────────────────────────────────────

export async function saveForecastRolesAction(formData: FormData): Promise<void> {
  const actor = await requireForecastAccess();
  if (actor.role !== "ADMIN") return;
  const roles = formData.getAll("roles").map(String) as UserRole[];
  await setForecastRoles(actor.organizationId, roles);
  await logAudit({
    organizationId: actor.organizationId,
    actorUserId: actor.id,
    action: "forecast_roles_updated",
    entityType: "Setting",
    entityId: "forecast_roles",
    metadata: { roles },
  });
  revalidatePath("/", "layout");
}
