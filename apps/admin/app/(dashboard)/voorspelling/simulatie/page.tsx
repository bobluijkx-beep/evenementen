import Link from "next/link";
import { scenarioName, scenarioPercent, deliveryLabel, loadForecastSettings, prisma } from "@lions/core";
import { requireForecastAccess } from "@/lib/forecast-access";
import { getSelectedEvent } from "@/lib/selected-event";
import { EventTabs } from "@/lib/event-tabs";
import { Simulator, type SimProduct, type SimDay } from "./simulator";

export const dynamic = "force-dynamic";

/** Gemiddelde stukprijs bij de staffel (bv. elk 5e stuk € 0,75 korting): uitgaande van kopers die in
 * veelvouden kopen. Een voorzichtige schatting; op de pagina aan te passen. */
function staffelPrice(
  priceCents: number,
  group: { mode: string; freeEvery: number | null; discountCents: number | null } | null,
): number {
  if (!group?.freeEvery || group.freeEvery < 2) return priceCents;
  if (group.mode === "EVERY_NTH_DISCOUNT" && group.discountCents) {
    return Math.round(priceCents - Math.min(group.discountCents, priceCents) / group.freeEvery);
  }
  if (group.mode === "EVERY_NTH_FREE") return Math.round((priceCents * (group.freeEvery - 1)) / group.freeEvery);
  return priceCents;
}

export default async function SimulationPage({ searchParams }: { searchParams: Promise<{ eventId?: string }> }) {
  const actor = await requireForecastAccess();
  const { eventId } = await searchParams;
  const { events, selected: event } = await getSelectedEvent(actor, eventId);
  if (!event) return <p className="text-sm text-muted-foreground">Er is geen actief evenement.</p>;

  const [settings, products] = await Promise.all([
    loadForecastSettings(event),
    prisma.product.findMany({
      where: { eventId: event.id, kind: { not: "DONATION" } },
      select: {
        id: true,
        priceCents: true,
        costPriceCents: true,
        priceTierGroup: { select: { mode: true, freeEvery: true, discountCents: true } },
      },
    }),
  ]);
  const byId = new Map(products.map((p) => [p.id, p]));
  const factor = (text: string) => Math.round((Number(text) - 1) * 1000) / 10; // "1.40" → 40
  const scenarioLabel = scenarioName(settings, settings.scenario).toLowerCase();

  const simProducts: SimProduct[] = settings.products.map((p) => {
    const row = byId.get(p.productId);
    return {
      id: p.productId,
      label: p.label,
      listPriceCents: row?.priceCents ?? 0,
      priceCents: row ? staffelPrice(row.priceCents, row.priceTierGroup) : 0,
      costCents: row?.costPriceCents ?? 0,
    };
  });
  const days: SimDay[] = [
    {
      key: "DAY1",
      label: deliveryLabel(settings, "DAY1"),
      lines: settings.products.map((p) => ({ productId: p.productId, base: p.prevStall1, up: factor(p.factor1) })),
    },
    {
      key: "DAY2",
      label: deliveryLabel(settings, "DAY2"),
      lines: settings.products.map((p) => ({
        productId: p.productId,
        base: p.prevStall2,
        up: scenarioPercent(settings, p, settings.scenario),
      })),
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <EventTabs events={events} selectedId={event.id} basePath="/voorspelling/simulatie" />
      <div className="flex flex-col gap-1">
        <Link
          href={`/voorspelling?eventId=${event.id}`}
          className="text-sm text-primary underline-offset-4 hover:underline"
        >
          ← Terug naar voorspelling & bakkersbestelling
        </Link>
        <h2 className="text-lg font-semibold">Rekenen met extra inkoop voor de kraam</h2>
        <p className="text-sm text-muted-foreground">
          Webbestellingen zijn vooraf betaald en worden precies besteld: daar zit geen risico in, dus die staan hier
          niet in. Hier speel je met de <b>kraamvoorraad</b>: hoeveel procent meer je inkoopt dan de basis, en welk deel
          daarvan uiteindelijk verkocht wordt. Onderaan zie je wat dat oplevert of kost ten opzichte van inkopen zonder
          verhoging. De basis is de kraamverkoop van vorig jaar; de verhoging staat standaard op de ophoogfactor (
          {scenarioLabel}). Er wordt niets opgeslagen of besteld: je invoer blijft alleen op dit apparaat bewaard.
        </p>
      </div>
      <Simulator storageKey={`forecast-sim:${event.id}`} products={simProducts} days={days} />
    </div>
  );
}
