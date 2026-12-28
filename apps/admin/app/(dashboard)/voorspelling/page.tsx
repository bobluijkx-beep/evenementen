import Link from "next/link";
import {
  FIGURE_KIND_LABEL,
  SCENARIOS,
  FIXED_SCENARIOS,
  scenarioFactor,
  scenarioName,
  deliveryLabel,
  fillEventWeather,
  getForecastRoles,
  getWeatherConfig,
  pastYearsWeather,
  weatherAddress,
  type PastWeatherDay,
  type WeatherConfig,
  hourlySales,
  loadForecastState,
  momentWarnings,
  orderListRows,
  placedFromMoments,
  prisma,
  snapshotData,
  takeDueMomentSnapshots,
  toAmsterdamDatetimeLocalValue,
  type DeliveryKey,
  type Figure,
  type FigureJson,
  type ForecastSettings,
  type SnapshotJson,
} from "@lions/core";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@lions/ui";
import { requireForecastAccess } from "@/lib/forecast-access";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";
import {
  applyReferenceAction,
  createMomentAction,
  deleteMomentAction,
  markOrderedAction,
  markSnapshotSeenAction,
  saveForecastRolesAction,
  saveForecastSettingsAction,
  saveReferenceAction,
  saveWeatherAction,
  setScenarioAction,
  setStallStatusAction,
  fetchWeatherAction,
  saveWeatherAddressAction,
  takeSnapshotNowAction,
  undoOrderedAction,
  updateMomentAction,
} from "./actions";
import { AutoRefresh, ConfirmSubmit, Countdown, OrderList, StatefulForm } from "./client";

export const dynamic = "force-dynamic";

