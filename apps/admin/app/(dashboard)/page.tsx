import {
  compareStallDay,
  compareWebUnits,
  ensureSeasonReference,
  getDashboardCostSettings,
  getEventFixedCosts,
  loadForecastSettings,
  loadPickupSlotConfig,
  loadPrintOrders,
  slotLabel,
  slotStarts,
  loadYearTimelines,
  prisma,
  transactionFeeCents,
  type AppUser,
} from "@lions/core";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@lions/ui";
import { requireStaffRole } from "@/lib/require-role";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";
import { SalesAnalysis, type AnalysisRow } from "./sales-analysis";
import { PieChart, PieChartViews } from "./pie-charts";
import { foldSlices, foldSlicesLike } from "./pie-data";
import { YearChart } from "./year-chart";

function StatTile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-2xl bg-primary px-4 py-3.5 text-primary-foreground">
      <p className="text-xs text-primary-foreground/80">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-primary-foreground/80">{sub}</p>}
    </div>
  );
}

const nl = (n: number) => Math.round(n).toLocaleString("nl-NL");

const euro = (cents: number) => `${cents < 0 ? "−" : ""}€${(Math.abs(cents) / 100).toFixed(2).replace(".", ",")}`;

/** Eén regel van de resultaatopbouw. */
function ResultLine({
  label,
  detail,
  cents,
  sign,
  strong,
}: {
  label: string;
  detail?: string;
  cents: number;
  sign?: "+" | "−";
  strong?: boolean;
}) {
  return (
    <TableRow className={strong ? "bg-muted/50" : undefined}>
      <TableCell className={strong ? "font-semibold" : undefined}>
        {label}
        {detail && <span className="ml-2 text-xs text-muted-foreground">{detail}</span>}
      </TableCell>
      <TableCell className={`text-right tabular-nums ${strong ? "font-semibold" : ""}`}>
        {sign ? `${sign} ` : ""}
        {euro(cents)}
      </TableCell>
    </TableRow>
  );
}

/** Het dashboard past zich aan het soort evenement aan: een evenement met tickets (het feest) toont
 * tickets, capaciteit, check-ins en "feestartikelen"; een productverkoop zonder tickets (de
 * oliebollen) toont bestellingen, verkochte stuks en per product wat er verkocht is en nog op
 * voorraad ligt — handig om te weten hoeveel er gebakken moet worden. */
