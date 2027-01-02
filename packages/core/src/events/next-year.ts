import "server-only";
import type { Event, Prisma } from "@lions/db";
import { prisma } from "../db";
import { logAudit } from "../audit/log";
import { getSetting, setSetting } from "../settings/settings";
import { generateStaffToken } from "../stall/staff";
import { loadForecastSettings, saveForecastReference, saveForecastSettings } from "../forecast/service";
import { applyReference, type ReferenceData } from "../forecast/reference";
import { readEventSite } from "../utils/event-site";
import { amsterdamYear, nextName, nextSlug, shiftJson, shiftText, shiftYear } from "./next-year-shift";

/* Werkjaar en "Zet <jaar> klaar" (admin → Instellingen).
 *
 * - Werkjaar: alleen de evenementen van dat jaar zijn actief (Event.isVisible) in de admin; de andere jaren
 *   zijn archief (blijven bekijkbaar bij Evenementen en tellen mee in jaarvergelijking en voorspelling).
 * - Zet <jaar> klaar: de jaarlijks terugkerende evenementen (Event.repeatsYearly) van het laatste jaar worden
 *   gekopieerd naar het volgende jaar: instellingen, producten, staffels, combi's, website en pagina's, e-mails,
 *   verkopers en de instellingen per evenement, met alle datums een jaar later. Bestellingen, kraamverkopen,
 *   kasboek, pinbetalingen, mailings en campagnelinks gaan niet mee. Het eigen domein verhuist naar de kopie,
 *   die in de rustmodus begint (alleen een startpagina met mededeling) tot het nieuwe seizoen start. */

const WORKING_YEAR_KEY = "working_year";

/** Instellingen per evenement (sleutel "<naam>:<eventId>") die meegaan naar volgend jaar. Niet: print_packing
 * (wat er ingepakt is) en forecast_weather_past (weer van afgelopen seizoen). */
const COPIED_EVENT_SETTINGS = [
  "pickup_slots",
  "poster_cause",
  "pos_default_terminal",
  "print_packing_options",
  "forecast_weather",
  "fixed_costs",
  "powdered_sugar",
];

const DEFAULT_OFF_SEASON_TEXT =
  "De oliebollenverkoop van Lionsclub Voorschoten start weer begin december via deze website.";

export interface EventYearInfo {
  years: number[];
  workingYear: number | null;
  /** Het jaar dat "Zet <jaar> klaar" zou maken; null = er is niets om te kopiëren. */
  nextYear: number | null;
  /** Evenementen die dan gekopieerd worden (naam + jaar). */
  toCopy: { id: string; name: string; year: number }[];
  /** Al eerder klaargezet (er is al een kopie in het volgende jaar). */
  alreadyPrepared: boolean;
}

export async function loadEventYearInfo(organizationId: string): Promise<EventYearInfo> {
  const events = await prisma.event.findMany({
    where: { organizationId },
    select: { id: true, name: true, startsAt: true, repeatsYearly: true, isVisible: true, previousEventId: true },
  });
  const years = [...new Set(events.map((e) => amsterdamYear(e.startsAt)))].sort((a, b) => a - b);
  const stored = Number(await getSetting(organizationId, WORKING_YEAR_KEY));
  const visibleYears = [...new Set(events.filter((e) => e.isVisible).map((e) => amsterdamYear(e.startsAt)))];
  const workingYear =
    Number.isInteger(stored) && years.includes(stored)
      ? stored
      : (visibleYears.sort((a, b) => b - a)[0] ?? years[years.length - 1] ?? null);

  const repeating = events.filter((e) => e.repeatsYearly);
  if (repeating.length === 0) return { years, workingYear, nextYear: null, toCopy: [], alreadyPrepared: false };
  const lastYear = Math.max(...repeating.map((e) => amsterdamYear(e.startsAt)));
  const toCopy = repeating
    .filter((e) => amsterdamYear(e.startsAt) === lastYear)
    .map((e) => ({ id: e.id, name: e.name, year: lastYear }));
  const alreadyPrepared = toCopy.every((s) => events.some((e) => e.previousEventId === s.id));
  return { years, workingYear, nextYear: lastYear + 1, toCopy, alreadyPrepared };
}

/** Werkjaar kiezen: de evenementen van dat jaar actief, de rest archief. */
export async function setWorkingYear(organizationId: string, year: number, actorUserId: string | null) {
  const events = await prisma.event.findMany({
    where: { organizationId },
    select: { id: true, startsAt: true, isVisible: true },
  });
  if (!events.some((e) => amsterdamYear(e.startsAt) === year)) throw new Error(`Er zijn geen evenementen in ${year}.`);
  let changed = 0;
  for (const e of events) {
    const visible = amsterdamYear(e.startsAt) === year;
    if (e.isVisible === visible) continue;
    await prisma.event.update({ where: { id: e.id }, data: { isVisible: visible } });
    changed++;
  }
  await setSetting(organizationId, WORKING_YEAR_KEY, String(year));
  await logAudit({
    organizationId,
    actorUserId,
    action: "working_year_changed",
    entityType: "organization",
    entityId: organizationId,
    metadata: { year, eventsChanged: changed },
  });
}