const TZ = "Europe/Amsterdam";
const n0 = (n: number) => Math.round(n).toLocaleString("nl-NL");
const when = (d: Date | string) =>
  new Date(d).toLocaleString("nl-NL", {
    timeZone: TZ,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
const timeOnly = (d: Date | string) =>
  new Date(d).toLocaleTimeString("nl-NL", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });

const KIND_STYLE: Record<Figure["kind"], string> = {
  actual: "bg-primary/15 text-primary",
  forecast: "bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100",
  lowerBound: "bg-destructive/10 text-destructive",
  estimate: "bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-100",
};

/** Getal met label "werkelijk/voorspeld/…"; de uitleg staat in de tooltip en onder de tabel. */
function Fig({ f, strong }: { f: Figure | FigureJson; strong?: boolean }) {
  const value = typeof f.value === "number" ? f.value : f.value.toNumber();
  return (
    <span className="inline-flex flex-col items-end gap-0.5" title={f.explain}>
      <span className={`tabular-nums ${strong ? "font-semibold" : ""}`}>{n0(value)}</span>
      <span className={`rounded px-1 text-[10px] leading-4 ${KIND_STYLE[f.kind]}`}>{FIGURE_KIND_LABEL[f.kind]}</span>
    </span>
  );
}

type ChannelUnits = { web: number; stall1: number; stall2: number };

/** Totalen (alle producten) vorig jaar tegenover dit jaar tot nu, per kanaal, plus per product. */
function TotalsSection({
  rows,
  d1,
  d2,
}: {
  rows: { label: string; prev: ChannelUnits; now: ChannelUnits }[];
  d1: string;
  d2: string;
}) {
  const channels: { key: keyof ChannelUnits | "total"; label: string }[] = [
    { key: "web", label: "Online" },
    { key: "stall1", label: `Kraam ${d1}` },
    { key: "stall2", label: `Kraam ${d2}` },
    { key: "total", label: "Totaal" },
  ];
  const get = (u: ChannelUnits, key: keyof ChannelUnits | "total") =>
    key === "total" ? u.web + u.stall1 + u.stall2 : u[key];
  const sumOf = (pick: (r: (typeof rows)[number]) => ChannelUnits, key: keyof ChannelUnits | "total") =>
    rows.reduce((a, r) => a + get(pick(r), key), 0);
  const diff = (now: number, prev: number) =>
    now === prev ? "0" : `${now > prev ? "+" : "−"}${n0(Math.abs(now - prev))}`;
  const pct = (now: number, prev: number) => (prev > 0 ? `${n0((now / prev) * 100)}%` : "–");
  return (
    <Section title="Totalen: vorig jaar en dit jaar">
      <p className="text-sm text-muted-foreground">
        Aantallen van alle producten samen. Dit jaar = tot nu verkocht (live, ververst vanzelf); vorig jaar = de cijfers
        bij Instellingen.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[420px] text-sm">
          <thead>
            <tr className="border-b">
              <th className="py-1.5 pr-2 text-left text-xs font-medium text-muted-foreground">Kanaal</th>
              <th className={th}>Vorig jaar</th>
              <th className={th}>Dit jaar nu</th>
              <th className={th}>Verschil</th>
              <th className={th}>% van vorig jaar</th>
            </tr>
          </thead>
          <tbody>
            {channels.map((c) => {
              const prev = sumOf((r) => r.prev, c.key);
              const now = sumOf((r) => r.now, c.key);
              const bold = c.key === "total" ? "font-semibold" : "";
              return (
                <tr key={c.key} className={`border-b last:border-0 ${bold}`}>
                  <td className="py-2 pr-2">{c.label}</td>
                  <td className={`${td} tabular-nums`}>{n0(prev)}</td>
                  <td className={`${td} tabular-nums`}>{n0(now)}</td>
                  <td className={`${td} tabular-nums`}>{diff(now, prev)}</td>
                  <td className={`${td} tabular-nums`}>{pct(now, prev)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-muted-foreground">Per product</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-1.5 pr-2 text-left text-xs font-medium text-muted-foreground">Product</th>
                {channels.map((c) => (
                  <th key={c.key} className={th}>
                    {c.label}
                    <span className="block font-normal">vorig jaar → nu</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label} className="border-b last:border-0">
                  <td className="py-2 pr-2">{r.label}</td>
                  {channels.map((c) => (
                    <td key={c.key} className={`${td} tabular-nums ${c.key === "total" ? "font-semibold" : ""}`}>
                      {n0(get(r.prev, c.key))} → {n0(get(r.now, c.key))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Section>
  );
}

function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <Card id={id}>
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

const th = "px-2 py-1.5 text-right text-xs font-medium text-muted-foreground";
const td = "px-2 py-2 text-right align-top";

export default async function ForecastPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const actor = await requireForecastAccess();
  const { eventId } = await searchParams;
  const { events, selected: event } = await getSelectedEvent(actor, eventId);
  if (!event) return <p className="text-sm text-muted-foreground">Er is geen actief evenement.</p>;

  await takeDueMomentSnapshots(actor.organizationId);
  // Gemeten weer van de kraamdagen automatisch aanvullen (hooguit eens per drie uur; fouten breken de pagina niet).
  await fillEventWeather(event).catch(() => null);
  const [state, snapshots, weather, roles, references, weatherCfg, pastWeather] = await Promise.all([
    loadForecastState(event),
    prisma.forecastSnapshot.findMany({ where: { eventId: event.id }, orderBy: { createdAt: "desc" }, take: 40 }),
    prisma.weatherObservation.findMany({ where: { eventId: event.id } }),
    getForecastRoles(actor.organizationId),
    prisma.forecastReference.findMany({
      where: { organizationId: actor.organizationId },
      orderBy: { createdAt: "desc" },
      select: { id: true, label: true, createdAt: true },
    }),
    getWeatherConfig(event),
    pastYearsWeather(event).catch(() => []),
  ]);
  const weatherAddressText = await weatherAddress(event, weatherCfg).catch(() => null);
  const { settings, result, moments } = state;
  const scenario = settings.scenario;
  const scenarioLabel = scenarioName(settings, scenario);
  const d1 = deliveryLabel(settings, "DAY1");
  const d2 = deliveryLabel(settings, "DAY2");
  const label = (k: DeliveryKey) => (k === "DAY1" ? d1 : d2);
  const title = `Lionsclub Voorschoten — ${event.name}`;
  const unseen = snapshots.filter((s) => s.momentId && !s.seenAt);

  const sum = (f: (p: (typeof result.products)[number]) => number) => result.products.reduce((a, p) => a + f(p), 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <EventTabs events={events} selectedId={event.id} basePath="/voorspelling" />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <AutoRefresh renderedAt={new Date().toISOString()} />
          <form action={takeSnapshotNowAction}>
            <input type="hidden" name="eventId" value={event.id} />
            <Button type="submit" variant="outline" className="h-9">
              Momentopname nu vastleggen
            </Button>
          </form>
        </div>
      </div>

      {unseen.map((s) => {
        const m = moments.find((x) => x.id === s.momentId);
        return (
          <form
            key={s.id}
            action={markSnapshotSeenAction}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-primary bg-primary/10 px-4 py-3 text-sm"
          >
            <input type="hidden" name="snapshotId" value={s.id} />
            <span className="flex-1">
              🔔 Bestelmoment {when(s.asOf)}
              {m ? ` (levering ${label(m.delivery as DeliveryKey)}, ${m.isFinal ? "definitief" : "voorlopig"})` : ""}:
              de cijfers en het advies zijn vastgelegd. Er is niets naar de bakker verstuurd.
            </span>
            <Button type="submit" variant="outline" className="h-8">
              Gezien
            </Button>
          </form>
        );
      })}

      {result.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100">
          <p className="font-semibold">Let op</p>
          <ul className="mt-1 list-disc pl-5">
            {result.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <Section title="Planning">
        <ul className="grid gap-2 text-sm sm:grid-cols-3">
          {[
            { label: "Webshop sluit", at: settings.webCloseAt, closed: result.webClosed },
            { label: `Kraam ${d1} sluit`, at: settings.stallDays[0].closeAt, closed: result.day1Closed },
            { label: `Kraam ${d2} sluit`, at: settings.stallDays[1].closeAt, closed: result.day2Closed },
          ].map((p) => (
            <li key={p.label} className="rounded-lg border px-3 py-2">
              <p className="text-xs text-muted-foreground">{p.label}</p>
              <p className="font-medium">{when(p.at)}</p>
              <p className="text-xs">{p.closed ? "gesloten — werkelijke cijfers" : <Countdown at={p.at} />}</p>
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Levering {d1} = kraamvoorraad {d1}. Levering {d2} = alle webbestellingen + kraamvoorraad {d2}. De bakker neemt
          niets terug. Kraamvoorspelling:{" "}
          {settings.stallBasis === "lastYear"
            ? "los van de webverkoop (kraam vorig jaar × factor)"
            : "groeit mee met de webverkoop"}
          .
        </p>
      </Section>

      <TotalsSection
        rows={settings.products.map((p) => ({
          label: p.label,
          prev: { web: p.prevWeb, stall1: p.prevStall1, stall2: p.prevStall2 },
          now: state.actuals[p.productId] ?? { web: 0, stall1: 0, stall2: 0 },
        }))}
        d1={d1}
        d2={d2}
      />

      <Section title={`Levering ${d2}: kies het scenario`}>
        <p className="text-sm text-muted-foreground">
          Het gekozen scenario bepaalt de bestellijst voor {d2}. Webbestellingen worden nooit opgehoogd; de factor geldt
          alleen voor de kraam.
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-1.5 pr-2 text-left text-xs font-medium text-muted-foreground">Product</th>
                {SCENARIOS.map((s) => (
                  <th key={s.key} className={th}>
                    {scenarioName(settings, s.key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.products.map((p) => (
                <tr key={p.productId} className="border-b last:border-0">
                  <td className="py-2 pr-2">{p.label}</td>
                  {SCENARIOS.map((s) => (
                    <td key={s.key} className={`${td} tabular-nums ${s.key === scenario ? "font-semibold" : ""}`}>
                      {n0(p.delivery2[s.key].advice)}
                      <span className="block text-[11px] font-normal text-muted-foreground">
                        factor{" "}
                        {scenarioFactor(
                          settings,
                          settings.products.find((x) => x.productId === p.productId)!,
                          s.key,
                        )
                          .toNumber()
                          .toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 3 })}
                      </span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <form action={setScenarioAction} className="flex flex-wrap gap-2">
          <input type="hidden" name="eventId" value={event.id} />
          {FIXED_SCENARIOS.map((s) => (
            <Button
              key={s.key}
              type="submit"
              name="scenario"
              value={s.key}
              variant={s.key === scenario ? "default" : "outline"}
              className="h-10 px-4"
            >
              {s.key === scenario ? "✓ " : ""}
              {s.label}
            </Button>
          ))}
          <span className="flex items-center gap-2 rounded-lg border px-2">
            <label htmlFor="customPercent" className="text-sm">
              Eigen
            </label>
            <Input
              id="customPercent"
              name="customPercent"
              type="number"
              step="0.1"
              min={-100}
              max={400}
              defaultValue={Number(settings.customPercent || "0")}
              className="h-8 w-20 text-right tabular-nums"
            />
            <span className="text-sm">%</span>
            <Button
              type="submit"
              name="scenario"
              value="custom"
              variant={scenario === "custom" ? "default" : "outline"}
              className="h-8 px-3"
            >
              {scenario === "custom" ? "✓ Gekozen" : "Kiezen"}
            </Button>
          </span>
        </form>
        <p className="text-xs text-muted-foreground">
          Eigen %: dezelfde ophoging voor alle producten op de kraamverkoop {d2} van vorig jaar. 0% = onveranderde
          inkoop (zoals vorig jaar), een negatief getal = minder.
        </p>
      </Section>

      <Section title={`Levering ${d1} (kraamvoorraad ${d1})`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-1.5 pr-2 text-left text-xs font-medium text-muted-foreground">Product</th>
                <th className={th}>Kraam {d1}</th>
                <th className={th}>Advies</th>
                <th className={th}>Al besteld</th>
                <th className={th}>Nu bestellen</th>
              </tr>
            </thead>
            <tbody>
              {result.products.map((p) => (
                <tr key={p.productId} className="border-b last:border-0">
                  <td className="py-2 pr-2">{p.label}</td>
                  <td className={td}>
                    <Fig f={p.delivery1.stall} />
                  </td>
                  <td className={`${td} font-semibold tabular-nums`}>{n0(p.delivery1.advice)}</td>
                  <td className={`${td} tabular-nums`}>{n0(p.delivery1.placed)}</td>
                  <td className={`${td} font-semibold tabular-nums`}>
                    {n0(p.delivery1.toOrder)}
                    {p.delivery1.over > 0 && (
                      <span className="block text-xs text-destructive">⚠ {p.delivery1.over} te veel</span>
                    )}
                  </td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className="py-2 pr-2">Totaal</td>
                <td className={`${td} tabular-nums`}>{n0(sum((p) => p.delivery1.stall.value.toNumber()))}</td>
                <td className={`${td} tabular-nums`}>{n0(sum((p) => p.delivery1.advice))}</td>
                <td className={`${td} tabular-nums`}>{n0(sum((p) => p.delivery1.placed))}</td>
                <td className={`${td} tabular-nums`}>{n0(sum((p) => p.delivery1.toOrder))}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Section>

      <Section title={`Levering ${d2} (web + kraamvoorraad ${d2}) — scenario ${scenarioLabel}`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead>
              <tr className="border-b">
                <th className="py-1.5 pr-2 text-left text-xs font-medium text-muted-foreground">Product</th>
                <th className={th}>Web</th>
                <th className={th}>Kraam {d2}</th>
                <th className={th}>Totaal</th>
                <th className={th}>Al besteld</th>
                <th className={th}>Nu bestellen</th>
              </tr>
            </thead>
            <tbody>
              {result.products.map((p) => {
                const l = p.delivery2[scenario];
                return (
                  <tr key={p.productId} className="border-b last:border-0">
                    <td className="py-2 pr-2">{p.label}</td>
                    <td className={td}>
                      <Fig f={l.web!} />
                    </td>
                    <td className={td}>
                      <Fig f={l.stall} />
                    </td>
                    <td className={`${td} font-semibold tabular-nums`}>{n0(l.advice)}</td>
                    <td className={`${td} tabular-nums`}>{n0(l.placed)}</td>
                    <td className={`${td} font-semibold tabular-nums`}>
                      {n0(l.toOrder)}
                      {l.over > 0 && <span className="block text-xs text-destructive">⚠ {l.over} te veel</span>}
                    </td>
                  </tr>
                );
              })}
              <tr className="font-semibold">
                <td className="py-2 pr-2">Totaal</td>
                <td className={`${td} tabular-nums`}>{n0(sum((p) => p.delivery2[scenario].web!.value.toNumber()))}</td>
                <td className={`${td} tabular-nums`}>{n0(sum((p) => p.delivery2[scenario].stall.value.toNumber()))}</td>
                <td className={`${td} tabular-nums`}>{n0(sum((p) => p.delivery2[scenario].advice))}</td>
                <td className={`${td} tabular-nums`}>{n0(sum((p) => p.delivery2[scenario].placed))}</td>
                <td className={`${td} tabular-nums`}>{n0(sum((p) => p.delivery2[scenario].toOrder))}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          Totaal = web + kraam, pas aan het eind naar boven afgerond op de verpakkingseenheid.
        </p>
      </Section>

      <Link
        href={`/voorspelling/simulatie?eventId=${event.id}`}
        className="flex items-center justify-between rounded-lg border border-primary/40 bg-primary/5 p-4 text-sm hover:bg-primary/10 print:hidden"
      >
        <span>
          <b>Rekenen met extra inkoop voor de kraam</b>
          <span className="block text-muted-foreground">
            Speel met de verhoging en het verkochte percentage: wat levert het op en welk risico loop je?
          </span>
        </span>
        <span aria-hidden>→</span>
      </Link>

      <Section title="Hoe is het berekend?">
        <p className="text-xs text-muted-foreground">
          Labels bij de getallen: <b>werkelijk</b> = echte verkoop, <b>voorspeld</b> = doorgerekend, <b>ondergrens</b> =
          huidige stand zonder doorrekening, <b>schatting</b> = door jou ingevulde vraag.
        </p>
        {result.products.map((p) => (
          <details key={p.productId} className="rounded-lg border px-3 py-2 text-sm">
            <summary className="cursor-pointer font-medium">{p.label}</summary>
            <ul className="mt-2 flex flex-col gap-1.5 text-muted-foreground">
              <li>
                <b className="text-foreground">Web-eindstand:</b> {p.web.explain}
              </li>
              <li>
                <b className="text-foreground">Kraam {d1}:</b> {p.stall1.explain}
              </li>
              {p.stall1Basis !== p.stall1 && (
                <li>
                  <b className="text-foreground">
                    Kraam {d1} als basis voor {d2}:
                  </b>{" "}
                  {p.stall1Basis.explain}
                </li>
              )}
              <li>
                <b className="text-foreground">
                  Kraam {d2} ({scenarioLabel.toLowerCase()}):
                </b>{" "}
                {p.delivery2[scenario].stall.explain}
              </li>
              {p.leftover1 && (
                <li>
                  <b className="text-foreground">Restant {d1}:</b> {p.leftover1.explain}
                </li>
              )}
            </ul>
          </details>
        ))}
      </Section>

      <Section title="Bestelmomenten" id="bestelmomenten">
        {moments.length === 0 && <p className="text-sm text-muted-foreground">Nog geen bestelmomenten.</p>}
        {moments.map((m) => {
          const delivery = m.delivery as DeliveryKey;
          const momentSnap = snapshots.find((s) => s.momentId === m.id);
          const source: SnapshotJson = momentSnap ? snapshotData(momentSnap) : state.snapshot;
          const placedOthers = placedFromMoments(moments.filter((x) => x.id !== m.id));
          const rows = orderListRows(source, delivery, { scenario, placed: placedOthers });
          const isExtra = rows.some((r) => r.placed > 0);
          const ordered = (m.orderedQuantities ?? null) as Record<string, number> | null;
          const warnings = momentWarnings(m, settings);
          return (
            <div key={m.id} className="flex flex-col gap-3 rounded-xl border p-3 sm:p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">
                    {when(m.scheduledAt)} · levering {label(delivery)}
                  </p>
                  <p className="text-sm">
                    <span
                      className={`mr-2 rounded px-1.5 py-0.5 text-xs ${m.isFinal ? "bg-primary text-primary-foreground" : "bg-muted"}`}
                    >
                      {m.isFinal ? "Definitief" : "Voorlopig"}
                    </span>
                    {m.orderedAt ? (
                      <span className="text-primary">
                        ✓ Besteld {when(m.orderedAt)}
                        {m.orderedBy ? ` door ${m.orderedBy}` : ""}
                      </span>
                    ) : m.scheduledAt > new Date() ? (
                      <Countdown at={m.scheduledAt.toISOString()} />
                    ) : momentSnap ? (
                      <span>momentopname vastgelegd ({timeOnly(momentSnap.asOf)})</span>
                    ) : (
                      <span>tijdstip verstreken</span>
                    )}
                  </p>
                  {m.note && <p className="mt-1 text-sm text-muted-foreground">{m.note}</p>}
                </div>
              </div>
              {warnings.map((w) => (
                <p
                  key={w}
                  className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-950 dark:bg-amber-950/40 dark:text-amber-100"
                >
                  ⚠ {w}
                </p>
              ))}
              {!m.isFinal && <p className="text-xs text-muted-foreground">Voorlopige lijst: telt niet als besteld.</p>}
              <p className="text-xs text-muted-foreground">
                {ordered
                  ? "Zo is het besteld."
                  : momentSnap
                    ? `Advies van de momentopname van ${when(momentSnap.asOf)}; "al besteld" is de actuele stand.`
                    : "Actuele bestellijst (verandert tot het bestelmoment)."}
                {isExtra && !ordered && " Alleen het extra aantal bovenop wat al besteld is."}
              </p>
              <OrderList
                key={`${m.id}-${m.orderedAt?.toISOString() ?? "open"}`}
                title={title}
                heading={`levering ${label(delivery)}`}
                rows={rows}
                isExtra={isExtra}
                note={m.note}
                hidden={{ momentId: m.id }}
                orderAction={m.isFinal && !m.orderedAt ? markOrderedAction : undefined}
                fixedQuantities={ordered ?? undefined}
              />
              <div className="flex flex-wrap gap-2">
                {m.orderedAt && (
                  <form action={undoOrderedAction}>
                    <input type="hidden" name="momentId" value={m.id} />
                    <ConfirmSubmit message="'Besteld' ongedaan maken? Deze aantallen tellen dan niet meer als besteld.">
                      Besteld ongedaan maken
                    </ConfirmSubmit>
                  </form>
                )}
                <form action={deleteMomentAction}>
                  <input type="hidden" name="momentId" value={m.id} />
                  <ConfirmSubmit
                    message={
                      m.orderedAt
                        ? "Dit moment is al besteld. Verwijderen haalt deze aantallen uit 'al besteld'. Doorgaan?"
                        : "Bestelmoment verwijderen?"
                    }
                  >
                    Verwijderen
                  </ConfirmSubmit>
                </form>
              </div>
              <details className="text-sm">
                <summary className="cursor-pointer text-muted-foreground">Wijzigen</summary>
                <div className="mt-3">
                  <StatefulForm action={updateMomentAction} submitLabel="Opslaan">
                    <input type="hidden" name="momentId" value={m.id} />
                    <MomentFields settings={settings} moment={m} />
                  </StatefulForm>
                </div>
              </details>
            </div>
          );
        })}
        <details className="rounded-xl border border-dashed p-3 sm:p-4" open={moments.length === 0}>
          <summary className="cursor-pointer font-medium">+ Bestelmoment toevoegen</summary>
          <div className="mt-3">
            <StatefulForm action={createMomentAction} submitLabel="Toevoegen">
              <input type="hidden" name="eventId" value={event.id} />
              <MomentFields settings={settings} />
            </StatefulForm>
          </div>
        </details>
        <p className="text-xs text-muted-foreground">
          Op het ingestelde tijdstip worden de cijfers en het advies automatisch vastgelegd en verschijnt er een melding
          in de admin. Er wordt nooit iets naar de bakker verstuurd: dat doe je zelf met &quot;Kopieer als tekst&quot;
          of &quot;Printen&quot;, en daarna klik je op &quot;Besteld&quot;.
        </p>
      </Section>

      <Section title="Kraam: verkoop en uitverkocht">
        <p className="text-sm text-muted-foreground">
          De verkoop komt uit de kraam-app. Is een product op, tik dan op &quot;Uitverkocht&quot; en vul de geschatte
          vraag in (hoeveel had je verkocht als het er nog was) — daar rekent de voorspelling dan mee.
        </p>
        <div className="grid gap-4 md:grid-cols-2">
          {(["DAY1", "DAY2"] as const).map((day) => (
            <div key={day} className="flex flex-col gap-2">
              <p className="font-semibold">Kraam {label(day)}</p>
              {settings.products.map((p) => {
                const st = settings.stallStatus[p.productId]?.[day];
                const sold = state.actuals[p.productId]?.[day === "DAY1" ? "stall1" : "stall2"] ?? 0;
                return (
                  <div key={p.productId} className="flex flex-col gap-2 rounded-lg border px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <span>
                        {p.label}: <b className="tabular-nums">{sold}</b>{" "}
                        <span className="text-xs text-muted-foreground">verkocht</span>
                      </span>
                      {!st?.soldOutAt ? (
                        <form action={setStallStatusAction}>
                          <input type="hidden" name="eventId" value={event.id} />
                          <input type="hidden" name="productId" value={p.productId} />
                          <input type="hidden" name="day" value={day} />
                          <input type="hidden" name="op" value="soldout" />
                          <Button type="submit" variant="outline" className="h-10 px-4">
                            Uitverkocht
                          </Button>
                        </form>
                      ) : (
                        <form action={setStallStatusAction}>
                          <input type="hidden" name="eventId" value={event.id} />
                          <input type="hidden" name="productId" value={p.productId} />
                          <input type="hidden" name="day" value={day} />
                          <input type="hidden" name="op" value="undo" />
                          <Button type="submit" variant="ghost" className="h-9 text-xs">
                            Ongedaan maken
                          </Button>
                        </form>
                      )}
                    </div>
                    {st?.soldOutAt && (
                      <form action={setStallStatusAction} className="flex flex-wrap items-end gap-2">
                        <input type="hidden" name="eventId" value={event.id} />
                        <input type="hidden" name="productId" value={p.productId} />
                        <input type="hidden" name="day" value={day} />
                        <input type="hidden" name="op" value="estimate" />
                        <div className="flex flex-col gap-1">
                          <Label className="text-xs">Uitverkocht om</Label>
                          <Input
                            name="soldOutTime"
                            type="time"
                            defaultValue={timeOnly(st.soldOutAt)}
                            className="h-10 w-28"
                          />
                        </div>
                        <div className="flex flex-col gap-1">
                          <Label className="text-xs">Geschatte vraag (stuks)</Label>
                          <Input
                            name="estimatedDemand"
                            inputMode="numeric"
                            defaultValue={st.estimatedDemand ?? ""}
                            placeholder={String(sold)}
                            className="h-10 w-28"
                          />
                        </div>
                        <Button type="submit" className="h-10 px-4">
                          Opslaan
                        </Button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </Section>

      <HourlySection
        settings={settings}
        state={state}
        weather={weather}
        eventId={event.id}
        weatherCfg={weatherCfg}
        weatherAddress={weatherAddressText}
        pastWeather={pastWeather}
      />

      <Section title="Geschiedenis van momentopnames">
        {snapshots.length === 0 && <p className="text-sm text-muted-foreground">Nog geen momentopnames.</p>}
        {snapshots.map((s) => {
          const data = snapshotData(s);
          const m = moments.find((x) => x.id === s.momentId);
          const d2rows = orderListRows(data, "DAY2");
          const d1rows = orderListRows(data, "DAY1");
          return (
            <details key={s.id} className="rounded-lg border px-3 py-2 text-sm">
              <summary className="cursor-pointer">
                <span className="font-medium">{when(s.asOf)}</span> ·{" "}
                {s.momentId
                  ? `bestelmoment${m ? ` levering ${label(m.delivery as DeliveryKey)}` : " (verwijderd)"}`
                  : `handmatig${s.createdBy ? ` (${s.createdBy})` : ""}`}
              </summary>
              <div className="mt-2 overflow-x-auto">
                <table className="w-full min-w-[480px] text-xs">
                  <thead>
                    <tr className="border-b text-muted-foreground">
                      <th className="py-1 pr-2 text-left font-medium">Product</th>
                      <th className={th}>Lev. {d1}</th>
                      <th className={th}>Web</th>
                      <th className={th}>Kraam {d2}</th>
                      <th className={th}>Lev. {d2}</th>
                      <th className={th}>Al besteld {d2}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d2rows.map((r, i) => (
                      <tr key={r.productId} className="border-b last:border-0">
                        <td className="py-1 pr-2">{r.label}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{n0(d1rows[i].total)}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{r.web === null ? "–" : n0(r.web)}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{n0(r.stall)}</td>
                        <td className="px-2 py-1 text-right font-semibold tabular-nums">{n0(r.total)}</td>
                        <td className="px-2 py-1 text-right tabular-nums">{n0(r.placed)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="mt-1 text-xs text-muted-foreground">
                  Scenario{" "}
                  {scenarioName({ customPercent: data.settings?.customPercent ?? "0" }, data.scenario).toLowerCase()} ·
                  webshop {data.webClosed ? "gesloten" : "open"}
                </p>
              </div>
            </details>
          );
        })}
      </Section>

      <Section title="Instellingen">
        <details>
          <summary className="cursor-pointer text-sm font-medium">
            Planning, cijfers vorig jaar en ophoogfactoren
          </summary>
          <div className="mt-4">
            <SettingsForm settings={settings} eventId={event.id} />
          </div>
        </details>
        <details>
          <summary className="cursor-pointer text-sm font-medium">Referentiejaar (voor volgend jaar)</summary>
          <div className="mt-4 flex flex-col gap-4 text-sm">
            <p className="text-muted-foreground">
              Bewaar na afloop dit jaar als referentie: totalen per product en dag, verkoop per uur, het verloop van de
              webverkoop tot de sluiting, uitverkochttijden en het weer. Volgend jaar kies je hier &quot;Gebruik als
              vorig jaar&quot;; dan rekent de voorspelling met het echte verloop in plaats van een percentage.
            </p>
            <StatefulForm
              action={saveReferenceAction}
              submitLabel="Bewaar als referentie"
              className="flex flex-col gap-2"
            >
              <input type="hidden" name="eventId" value={event.id} />
              <Label htmlFor="ref-label">Naam</Label>
              <Input
                id="ref-label"
                name="label"
                defaultValue={`${event.name} ${settings.stallDays[0].date.slice(0, 4)}`}
                className="h-10 max-w-xs"
              />
            </StatefulForm>
            {references.length > 0 && (
              <ul className="flex flex-col gap-2">
                {references.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2">
                    <span className="flex-1">
                      {r.label} <span className="text-xs text-muted-foreground">({when(r.createdAt)})</span>
                    </span>
                    <form action={applyReferenceAction}>
                      <input type="hidden" name="eventId" value={event.id} />
                      <input type="hidden" name="referenceId" value={r.id} />
                      <ConfirmSubmit message="De cijfers 'vorig jaar' en het verloop van de webverkoop overnemen uit deze referentie?">
                        Gebruik als vorig jaar
                      </ConfirmSubmit>
                    </form>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </details>
        {actor.role === "ADMIN" && (
          <details>
            <summary className="cursor-pointer text-sm font-medium">Wie mag deze pagina gebruiken?</summary>
            <form action={saveForecastRolesAction} className="mt-4 flex flex-col gap-2 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked disabled /> Beheerder (altijd)
              </label>
              {(
                [
                  ["FINANCE", "Financiën"],
                  ["EDITOR", "Redacteur"],
                  ["DOOR_STAFF", "Deur/kraam"],
                ] as const
              ).map(([role, name]) => (
                <label key={role} className="flex items-center gap-2">
                  <input type="checkbox" name="roles" value={role} defaultChecked={roles.includes(role)} /> {name}
                </label>
              ))}
              <div>
                <Button type="submit" className="h-10 px-4">
                  Opslaan
                </Button>
              </div>
            </form>
          </details>
        )}
      </Section>
    </div>
  );
}

function MomentFields({
  settings,
  moment,
}: {
  settings: ForecastSettings;
  moment?: { scheduledAt: Date; delivery: string; isFinal: boolean; note: string };
}) {
  const id = moment ? `m-${moment.scheduledAt.getTime()}` : "m-new";
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-at`}>Datum en tijd</Label>
        <Input
          id={`${id}-at`}
          name="scheduledAt"
          type="datetime-local"
          required
          defaultValue={moment ? toAmsterdamDatetimeLocalValue(moment.scheduledAt) : ""}
          className="h-10"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-del`}>Voor levering</Label>
        <select
          id={`${id}-del`}
          name="delivery"
          defaultValue={moment?.delivery ?? "DAY2"}
          className="h-10 rounded-md border bg-background px-2 text-sm"
        >
          <option value="DAY1">{deliveryLabel(settings, "DAY1")} (kraamvoorraad)</option>
          <option value="DAY2">{deliveryLabel(settings, "DAY2")} (web + kraamvoorraad)</option>
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-final`}>Soort</Label>
        <select
          id={`${id}-final`}
          name="isFinal"
          defaultValue={moment?.isFinal ? "true" : "false"}
          className="h-10 rounded-md border bg-background px-2 text-sm"
        >
          <option value="false">Voorlopig (telt niet als besteld)</option>
          <option value="true">Definitief</option>
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-note`}>Notitie</Label>
        <Input id={`${id}-note`} name="note" defaultValue={moment?.note ?? ""} className="h-10" />
      </div>
    </div>
  );
}

function SettingsForm({ settings, eventId }: { settings: ForecastSettings; eventId: string }) {
  const local = (iso: string) => toAmsterdamDatetimeLocalValue(new Date(iso));
  const d1 = deliveryLabel(settings, "DAY1");
  const d2 = deliveryLabel(settings, "DAY2");
  const num = "h-9 w-20 text-right tabular-nums";
  return (
    <StatefulForm
      action={saveForecastSettingsAction}
      submitLabel="Instellingen opslaan"
      className="flex flex-col gap-5"
    >
      <input type="hidden" name="eventId" value={eventId} />
      <div className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ["webCloseAt", "Webshop sluit", settings.webCloseAt],
            ["day1CloseAt", `Kraamdag 1 sluit`, settings.stallDays[0].closeAt],
            ["day2CloseAt", `Kraamdag 2 sluit`, settings.stallDays[1].closeAt],
          ] as const
        ).map(([name, text, value]) => (
          <div key={name} className="flex flex-col gap-1">
            <Label htmlFor={name}>{text}</Label>
            <Input id={name} name={name} type="datetime-local" defaultValue={local(value)} className="h-10" />
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor="alreadyInPercent">&quot;% al binnen&quot; van de webverkoop (algemeen)</Label>
          <Input
            id="alreadyInPercent"
            name="alreadyInPercent"
            inputMode="decimal"
            defaultValue={settings.alreadyInPercent.replace(".", ",")}
            placeholder="leeg = onbekend"
            className="h-10 w-40"
          />
          <p className="text-xs text-muted-foreground">
            Welk deel van de uiteindelijke webverkoop er nu al binnen is, volgens jouw inschatting. Leeg = de huidige
            stand geldt als ondergrens.
            {settings.webCurve.length > 0 && ` Er is een verloop van "${settings.webCurveSource}"; dat gaat voor.`}
          </p>
          {settings.webCurve.length > 0 && (
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" name="clearCurve" /> Verloop van &quot;{settings.webCurveSource}&quot; niet meer
              gebruiken
            </label>
          )}
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            name="carryOverLeftover"
            defaultChecked={settings.carryOverLeftover}
            className="mt-1"
          />
          <span>
            Restant {d1} verkopen op {d2}
            <span className="block text-xs text-muted-foreground">
              Het restant gaat dan alleen van de kraamvoorraad {d2} af, nooit van de webbestellingen.
            </span>
          </span>
        </label>
        <div className="flex flex-col gap-1 sm:col-span-2">
          <Label htmlFor="stallBasis">Kraamvoorspelling</Label>
          <select
            id="stallBasis"
            name="stallBasis"
            defaultValue={settings.stallBasis}
            className="h-10 max-w-xl rounded-md border bg-background px-2 text-sm"
          >
            <option value="lastYear">Los van de webverkoop: kraam vorig jaar × factor</option>
            <option value="web">Meegroeien met de webverkoop (verhoudingen vorig jaar)</option>
          </select>
          <p className="text-xs text-muted-foreground">
            &quot;Los van de webverkoop&quot;: kraam {d1} = kraam vorig jaar × factor; kraam {d2} volgt kraam {d1} (na
            sluiting de werkelijke verkoop). Handig als de webverkoop door een campagne veel harder groeit dan het
            kraambezoek op straat.
          </p>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-sm">
          <thead>
            <tr className="border-b text-xs text-muted-foreground">
              <th className="py-1.5 pr-1 text-left font-medium">Product (korte naam)</th>
              <th className="px-1 text-right font-medium">Web vorig jaar</th>
              <th className="px-1 text-right font-medium">Kraam {d1} v.j.</th>
              <th className="px-1 text-right font-medium">Kraam {d2} v.j.</th>
              <th className="px-1 text-right font-medium">Factor {d1}</th>
              {FIXED_SCENARIOS.map((s) => (
                <th key={s.key} className="px-1 text-right font-medium">
                  {d2} {s.label.toLowerCase()}
                </th>
              ))}
              <th className="px-1 text-right font-medium">Verpakking</th>
              <th className="px-1 text-right font-medium">% al binnen</th>
            </tr>
          </thead>
          <tbody>
            {settings.products.map((p) => (
              <tr key={p.productId} className="border-b last:border-0">
                <td className="py-2 pr-1">
                  <Input name={`label_${p.productId}`} defaultValue={p.label} className="h-9 w-28" />
                </td>
                <td className="px-1">
                  <Input name={`prevWeb_${p.productId}`} inputMode="numeric" defaultValue={p.prevWeb} className={num} />
                </td>
                <td className="px-1">
                  <Input
                    name={`prevStall1_${p.productId}`}
                    inputMode="numeric"
                    defaultValue={p.prevStall1}
                    className={num}
                  />
                </td>
                <td className="px-1">
                  <Input
                    name={`prevStall2_${p.productId}`}
                    inputMode="numeric"
                    defaultValue={p.prevStall2}
                    className={num}
                  />
                </td>
                <td className="px-1">
                  <Input
                    name={`factor1_${p.productId}`}
                    inputMode="decimal"
                    defaultValue={p.factor1.replace(".", ",")}
                    className={num}
                  />
                </td>
                {FIXED_SCENARIOS.map((s) => (
                  <td key={s.key} className="px-1">
                    <Input
                      name={`factor2${s.key}_${p.productId}`}
                      inputMode="decimal"
                      defaultValue={p.factor2[s.key].replace(".", ",")}
                      className={num}
                    />
                  </td>
                ))}
                <td className="px-1">
                  <Input
                    name={`packSize_${p.productId}`}
                    inputMode="numeric"
                    defaultValue={p.packSize}
                    className={num}
                  />
                </td>
                <td className="px-1">
                  <Input
                    name={`alreadyIn_${p.productId}`}
                    inputMode="decimal"
                    defaultValue={p.alreadyInPercent.replace(".", ",")}
                    placeholder="alg."
                    className={num}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">
        Vorig jaar waren we op {d2} om 13:00 uitverkocht in plaats van om 16:00; daarom ligt de factor voor {d2} hoger
        (standaard 1,20 / 1,40 / 1,60). De verhoudingen worden uit de cijfers van vorig jaar berekend.
      </p>
    </StatefulForm>
  );
}

const PRECIP = [
  ["", "–"],
  ["DROOG", "Droog"],
  ["MOTREGEN", "Motregen"],
  ["BUIEN", "Buien"],
  ["REGEN", "Regen"],
  ["SNEEUW", "Sneeuw"],
] as const;

function HourlySection({
  settings,
  state,
  weather,
  eventId,
  weatherCfg,
  weatherAddress,
  pastWeather,
}: {
  settings: ForecastSettings;
  state: Awaited<ReturnType<typeof loadForecastState>>;
  weather: {
    hourStart: Date;
    temperatureC: number | null;
    precipitation: string | null;
    windBft: number | null;
    precipitationMm: number | null;
    sunshineMin: number | null;
    source: string | null;
    note: string;
  }[];
  eventId: string;
  weatherCfg: WeatherConfig;
  weatherAddress: string | null;
  pastWeather: { year: number; days: PastWeatherDay[] }[];
}) {
  const buckets = hourlySales(state.orders, state.sales);
  const labels = new Map(settings.products.map((p) => [p.productId, p.label]));
  const stallDates = settings.stallDays.map((d) => d.date);
  const dates = [...new Set([...buckets.map((b) => b.date), ...stallDates])].sort().reverse();
  const weatherByKey = new Map(weather.map((w) => [toAmsterdamDatetimeLocalValue(w.hourStart).slice(0, 13), w]));
  const total = (rec: Record<string, number>) =>
    Object.entries(rec).reduce((a, [id, q]) => a + (labels.has(id) ? q : 0), 0);
  const perProduct = (rec: Record<string, number>) =>
    settings.products
      .filter((p) => rec[p.productId])
      .map((p) => `${p.label} ${rec[p.productId]}`)
      .join(" · ");
  const dayName = (date: string) =>
    new Date(`${date}T12:00:00Z`).toLocaleDateString("nl-NL", {
      timeZone: TZ,
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
    });

  return (
    <Section title="Verkoop per uur (en weer)">
      <p className="text-sm text-muted-foreground">
        Per uur hoeveel stuks er online en in de kraam verkocht zijn, om volgend jaar de pieken te zien aankomen. Het
        weer op de kraamdagen wordt automatisch ingevuld met de gemeten waarden van het KNMI (geen voorspelling); je
        kunt het per uur aanpassen of een notitie toevoegen. Alles wordt bewaard bij het referentiejaar.
      </p>
      <WeatherSourceBlock eventId={eventId} cfg={weatherCfg} address={weatherAddress} />
      {dates.map((date) => {
        const isStall = stallDates.includes(date);
        const dayBuckets = buckets.filter((b) => b.date === date);
        const hours = isStall
          ? [...new Set([...Array.from({ length: 10 }, (_, i) => 8 + i), ...dayBuckets.map((b) => b.hour)])].sort(
              (a, b) => a - b,
            )
          : dayBuckets.map((b) => b.hour);
        const rows = hours.map((hour) => {
          const b = dayBuckets.find((x) => x.hour === hour);
          return { hour, web: b ? total(b.web) : 0, stall: b ? total(b.stall) : 0, b };
        });
        const max = Math.max(1, ...rows.map((r) => r.web + r.stall));
        const dayWeb = rows.reduce((a, r) => a + r.web, 0);
        const dayStall = rows.reduce((a, r) => a + r.stall, 0);
        const table = (
          <div className="overflow-x-auto">
            <table className={`w-full text-xs ${isStall ? "min-w-[860px]" : "min-w-[420px]"}`}>
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th className="py-1 pr-2 text-left font-medium">Uur</th>
                  <th className="px-2 text-right font-medium">Web</th>
                  <th className="px-2 text-right font-medium">Kraam</th>
                  <th className="px-2 text-left font-medium">Verloop</th>
                  {isStall && (
                    <>
                      <th className="px-1 text-left font-medium">°C</th>
                      <th className="px-1 text-left font-medium">Neerslag</th>
                      <th className="px-1 text-left font-medium">Wind (Bft)</th>
                      <th className="px-1 text-right font-medium">mm</th>
                      <th className="px-1 text-right font-medium">Zon</th>
                      <th className="px-1 text-left font-medium">Notitie</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const w = weatherByKey.get(`${date}T${String(r.hour).padStart(2, "0")}`);
                  return (
                    <tr key={r.hour} className="border-b last:border-0">
                      <td className="py-1 pr-2 tabular-nums">{String(r.hour).padStart(2, "0")}:00</td>
                      <td className="px-2 text-right tabular-nums">{r.web || ""}</td>
                      <td className="px-2 text-right tabular-nums">{r.stall || ""}</td>
                      <td
                        className="px-2"
                        title={r.b ? `web: ${perProduct(r.b.web)} | kraam: ${perProduct(r.b.stall)}` : ""}
                      >
                        <div className="flex h-3 w-40 items-center">
                          <div
                            className="h-2.5 rounded-sm bg-primary"
                            style={{
                              width: `${((r.web + r.stall) / max) * 100}%`,
                              minWidth: r.web + r.stall > 0 ? 2 : 0,
                            }}
                          />
                        </div>
                      </td>
                      {isStall && (
                        <>
                          <td className="px-1 py-1">
                            <Input
                              name={`temp_${r.hour}`}
                              inputMode="decimal"
                              defaultValue={w?.temperatureC ?? ""}
                              className="h-8 w-16"
                            />
                          </td>
                          <td className="px-1">
                            <select
                              name={`precip_${r.hour}`}
                              defaultValue={w?.precipitation ?? ""}
                              className="h-8 rounded-md border bg-background px-1 text-xs"
                            >
                              {PRECIP.map(([v, t]) => (
                                <option key={v} value={v}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-1">
                            <Input
                              name={`wind_${r.hour}`}
                              inputMode="numeric"
                              defaultValue={w?.windBft ?? ""}
                              className="h-8 w-14"
                            />
                          </td>
                          <td
                            className="px-1 text-right tabular-nums text-muted-foreground"
                            title={w?.source ?? "handmatig"}
                          >
                            {w?.precipitationMm === null || w?.precipitationMm === undefined
                              ? ""
                              : w.precipitationMm.toLocaleString("nl-NL")}
                          </td>
                          <td className="px-1 text-right tabular-nums text-muted-foreground">
                            {w?.sunshineMin === null || w?.sunshineMin === undefined ? "" : `${w.sunshineMin}′`}
                          </td>
                          <td className="px-1">
                            <Input name={`note_${r.hour}`} defaultValue={w?.note ?? ""} className="h-8 w-40" />
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
        const summary = (
          <>
            <span className="font-medium">{dayName(date)}</span>
            {isStall && <span className="ml-1 text-xs">(kraamdag)</span>}{" "}
            <span className="text-xs text-muted-foreground">
              web {dayWeb} · kraam {dayStall}
            </span>
          </>
        );
        return (
          <details key={date} open={isStall} className="rounded-lg border px-3 py-2 text-sm">
            <summary className="cursor-pointer">{summary}</summary>
            <div className="mt-2">
              {isStall ? (
                <StatefulForm action={saveWeatherAction} submitLabel="Weer opslaan" submitClassName="h-9 px-4">
                  <input type="hidden" name="eventId" value={eventId} />
                  <input type="hidden" name="date" value={date} />
                  <input type="hidden" name="hours" value={hours.join(",")} />
                  {table}
                </StatefulForm>
              ) : (
                table
              )}
            </div>
          </details>
        );
      })}
      <PastWeatherBlock past={pastWeather} />
    </Section>
  );
}

function WeatherSourceBlock({
  eventId,
  cfg,
  address,
}: {
  eventId: string;
  cfg: WeatherConfig;
  address: string | null;
}) {
  const station = cfg.stations?.[0];
  return (
    <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3 text-sm">
      <div>
        <span className="font-medium">Weer: </span>
        {cfg.location ? (
          <>
            {cfg.location.label}
            {station && (
              <>
                {" "}
                → KNMI-station {station.name} ({station.distanceKm.toLocaleString("nl-NL")} km)
              </>
            )}
          </>
        ) : (
          <>{address ?? "geen adres gevonden"}</>
        )}
        <span className="block text-xs text-muted-foreground">
          {cfg.address ? "Zelf ingevuld adres." : 'Adres van de website (blok "Waar en wanneer").'} Metingen komen
          ongeveer twee dagen na een kraamdag beschikbaar en worden dan vanzelf ingevuld.
          {cfg.message && (
            <>
              {" "}
              Laatste controle{cfg.checkedAt ? ` ${when(cfg.checkedAt)}` : ""}: {cfg.message}
            </>
          )}
        </span>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <StatefulForm action={fetchWeatherAction} submitLabel="Weer nu ophalen" submitClassName="h-9 px-4">
          <input type="hidden" name="eventId" value={eventId} />
        </StatefulForm>
        <details className="text-xs">
          <summary className="cursor-pointer text-muted-foreground">Ander adres gebruiken</summary>
          <StatefulForm action={saveWeatherAddressAction} submitLabel="Adres opslaan" submitClassName="h-9 px-4">
            <input type="hidden" name="eventId" value={eventId} />
            <div className="mt-2 flex flex-col gap-1">
              <Label htmlFor="weatherAddress">Adres van de verkooplocatie (leeg = adres van de website)</Label>
              <Input
                id="weatherAddress"
                name="weatherAddress"
                defaultValue={cfg.address ?? ""}
                placeholder={address ?? "Straat huisnummer, postcode plaats"}
                className="w-80"
              />
            </div>
          </StatefulForm>
        </details>
      </div>
    </div>
  );
}

const PRECIP_LABEL: Record<string, string> = {
  DROOG: "droog",
  MOTREGEN: "motregen",
  BUIEN: "buien",
  REGEN: "regen",
  SNEEUW: "sneeuw",
};

function PastWeatherBlock({ past }: { past: { year: number; days: PastWeatherDay[] }[] }) {
  if (past.length === 0) return null;
  return (
    <details className="rounded-lg border px-3 py-2 text-sm">
      <summary className="cursor-pointer">
        <span className="font-medium">Weer op dezelfde dagen in eerdere jaren</span>{" "}
        <span className="text-xs text-muted-foreground">(KNMI, gemeten)</span>
      </summary>
      <div className="mt-2 flex flex-col gap-3">
        {past.map(({ year, days }) => (
          <div key={year} className="flex flex-col gap-2">
            {days.map((d) => {
              const [, m, dd] = d.date.split("-");
              const sum = (k: "precipitationMm" | "sunshineMin") => d.hours.reduce((a, h) => a + (h[k] ?? 0), 0);
              const temps = d.hours.map((h) => h.temperatureC).filter((t): t is number => t !== null);
              return (
                <div key={d.date} className="overflow-x-auto">
                  <div className="text-xs font-medium">
                    {dd}-{m}-{year}
                    {d.hours.length > 0 && (
                      <span className="ml-2 font-normal text-muted-foreground">
                        {Math.min(...temps).toLocaleString("nl-NL")}–{Math.max(...temps).toLocaleString("nl-NL")} °C ·{" "}
                        {Math.round(sum("precipitationMm") * 10) / 10 === 0
                          ? "droog"
                          : `${(Math.round(sum("precipitationMm") * 10) / 10).toLocaleString("nl-NL")} mm`}{" "}
                        · {(Math.round(sum("sunshineMin") / 6) / 10).toLocaleString("nl-NL")} uur zon ·{" "}
                        {d.hours[0]?.source}
                      </span>
                    )}
                  </div>
                  {d.hours.length === 0 ? (
                    <p className="text-xs text-muted-foreground">Geen metingen gevonden.</p>
                  ) : (
                    <table className="mt-1 min-w-[640px] text-xs tabular-nums">
                      <tbody>
                        <tr className="text-muted-foreground">
                          <td className="pr-2">Uur</td>
                          {d.hours.map((h) => (
                            <td key={h.hour} className="px-1 text-right">
                              {String(h.hour).padStart(2, "0")}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="pr-2 text-muted-foreground">°C</td>
                          {d.hours.map((h) => (
                            <td key={h.hour} className="px-1 text-right">
                              {h.temperatureC?.toLocaleString("nl-NL") ?? ""}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="pr-2 text-muted-foreground">Neerslag</td>
                          {d.hours.map((h) => (
                            <td
                              key={h.hour}
                              className="px-1 text-right"
                              title={h.precipitation ? PRECIP_LABEL[h.precipitation] : ""}
                            >
                              {h.precipitationMm ? h.precipitationMm.toLocaleString("nl-NL") : "–"}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="pr-2 text-muted-foreground">Wind (Bft)</td>
                          {d.hours.map((h) => (
                            <td key={h.hour} className="px-1 text-right">
                              {h.windBft ?? ""}
                            </td>
                          ))}
                        </tr>
                        <tr>
                          <td className="pr-2 text-muted-foreground">Zon (min)</td>
                          {d.hours.map((h) => (
                            <td key={h.hour} className="px-1 text-right">
                              {h.sunshineMin ?? ""}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </details>
  );
}