async function SalesDashboard({ actor, eventIdParam }: { actor: AppUser; eventIdParam?: string }) {
  const { events, selected: event } = await getSelectedEvent(actor, eventIdParam);
  if (!event) {
    return <p className="text-sm text-muted-foreground">Er is geen actief evenement.</p>;
  }

  // isVisible: true op elke order-gebaseerde query: "op inactief zetten" (Order.isVisible)
  // verbergt een bestelling uit deze cijfers, ook al blijft de onderliggende voorraad
  // (Product.reservedStock/soldStock, en dus capaciteit/voorraad hieronder) bewust
  // ongemoeid — dat is een apart, expliciet besloten gedrag (zie setOrderVisibility,
  // packages/core/checkout/set-order-visibility.ts): inactief is puur zichtbaarheid, geen
  // annulering.
  const [
    paidAgg,
    failedCount,
    products,
    soldTicketCount,
    checkedInCount,
    paidItems,
    paidOrderTotals,
    costSettings,
    fixedCostsCents,
    deliveryCount,
    deliveredCount,
    printOrders,
    slotConfig,
  ] = await Promise.all([
    prisma.order.aggregate({
      where: { eventId: event.id, status: "PAID", isVisible: true },
      _count: true,
      _sum: { totalCents: true },
    }),
    prisma.order.count({
      where: { eventId: event.id, status: { in: ["FAILED", "CANCELLED", "EXPIRED"] }, isVisible: true },
    }),
    prisma.product.findMany({ where: { eventId: event.id }, orderBy: [{ kind: "asc" }, { name: "asc" }] }),
    prisma.ticket.count({
      where: { order: { eventId: event.id, isVisible: true }, status: { not: "CANCELLED" } },
    }),
    prisma.ticket.count({ where: { order: { eventId: event.id, isVisible: true }, status: "CHECKED_IN" } }),
    // Aantal en omzet per product: omzet per regel = quantity * unitPriceCents (staffel- en
    // combiprijzen zitten al in unitPriceCents), dat kan Prisma's aggregate() niet, dus zelf optellen.
    prisma.orderItem.findMany({
      where: { order: { eventId: event.id, status: "PAID", isVisible: true } },
      select: { productId: true, quantity: true, unitPriceCents: true, order: { select: { createdAt: true } } },
    }),
    // Per betaalde bestelling het bedrag, voor de Mollie-transactiekosten.
    prisma.order.findMany({
      where: { eventId: event.id, status: "PAID", isVisible: true, totalCents: { gt: 0 } },
      select: { totalCents: true },
    }),
    getDashboardCostSettings(actor.organizationId),
    getEventFixedCosts(actor.organizationId, event.id),
    // Aangevraagde bezorgingen: betaalde bestellingen met "bezorgen"; pickedUpAt = bezorgd.
    prisma.order.count({ where: { eventId: event.id, status: "PAID", isVisible: true, isDelivery: true } }),
    prisma.order.count({
      where: { eventId: event.id, status: "PAID", isVisible: true, isDelivery: true, pickedUpAt: { not: null } },
    }),
    // Dozen: dezelfde indeling als pakbonnen en etiketten (admin → Afdrukken).
    loadPrintOrders(event, { filter: "all", includeDone: true }),
    loadPickupSlotConfig(event),
  ]);
  // Tijdslots afhalen (admin → Tijdslots): bezetting en het eerste slot met nog plek.
  const slotTile = (() => {
    const slots = slotConfig.enabled ? slotStarts(slotConfig) : [];
    if (slots.length === 0) return null;
    const count = new Map<number, number>();
    for (const o of printOrders) {
      if (o.slotStart) count.set(o.slotStart.getTime(), (count.get(o.slotStart.getTime()) ?? 0) + 1);
    }
    const used = [...count.values()].reduce((a, n) => a + n, 0);
    const firstFree = slots.find((s) => (count.get(s.getTime()) ?? 0) < slotConfig.capacity);
    return {
      value: `${used} / ${slots.length * slotConfig.capacity}`,
      sub: firstFree ? `eerste slot met plek: ${slotLabel(firstFree, slotConfig.minutes)}` : "alle slots vol",
    };
  })();
  const boxes = { total: 0, delivery: 0, pickup: 0, open: 0, bags: 0 };
  for (const o of printOrders) {
    boxes.bags += o.boxes.filter((b) => b.kind === "bag").length;
    const n = o.boxes.filter((b) => b.kind === "box").length;
    boxes.total += n;
    if (o.isDelivery) boxes.delivery += n;
    else boxes.pickup += n;
    if (!o.doneAt) boxes.open += n;
  }

  // Kraamverkoop (scanner-app → Kraamverkoop): apart van de online bestellingen; ongedaan gemaakte
  // (voidedAt) en inactieve (admin → Kraamverkopen) verkopen tellen niet mee.
  const stallSales = await prisma.stallSale.findMany({
    where: { eventId: event.id, voidedAt: null, isVisible: true },
    select: {
      paymentMethod: true,
      totalCents: true,
      soldAt: true,
      staffName: true,
      items: { select: { productId: true, quantity: true, lineCents: true } },
    },
  });
  // Jaarvergelijking (alleen productverkoop): dit jaar live, eerdere jaren uit de referenties. Na afloop van de
  // kraamdagen wordt dit jaar automatisch als referentie bewaard (voor de vergelijking van volgend jaar).
  const hasTicketProducts = products.some((p) => p.kind === "TICKET");
  let years: Awaited<ReturnType<typeof loadYearTimelines>> | null = null;
  let forecastSettings: Awaited<ReturnType<typeof loadForecastSettings>> | null = null;
  if (!hasTicketProducts) {
    await ensureSeasonReference(event).catch(() => null);
    [years, forecastSettings] = await Promise.all([
      loadYearTimelines(event).catch(() => null),
      loadForecastSettings(event).catch(() => null),
    ]);
  }
  const chartEndAt = forecastSettings?.stallDays[1].closeAt ?? null;
  const now = new Date();
  const lastYear = years?.previous.find((t) => t.year === years!.current.year - 1) ?? null;
  const comparison = years && lastYear ? compareWebUnits(years.current, lastYear, now) : null;
  // Kraam per dag: dagtotaal vorig jaar uit de voorspellingsinstellingen (contant + pin), verloop over de dag
  // uit de kraamomzet per uur van vorig jaar.
  const stallDayComparisons =
    years && forecastSettings
      ? forecastSettings.stallDays
          .map((day, i) => ({
            day: i + 1,
            ...compareStallDay({
              current: years!.current,
              previous: lastYear,
              date: day.date,
              lastYear: years!.current.year - 1,
              lastYearTotal: forecastSettings!.products.reduce(
                (sum, p) => sum + (i === 0 ? p.prevStall1 : p.prevStall2),
                0,
              ),
              now,
            }),
          }))
          .filter((c) => c.lastYearTotal > 0)
      : [];

  const perStall = new Map<string, { quantity: number; cents: number }>();
  for (const sale of stallSales) {
    for (const item of sale.items) {
      const row = perStall.get(item.productId) ?? { quantity: 0, cents: 0 };
      row.quantity += item.quantity;
      row.cents += item.lineCents;
      perStall.set(item.productId, row);
    }
  }
  const hasStall = stallSales.length > 0;
  const stallRevenueCents = stallSales.reduce((sum, s) => sum + s.totalCents, 0);
  const byMethod = (m: "CASH" | "CARD") => {
    const list = stallSales.filter((s) => s.paymentMethod === m);
    return { count: list.length, cents: list.reduce((sum, s) => sum + s.totalCents, 0) };
  };
  const cash = byMethod("CASH");
  const card = byMethod("CARD");
  const dayKey = (d: Date) =>
    d.toLocaleDateString("nl-NL", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Amsterdam" });
  const perDay = new Map<string, { at: number; count: number; cash: number; card: number }>();
  for (const sale of stallSales) {
    const key = dayKey(sale.soldAt);
    const row = perDay.get(key) ?? { at: sale.soldAt.getTime(), count: 0, cash: 0, card: 0 };
    row.count += 1;
    if (sale.paymentMethod === "CASH") row.cash += sale.totalCents;
    else row.card += sale.totalCents;
    row.at = Math.min(row.at, sale.soldAt.getTime());
    perDay.set(key, row);
  }

  // Ruwe data voor de uitklapbare verkoopanalyse, per datum/uur (Nederlandse tijd), kanaal, verkoper
  // en product samengeteld. Donaties tellen niet mee (geen "verkoop").
  const nameById = new Map(products.map((p) => [p.id, p.name]));
  const donationIds = new Set(products.filter((p) => p.kind === "DONATION").map((p) => p.id));
  const parts = (d: Date) => {
    const f = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Amsterdam",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(d);
    const get = (t: string) => f.find((x) => x.type === t)?.value ?? "00";
    return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) };
  };
  const analysis = new Map<string, AnalysisRow>();
  const addRow = (at: Date, channel: string, seller: string, productId: string, quantity: number, cents: number) => {
    if (donationIds.has(productId)) return;
    const { date, hour } = parts(at);
    const product = nameById.get(productId) ?? "?";
    const key = `${date}|${hour}|${channel}|${seller}|${product}`;
    const row = analysis.get(key) ?? { date, hour, channel, seller, product, quantity: 0, cents: 0 };
    row.quantity += quantity;
    row.cents += cents;
    analysis.set(key, row);
  };
  for (const item of paidItems) {
    addRow(
      item.order.createdAt,
      "Website",
      "Website",
      item.productId,
      item.quantity,
      item.quantity * item.unitPriceCents,
    );
  }
  for (const sale of stallSales) {
    for (const item of sale.items) {
      addRow(
        sale.soldAt,
        sale.paymentMethod === "CASH" ? "Kraam contant" : "Kraam kaart",
        sale.staffName,
        item.productId,
        item.quantity,
        item.lineCents,
      );
    }
  }
  // Bezorgkosten als eigen "product" in de analyse (de omzet bovenaan bevat ze al via Order.totalCents).
  const feeOrders = await prisma.order.findMany({
    where: { eventId: event.id, status: "PAID", isVisible: true, deliveryFeeCents: { gt: 0 } },
    select: { createdAt: true, deliveryFeeCents: true },
  });
  nameById.set("__delivery", "Bezorgkosten");
  for (const o of feeOrders) addRow(o.createdAt, "Website", "Website", "__delivery", 1, o.deliveryFeeCents);
  const analysisRows = [...analysis.values()];

  const perProduct = new Map<string, { quantity: number; cents: number }>();
  for (const item of paidItems) {
    const row = perProduct.get(item.productId) ?? { quantity: 0, cents: 0 };
    row.quantity += item.quantity;
    row.cents += item.quantity * item.unitPriceCents;
    perProduct.set(item.productId, row);
  }
  // withStall: ook de kraamverkoop meetellen (donaties: online + in de kraam samen).
  const totalsFor = (kind: string, withStall = false) =>
    products
      .filter((p) => p.kind === kind)
      .reduce(
        (acc, p) => {
          const row = perProduct.get(p.id);
          const stall = withStall ? perStall.get(p.id) : undefined;
          return {
            quantity: acc.quantity + (row?.quantity ?? 0) + (stall?.quantity ?? 0),
            cents: acc.cents + (row?.cents ?? 0) + (stall?.cents ?? 0),
          };
        },
        { quantity: 0, cents: 0 },
      );

  const ticketProducts = products.filter((p) => p.kind === "TICKET");
  const hasTickets = ticketProducts.length > 0;
  const hasMerch = products.some((p) => p.kind === "MERCHANDISE");
  const hasDonations = products.some((p) => p.kind === "DONATION");
  const merch = totalsFor("MERCHANDISE");
  const donations = totalsFor("DONATION", true);

  const revenueCents = paidAgg._sum.totalCents ?? 0;
  const totalRevenueCents = revenueCents + stallRevenueCents;
  const paidOrderCount = paidAgg._count;
  const totalCapacity = ticketProducts.reduce((sum, t) => sum + t.totalStock, 0);
  const remainingCapacity = ticketProducts.reduce((sum, t) => sum + (t.totalStock - t.reservedStock - t.soldStock), 0);
  const conversionDenominator = paidOrderCount + failedCount;
  const conversionRate = conversionDenominator > 0 ? Math.round((paidOrderCount / conversionDenominator) * 100) : null;

  // Bij een feest heten de overige producten "feestartikelen"; bij een productverkoop gewoon producten.
  const merchLabel = hasTickets ? "feestartikelen" : "producten";
  // Per-product-overzicht: bij een productverkoop de kern van het dashboard; bij een feest alleen
  // als er naast tickets ook iets anders verkocht wordt.
  const tableProducts = products.filter(
    (p) => p.kind !== "DONATION" && (p.isActive || perProduct.has(p.id) || perStall.has(p.id)),
  );
  const soldQty = (id: string) => (perProduct.get(id)?.quantity ?? 0) + (perStall.get(id)?.quantity ?? 0);
  const soldCents = (id: string) => (perProduct.get(id)?.cents ?? 0) + (perStall.get(id)?.cents ?? 0);

  // Inkoopwaarde = verkochte stuks × de (huidige) kostprijs per product; resultaat = omzet − inkoop.
  // Alleen tonen zodra er voor minstens één product een kostprijs is ingevuld. Donaties hebben geen
  // inkoop. Verkochte producten zonder kostprijs tellen niet mee en worden apart genoemd.
  const costFor = (p: (typeof products)[number]) =>
    p.costPriceCents === null ? null : soldQty(p.id) * p.costPriceCents;
  const showCost = products.some((p) => p.kind !== "DONATION" && p.costPriceCents !== null);
  const costCents = products.reduce((sum, p) => sum + (p.kind === "DONATION" ? 0 : (costFor(p) ?? 0)), 0);
  // Marge: alleen over de verkoop (online + kraam, incl. bezorgkosten), zonder donaties.
  const productRevenueCents = totalRevenueCents - donations.cents;
  const marginCents = productRevenueCents - costCents;
  const marginPercent = productRevenueCents > 0 ? Math.round((marginCents / productRevenueCents) * 1000) / 10 : null;
  // Mollie-transactiekosten: per betaalde online bestelling en per kaartbetaling in de kraam (contant kost niets).
  const onlineFeeCents = paidOrderTotals.reduce(
    (sum, o) => sum + transactionFeeCents(costSettings.online, o.totalCents),
    0,
  );
  const cardSales = stallSales.filter((s) => s.paymentMethod === "CARD");
  const stallFeeCents = cardSales.reduce(
    (sum, s) => sum + transactionFeeCents(costSettings.stallCard, s.totalCents),
    0,
  );
  const feesConfigured =
    costSettings.online.fixedCents + costSettings.online.percentBasisPoints > 0 ||
    costSettings.stallCard.fixedCents + costSettings.stallCard.percentBasisPoints > 0;
  // Resultaat: marge − transactiekosten − vaste kosten + donaties.
  const resultCents = marginCents - onlineFeeCents - stallFeeCents - fixedCostsCents + donations.cents;
  const showResult = showCost || feesConfigured || fixedCostsCents > 0;
  // Cirkel "verkochte producten": stuks per product (online + kraam), zonder donaties en bezorgkosten.
  const pieProducts = foldSlices(
    products
      .filter((p) => p.kind !== "DONATION")
      .map((p) => ({ label: p.name, value: soldQty(p.id), display: `${soldQty(p.id)} st.` })),
    (v) => `${v} st.`,
  );
  const pieProductsTotal = pieProducts.reduce((sum, s) => sum + s.value, 0);
  // Zelfde cirkel per verkoopkanaal: online (webshop) of kraam.
  const pieUnits = (v: number) => `${v} st.`;
  const qtyBy = (source: Map<string, { quantity: number }>) =>
    new Map(
      products
        .filter((p) => p.kind !== "DONATION" && (source.get(p.id)?.quantity ?? 0) > 0)
        .map((p) => [p.name, source.get(p.id)!.quantity] as const),
    );
  const pieProductsOnline = foldSlicesLike(pieProducts, qtyBy(perProduct), pieUnits);
  const pieProductsStall = foldSlicesLike(pieProducts, qtyBy(perStall), pieUnits);
  const sumSlices = (slices: { value: number }[]) => String(slices.reduce((sum, s) => sum + s.value, 0));
  const soldWithoutCost = products.filter(
    (p) => p.kind !== "DONATION" && p.costPriceCents === null && (perProduct.has(p.id) || perStall.has(p.id)),
  );

  return (
    <div className="flex flex-col gap-4">
      <EventTabs events={events} selectedId={event.id} basePath="/" />
      <p className="text-sm text-muted-foreground">Event: {event.name}</p>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <StatTile label={hasStall ? "Omzet totaal" : "Omzet"} value={euro(totalRevenueCents)} />
        {hasStall && (
          <>
            <StatTile label="Online omzet" value={euro(revenueCents)} />
            <StatTile label="Kraamomzet" value={euro(stallRevenueCents)} />
          </>
        )}
        {showCost && (
          <>
            <StatTile label="Inkoopwaarde" value={euro(costCents)} />
            <StatTile
              label="Marge (zonder donaties)"
              value={`${euro(marginCents)}${marginPercent === null ? "" : ` · ${String(marginPercent).replace(".", ",")}%`}`}
            />
          </>
        )}
        {showResult && <StatTile label="Resultaat" value={euro(resultCents)} />}
        {hasTickets ? (
          <>
            <StatTile label="Verkochte tickets" value={String(soldTicketCount)} />
            <StatTile label="Resterende capaciteit" value={`${remainingCapacity} / ${totalCapacity}`} />
            <StatTile label="Ingecheckt" value={String(checkedInCount)} />
          </>
        ) : (
          <>
            <StatTile label="Betaalde bestellingen" value={String(paidOrderCount)} />
            <StatTile label="Verkochte producten" value={String(merch.quantity)} />
            <StatTile
              label="Gemiddeld per bestelling"
              value={paidOrderCount > 0 ? euro(Math.round(revenueCents / paidOrderCount)) : "—"}
            />
            {slotTile && <StatTile label="Tijdslots afhalen (bezet)" value={slotTile.value} sub={slotTile.sub} />}
            {boxes.total + boxes.bags > 0 && (
              <StatTile
                label={`Benodigd aantal dozen${boxes.bags > 0 ? ` (+ ${nl(boxes.bags)} ${boxes.bags === 1 ? "zak" : "zakken"})` : ""}`}
                value={nl(boxes.total)}
                sub={`${nl(boxes.pickup)} afhalen · ${nl(boxes.delivery)} bezorgen${
                  boxes.open < boxes.total ? ` · nog ${nl(boxes.open)} open` : ""
                }`}
              />
            )}
          </>
        )}
        {comparison && (
          <StatTile
            label={`Online verkocht t.o.v. ${comparison.lastYear} (zelfde moment)`}
            value={(() => {
              const diff = comparison.nowUnits - comparison.lastYearUnitsThen;
              return diff === 0
                ? "evenveel stuks"
                : `${diff > 0 ? "+" : "−"}${nl(Math.abs(diff))} stuks ${diff > 0 ? "meer" : "minder"}`;
            })()}
            sub={`Nu ${nl(comparison.nowUnits)} · ${comparison.lastYear} op dit moment ${
              comparison.estimated ? "±" : ""
            }${nl(comparison.lastYearUnitsThen)}${
              comparison.ratio === null
                ? ""
                : ` · ${comparison.ratio.toLocaleString("nl-NL", { maximumFractionDigits: 1 })}× zo veel`
            }`}
          />
        )}
        {comparison && comparison.lastYearTotal > 0 && (
          <StatTile
            label={`Online nu al binnen t.o.v. totaal ${comparison.lastYear}`}
            value={`${Math.round((comparison.nowUnits / comparison.lastYearTotal) * 100).toLocaleString("nl-NL")}%`}
            sub={`Nu ${nl(comparison.nowUnits)} van ${nl(comparison.lastYearTotal)} stuks online in ${
              comparison.lastYear
            } · ${comparison.lastYear} was op dit moment ${comparison.estimated ? "±" : ""}${Math.round(
              comparison.lastYearShareThen * 100,
            )}%`}
          />
        )}
        {stallDayComparisons.map((c) => {
          const [, m, d] = c.date.split("-");
          const label = `${Number(d)}-${Number(m)}`;
          const share = c.lastYearShareThen;
          return (
            <StatTile
              key={c.date}
              label={`Kraam ${label} al binnen t.o.v. totaal ${c.lastYear}`}
              value={`${Math.round((c.nowUnits / c.lastYearTotal) * 100).toLocaleString("nl-NL")}%`}
              sub={`Nu ${nl(c.nowUnits)} van ${nl(c.lastYearTotal)} stuks op ${label}-${c.lastYear}${
                !c.started
                  ? " · kraamdag nog niet begonnen"
                  : share === null
                    ? ""
                    : ` · ${c.lastYear} was op dit moment ${c.estimated ? "±" : ""}${Math.round(share * 100)}%`
              }`}
            />
          );
        })}
        <StatTile label="Conversie" value={conversionRate === null ? "—" : `${conversionRate}%`} />
        <StatTile label="Mislukte betalingen" value={String(failedCount)} />
        {event.deliveryEnabled && (
          <StatTile
            label="Bezorgingen aangevraagd"
            value={`${deliveryCount}${deliveryCount > 0 ? ` · ${deliveredCount} bezorgd` : ""}`}
          />
        )}
        {hasTickets && hasMerch && (
          <>
            <StatTile label={`Verkochte ${merchLabel}`} value={String(merch.quantity)} />
            <StatTile label={`Omzet ${merchLabel}`} value={euro(merch.cents)} />
          </>
        )}
        {hasDonations && (
          <>
            <StatTile label="Aantal donaties" value={String(donations.quantity)} />
            <StatTile label="Omzet donaties" value={euro(donations.cents)} />
          </>
        )}
      </div>
      {(pieProducts.length > 0 || !hasTickets) && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {pieProducts.length > 0 && (
            <PieChartViews
              title="Verkochte producten (stuks)"
              initial="total"
              views={[
                {
                  key: "online",
                  label: "Online",
                  slices: pieProductsOnline,
                  centerLabel: sumSlices(pieProductsOnline),
                },
                { key: "stall", label: "Kraam", slices: pieProductsStall, centerLabel: sumSlices(pieProductsStall) },
                { key: "total", label: "Totaal", slices: pieProducts, centerLabel: String(pieProductsTotal) },
              ]}
            />
          )}
          {!hasTickets && (
            <PieChart
              title="Online en kraam (omzet)"
              centerLabel={euro(totalRevenueCents)}
              slices={[
                { label: "Online", value: revenueCents, display: euro(revenueCents) },
                { label: "Kraam", value: stallRevenueCents, display: euro(stallRevenueCents) },
              ]}
            />
          )}
          {!hasTickets && (
            <PieChart
              title="Betaalmethoden (omzet)"
              centerLabel={euro(totalRevenueCents)}
              slices={[
                { label: "Online", value: revenueCents, display: euro(revenueCents) },
                { label: "Kraam contant", value: cash.cents, display: euro(cash.cents) },
                { label: "Kraam kaart", value: card.cents, display: euro(card.cents) },
              ]}
            />
          )}
        </div>
      )}

      {years && chartEndAt && (
        <YearChart current={years.current} previous={years.previous} endAt={chartEndAt} now={now.toISOString()} />
      )}

      {showCost && soldWithoutCost.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Zonder kostprijs (telt niet mee in inkoopwaarde en resultaat): {soldWithoutCost.map((p) => p.name).join(", ")}
          . Vul de kostprijs in bij Producten.
        </p>
      )}

      {showResult ? (
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Resultaat</CardTitle>
            <p className="text-sm text-muted-foreground">
              Online en kraam samen. De marge is zonder donaties; die tellen pas bij het resultaat mee. Tarieven en
              vaste kosten pas je aan bij Instellingen → Kosten voor het dashboard.
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableBody>
                <ResultLine
                  label="Omzet verkoop"
                  detail="zonder donaties, incl. bezorgkosten"
                  cents={productRevenueCents}
                />
                <ResultLine label="Inkoopwaarde" detail="verkochte stuks × kostprijs" cents={costCents} sign="−" />
                <ResultLine
                  label="Marge"
                  detail={
                    marginPercent === null ? undefined : `${String(marginPercent).replace(".", ",")}% van de omzet`
                  }
                  cents={marginCents}
                  strong
                />
                <ResultLine
                  label="Transactiekosten webshop"
                  detail={`${paidOrderTotals.length} betalingen${feesConfigured ? "" : " · tarief nog niet ingevuld"}`}
                  cents={onlineFeeCents}
                  sign="−"
                />
                {hasStall && (
                  <ResultLine
                    label="Transactiekosten kraam (Tap to Pay)"
                    detail={`${cardSales.length} kaartbetalingen`}
                    cents={stallFeeCents}
                    sign="−"
                  />
                )}
                <ResultLine
                  label="Vaste kosten"
                  detail={fixedCostsCents > 0 ? undefined : "nog niet ingevuld"}
                  cents={fixedCostsCents}
                  sign="−"
                />
                {hasDonations && <ResultLine label="Donaties" cents={donations.cents} sign="+" />}
                <ResultLine label="Resultaat" cents={resultCents} strong />
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : (
        <p className="text-xs text-muted-foreground">
          Resultaat berekenen? Vul bij Producten de kostprijs in en bij Instellingen de Mollie-tarieven en vaste kosten.
        </p>
      )}

      {(!hasTickets || hasMerch) && tableProducts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Verkoop per product</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  {hasStall ? (
                    <>
                      <TableHead className="text-right">Online</TableHead>
                      <TableHead className="text-right">Kraam</TableHead>
                    </>
                  ) : (
                    <TableHead className="text-right">Verkocht</TableHead>
                  )}
                  <TableHead className="text-right">Omzet</TableHead>
                  {showCost && <TableHead className="text-right">Inkoop</TableHead>}
                  {showCost && <TableHead className="text-right">Marge</TableHead>}
                  <TableHead className="text-right">Voorraad webshop</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tableProducts.map((p) => {
                  const row = perProduct.get(p.id);
                  return (
                    <TableRow key={p.id}>
                      <TableCell>
                        {p.name}
                        {!p.isActive && <span className="ml-1 text-xs text-muted-foreground">(inactief)</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{row?.quantity ?? 0}</TableCell>
                      {hasStall && (
                        <TableCell className="text-right tabular-nums">{perStall.get(p.id)?.quantity ?? 0}</TableCell>
                      )}
                      <TableCell className="text-right tabular-nums">{euro(soldCents(p.id))}</TableCell>
                      {showCost && (
                        <TableCell className="text-right tabular-nums">
                          {costFor(p) === null ? "—" : euro(costFor(p)!)}
                        </TableCell>
                      )}
                      {showCost && (
                        <TableCell className="text-right tabular-nums">
                          {costFor(p) === null ? "—" : euro(soldCents(p.id) - costFor(p)!)}
                        </TableCell>
                      )}
                      <TableCell className="text-right tabular-nums">
                        {p.totalStock - p.reservedStock - p.soldStock} / {p.totalStock}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {hasStall && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Betaalmethoden</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Methode</TableHead>
                    <TableHead className="text-right">Aantal</TableHead>
                    <TableHead className="text-right">Bedrag</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell>Online (bestellingen)</TableCell>
                    <TableCell className="text-right tabular-nums">{paidOrderCount}</TableCell>
                    <TableCell className="text-right tabular-nums">{euro(revenueCents)}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Kraam — contant</TableCell>
                    <TableCell className="text-right tabular-nums">{cash.count}</TableCell>
                    <TableCell className="text-right tabular-nums">{euro(cash.cents)}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell>Kraam — kaart</TableCell>
                    <TableCell className="text-right tabular-nums">{card.count}</TableCell>
                    <TableCell className="text-right tabular-nums">{euro(card.cents)}</TableCell>
                  </TableRow>
                  <TableRow>
                    <TableCell className="font-semibold">Totaal</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">
                      {paidOrderCount + cash.count + card.count}
                    </TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{euro(totalRevenueCents)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Kraamverkoop per dag</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Dag</TableHead>
                    <TableHead className="text-right">Verkopen</TableHead>
                    <TableHead className="text-right">Contant</TableHead>
                    <TableHead className="text-right">Kaart</TableHead>
                    <TableHead className="text-right">Totaal</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...perDay]
                    .sort((a, b) => a[1].at - b[1].at)
                    .map(([day, row]) => (
                      <TableRow key={day}>
                        <TableCell>{day}</TableCell>
                        <TableCell className="text-right tabular-nums">{row.count}</TableCell>
                        <TableCell className="text-right tabular-nums">{euro(row.cash)}</TableCell>
                        <TableCell className="text-right tabular-nums">{euro(row.card)}</TableCell>
                        <TableCell className="text-right tabular-nums">{euro(row.cash + row.card)}</TableCell>
                      </TableRow>
                    ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </div>
      )}
      <SalesAnalysis rows={analysisRows} eventName={event.name} />
    </div>
  );
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const user = await requireStaffRole(["ADMIN", "FINANCE", "EDITOR"]);
  const { eventId } = await searchParams;

  if (user.role === "ADMIN" || user.role === "FINANCE") {
    return <SalesDashboard actor={user} eventIdParam={eventId} />;
  }

  return (
    <p className="text-sm text-muted-foreground">
      Ingelogd als {user.email} ({user.role}).
    </p>
  );
}