const json = (v: unknown) => (v === null || v === undefined ? undefined : (v as Prisma.InputJsonValue));

/** Eén evenement naar volgend jaar kopiëren (zonder bestellingen en verkopen). Geeft het nieuwe evenement terug. */
/** Proefdraaien: alles in één transactie die altijd teruggedraaid wordt (er blijft niets achter). */
class DryRunRollback extends Error {
  constructor(public summary: Record<string, number | string | null>) {
    super("dry run");
  }
}

async function copyEvent(
  source: Event,
  year: number,
  actorUserId: string | null,
  dryRun = false,
): Promise<Event | Record<string, number | string | null>> {
  // Referentie van het afgelopen jaar voor jaarvergelijking en voorspelling, als die er nog niet is.
  const sourceYear = amsterdamYear(source.startsAt);
  const refs = await prisma.forecastReference.findMany({ where: { eventId: source.id }, select: { data: true } });
  const hasRef = refs.some((r) => (r.data as { timeline?: { year?: number } } | null)?.timeline?.year === sourceYear);
  if (!hasRef && !dryRun)
    await saveForecastReference(source, `${source.name} ${sourceYear} (bij Zet ${year} klaar)`, actorUserId);

  const full = await prisma.event.findUniqueOrThrow({
    where: { id: source.id },
    include: {
      products: true,
      priceTierGroups: { include: { tiers: true } },
      bundles: { include: { items: true } },
      emailTemplates: true,
      mailingTemplates: true,
      pages: true,
      pageBlocks: true,
      stallStaff: true,
      forecastConfig: true,
      userAccess: true,
    },
  });

  let slug = nextSlug(full.slug, year);
  for (let i = 2; await prisma.event.findUnique({ where: { slug }, select: { id: true } }); i++) {
    slug = `${nextSlug(full.slug, year)}-${i}`;
  }

  // De kopie begint in de rustmodus, met de mededeling van het oude jaar (of een standaardtekst).
  const site = readEventSite(full.site);
  const offSeason = { ...site.offSeason, enabled: true, text: site.offSeason.text || DEFAULT_OFF_SEASON_TEXT };

  const ids = new Map<string, string>();
  const created = await prisma.$transaction(
    async (tx) => {
      // Domein is uniek: eerst bij het oude jaar weghalen.
      if (full.domain) await tx.event.update({ where: { id: full.id }, data: { domain: null } });
      const ev = await tx.event.create({
        data: {
          organizationId: full.organizationId,
          slug,
          domain: full.domain,
          senderName: full.senderName,
          senderEmail: full.senderEmail,
          replyToEmail: full.replyToEmail,
          name: nextName(full.name, year),
          description: full.description,
          venue: full.venue,
          startsAt: shiftYear(full.startsAt),
          endsAt: shiftYear(full.endsAt),
          status: full.status,
          theme: json(full.theme),
          site: { ...((full.site as object | null) ?? {}), offSeason } as Prisma.InputJsonValue,
          isVisible: true,
          isCancelled: false,
          deliveryEnabled: full.deliveryEnabled,
          deliveryFeeCents: full.deliveryFeeCents,
          deliveryPostcodes: full.deliveryPostcodes,
          deliveryFreeFromCents: full.deliveryFreeFromCents,
          minOrderCents: full.minOrderCents,
          onlineOrdersCloseAt: shiftYear(full.onlineOrdersCloseAt),
          onlineOrdersClosedMessage: full.onlineOrdersClosedMessage,
          showOrderCountdown: full.showOrderCountdown,
          orderCountdownStartsAt: shiftYear(full.orderCountdownStartsAt),
          cancellationDeadline: shiftYear(full.cancellationDeadline),
          repeatsYearly: true,
          previousEventId: full.id,
        },
      });
      ids.set(full.id, ev.id);

      for (const g of full.priceTierGroups) {
        const ng = await tx.priceTierGroup.create({
          data: {
            eventId: ev.id,
            name: g.name,
            mode: g.mode,
            freeEvery: g.freeEvery,
            discountCents: g.discountCents,
            tiers: { create: g.tiers.map((t) => ({ quantity: t.quantity, totalCents: t.totalCents })) },
          },
        });
        ids.set(g.id, ng.id);
      }
      for (const p of full.products) {
        const np = await tx.product.create({
          data: {
            eventId: ev.id,
            kind: p.kind,
            name: p.name,
            description: p.description,
            imageUrl: p.imageUrl,
            priceCents: p.priceCents,
            infoTitle: p.infoTitle,
            infoText: p.infoText,
            costPriceCents: p.costPriceCents,
            currency: p.currency,
            totalStock: p.totalStock,
            isActive: p.isActive,
            availableOnline: p.availableOnline,
            availableInStall: p.availableInStall,
            donationPresetsCents: p.donationPresetsCents,
            priceTierGroupId: p.priceTierGroupId ? (ids.get(p.priceTierGroupId) ?? null) : null,
          },
        });
        ids.set(p.id, np.id);
      }
      for (const b of full.bundles) {
        const nb = await tx.productBundle.create({
          data: {
            eventId: ev.id,
            name: b.name,
            description: b.description,
            imageUrl: b.imageUrl,
            priceCents: b.priceCents,
            currency: b.currency,
            isActive: b.isActive,
            items: {
              create: b.items
                .filter((i) => ids.has(i.productId))
                .map((i) => ({ productId: ids.get(i.productId)!, quantity: i.quantity })),
            },
          },
        });
        ids.set(b.id, nb.id);
      }
      for (const t of full.emailTemplates) {
        await tx.emailTemplate.create({
          data: {
            eventId: ev.id,
            type: t.type,
            language: t.language,
            subject: t.subject,
            bodyHtml: shiftText(t.bodyHtml, ids),
            design: json(shiftJson(t.design, ids)),
            layoutId: t.layoutId,
          },
        });
      }
      for (const t of full.mailingTemplates) {
        await tx.mailingTemplate.create({
          data: {
            organizationId: t.organizationId,
            eventId: ev.id,
            name: t.name,
            subject: t.subject,
            bodyHtml: shiftText(t.bodyHtml, ids),
            design: json(shiftJson(t.design, ids)),
            layoutId: t.layoutId,
          },
        });
      }
      for (const p of full.pages) {
        await tx.eventPage.create({
          data: {
            eventId: ev.id,
            path: p.path,
            title: p.title,
            draftData: shiftJson(p.draftData, ids) as Prisma.InputJsonValue,
            publishedData: json(shiftJson(p.publishedData, ids)),
            publishedAt: p.publishedAt,
          },
        });
      }
      for (const b of full.pageBlocks) {
        await tx.pageBlock.create({
          data: {
            eventId: ev.id,
            type: b.type,
            order: b.order,
            content: shiftJson(b.content, ids) as Prisma.InputJsonValue,
            isPublished: b.isPublished,
          },
        });
      }
      // Verkopers met een nieuwe inloglink. De QR-code van vorig jaar schuift via previousStaffId door naar deze
      // kopie zodra het nieuwe jaar het werkjaar is (findStaffByToken).
      for (const s of full.stallStaff) {
        await tx.stallStaff.create({
          data: {
            eventId: ev.id,
            name: s.name,
            previousStaffId: s.id,
            token: generateStaffToken(),
            isActive: s.isActive,
            days: s.days.map((d) => shiftText(d)),
            canManageCash: s.canManageCash,
            usePosTerminal: s.usePosTerminal,
            posTerminalId: s.posTerminalId,
          },
        });
      }
      if (full.forecastConfig) {
        const settings = shiftJson(full.forecastConfig.settings, ids) as Record<string, unknown> | null;
        await tx.forecastConfig.create({
          data: {
            eventId: ev.id,
            // Uitverkocht-tijden horen bij het afgelopen seizoen.
            settings: { ...(settings ?? {}), stallStatus: {} } as Prisma.InputJsonValue,
            updatedBy: full.forecastConfig.updatedBy,
          },
        });
      }
      for (const a of full.userAccess) {
        await tx.eventAccess.create({ data: { userId: a.userId, eventId: ev.id } });
      }
      if (dryRun) {
        const count = { where: { eventId: ev.id } };
        throw new DryRunRollback({
          slug: ev.slug,
          name: ev.name,
          domain: ev.domain,
          startsAt: ev.startsAt.toISOString(),
          onlineOrdersCloseAt: ev.onlineOrdersCloseAt?.toISOString() ?? null,
          products: await tx.product.count(count),
          priceTierGroups: await tx.priceTierGroup.count(count),
          bundles: await tx.productBundle.count(count),
          emailTemplates: await tx.emailTemplate.count(count),
          mailingTemplates: await tx.mailingTemplate.count(count),
          pages: await tx.eventPage.count(count),
          staff: await tx.stallStaff.count(count),
          staffDays: (await tx.stallStaff.findFirst({ ...count, select: { days: true } }))?.days.join(",") ?? null,
          forecastConfig: await tx.forecastConfig.count(count),
          oldDomainNow:
            (await tx.event.findUnique({ where: { id: full.id }, select: { domain: true } }))?.domain ?? null,
          leftoverOldIds: [...ids.keys()].filter((id) => id !== full.id).length,
        });
      }
      return ev;
    },
    { timeout: 60_000 },
  );

  if (dryRun) return {};
  // Instellingen per evenement (buiten de transactie: via getSetting/setSetting, die versleutelen).
  for (const name of COPIED_EVENT_SETTINGS) {
    const raw = await getSetting(full.organizationId, `${name}:${full.id}`);
    if (raw === null || raw === undefined) continue;
    let value = shiftText(raw, ids);
    if (name === "pickup_slots") {
      try {
        // "Latere tijdsloten sinds" hoort bij het afgelopen seizoen.
        value = JSON.stringify({ ...JSON.parse(value), laterSince: null });
      } catch {
        /* ongeldige JSON: ongewijzigd overnemen */
      }
    }
    await setSetting(full.organizationId, `${name}:${created.id}`, value);
  }
  // "Vorig jaar" in voorspelling en dashboard = het jaar dat net gekopieerd is (niet de cijfers die in de
  // oude instellingen stonden, want die gingen over het jaar daarvoor).
  const previousYearLabel = await applyPreviousYearReference(created, actorUserId);

  await logAudit({
    organizationId: full.organizationId,
    actorUserId,
    action: "event_prepared_next_year",
    entityType: "event",
    entityId: created.id,
    metadata: {
      fromEventId: full.id,
      year,
      products: full.products.length,
      bundles: full.bundles.length,
      pages: full.pages.length,
      staff: full.stallStaff.length,
      domainMoved: full.domain,
      previousYearReference: previousYearLabel,
    },
  });
  return created;
}

/** Neemt de referentie van het jaar vóór dit evenement over als "vorig jaar" in de voorspelling (aantallen per
 * product, web/kraam dag 1/kraam dag 2, en het verloop van de webverkoop); die cijfers gebruikt ook het dashboard.
 * Geeft de naam van de referentie terug, of null als er voor dat jaar geen referentie met producten is. */
export async function applyPreviousYearReference(event: Event, actorUserId: string | null): Promise<string | null> {
  const year = amsterdamYear(event.startsAt) - 1;
  const refs = await prisma.forecastReference.findMany({
    where: { organizationId: event.organizationId },
    orderBy: { createdAt: "desc" },
  });
  const ref = refs.find((r) => {
    const d = r.data as unknown as ReferenceData | null;
    return d?.timeline?.year === year && Array.isArray(d.products) && d.products.length > 0;
  });
  if (!ref) return null;
  const current = await loadForecastSettings(event);
  await saveForecastSettings(
    event.id,
    applyReference(current, ref.data as unknown as ReferenceData, ref.label),
    actorUserId,
  );
  return ref.label;
}

/** "Zet <jaar> klaar": kopieert de jaarlijks terugkerende evenementen en maakt het nieuwe jaar het werkjaar. */
export async function prepareNextYear(
  organizationId: string,
  actorUserId: string | null,
  opts: { dryRun?: boolean } = {},
): Promise<{
  year: number;
  events: { id: string; name: string }[];
  dryRun?: Record<string, number | string | null>[];
}> {
  const info = await loadEventYearInfo(organizationId);
  if (!info.nextYear || info.toCopy.length === 0) {
    throw new Error("Er is geen evenement dat elk jaar terugkomt (vink dat aan bij Evenementen).");
  }
  if (info.alreadyPrepared) throw new Error(`${info.nextYear} is al klaargezet.`);
  const existing = await prisma.event.findMany({
    where: { previousEventId: { in: info.toCopy.map((e) => e.id) } },
    select: { previousEventId: true },
  });
  const done = new Set(existing.map((e) => e.previousEventId));
  const created: { id: string; name: string }[] = [];
  const dryRun: Record<string, number | string | null>[] = [];
  for (const s of info.toCopy) {
    if (done.has(s.id)) continue;
    const source = await prisma.event.findUniqueOrThrow({ where: { id: s.id } });
    if (opts.dryRun) {
      try {
        await copyEvent(source, info.nextYear, actorUserId, true);
      } catch (err) {
        if (!(err instanceof DryRunRollback)) throw err;
        dryRun.push(err.summary);
      }
      continue;
    }
    const ev = (await copyEvent(source, info.nextYear, actorUserId)) as Event;
    created.push({ id: ev.id, name: ev.name });
  }
  if (opts.dryRun) return { year: info.nextYear, events: [], dryRun };
  await setWorkingYear(organizationId, info.nextYear, actorUserId);
  return { year: info.nextYear, events: created };
}
