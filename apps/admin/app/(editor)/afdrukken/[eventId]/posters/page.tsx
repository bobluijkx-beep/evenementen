import { prisma, priceTierGroup, qrCodeDataUrl, type TierGroupConfig } from "@lions/core";
import { loadPosterCause } from "@/lib/poster-cause";
import { PrintBar } from "../../print-bar";
import { backHref, loadPrintEvent, type PrintSearch } from "../../shared";

export const metadata = { title: "Prijsposters" };
export const dynamic = "force-dynamic";

const euro = (cents: number) => `€${(cents / 100).toFixed(2).replace(".", ",")}`;

interface PosterProduct {
  id: string;
  name: string;
  priceCents: number;
  imageUrl: string | null;
}

interface Poster {
  key: string;
  title: string;
  products: PosterProduct[];
  group: TierGroupConfig | null;
}

/** Totaalprijs voor `quantity` stuks van het (goedkoopste) product van de groep, met de staffelkorting. */
function dealTotal(group: TierGroupConfig, unitPriceCents: number, quantity: number) {
  return priceTierGroup(group, [{ key: "x", quantity, unitPriceCents }]).totalCents;
}

/** Voorbeeldaantallen voor op de poster (bv. 5, 10, 20 bij "elke 5e korting"). */
function exampleQuantities(group: TierGroupConfig): number[] {
  if (group.mode === "TIER_TABLE")
    return [...group.tiers]
      .map((t) => t.quantity)
      .sort((a, b) => a - b)
      .slice(0, 4);
  const n = group.freeEvery ?? 0;
  return n >= 2 ? [n, 2 * n, 4 * n] : [];
}

function discountHeadline(group: TierGroupConfig, unit: string, units: string): string {
  if (group.mode === "EVERY_NTH_DISCOUNT" && group.freeEvery && group.discountCents)
    return `Elke ${group.freeEvery}e ${unit} ${euro(group.discountCents)} korting`;
  if (group.mode === "EVERY_NTH_FREE" && group.freeEvery) return `Elke ${group.freeEvery}e ${unit} gratis`;
  return `Voordeliger met meer ${units}`;
}

/** "Oliebollen" → enkelvoud "oliebol"; "Appelbeignets" → "appelbeignet". */
function unitNames(title: string): { unit: string; units: string } {
  const units = title.toLowerCase();
  const unit = units.endsWith("bollen") ? units.slice(0, -3) : units.endsWith("s") ? units.slice(0, -1) : units;
  return { unit, units };
}

function DiscountBlock({ group, products }: { group: TierGroupConfig; products: PosterProduct[] }) {
  const unitPrice = Math.min(...products.map((p) => p.priceCents));
  const { unit, units } = unitNames(group.name);
  const rows = exampleQuantities(group)
    .map((q) => ({ q, total: dealTotal(group, unitPrice, q), full: q * unitPrice }))
    .filter((r) => r.total < r.full);
  return (
    <div className="rounded-[3cqw] bg-amber-400 px-[4cqw] py-[3cqw] text-neutral-950">
      <p className="text-[3cqw] leading-tight font-black uppercase tracking-[0.3cqw]">Korting</p>
      <p className="text-[5.4cqw] leading-tight font-black">{discountHeadline(group, unit, units)}</p>
      {rows.length > 0 && (
        <div className="mt-[2.5cqw] flex gap-[2.5cqw]">
          {rows.map((r) => (
            <div key={r.q} className="min-w-0 flex-1 rounded-[2cqw] bg-white/85 px-[1.5cqw] py-[1.6cqw] text-center">
              <p className="text-[3.6cqw] leading-tight font-bold">{r.q} stuks</p>
              <p className="text-[5.6cqw] leading-none font-black tabular-nums">{euro(r.total)}</p>
              <p className="mt-[0.6cqw] text-[2.8cqw] leading-tight text-neutral-600 tabular-nums">
                i.p.v. <span className="line-through">{euro(r.full)}</span>
              </p>
            </div>
          ))}
        </div>
      )}
      {products.length > 1 && (
        <p className="mt-[2cqw] text-[3.2cqw] leading-tight font-semibold">
          Mag gemengd: korting over alle {units} samen.
        </p>
      )}
    </div>
  );
}

interface FooterInfo {
  lionsLogoUrl: string | null;
  causeName: string;
  causeLogoUrl: string | null;
  causeQr: string | null;
  causeSite: string;
}

/** Onderaan: het goede doel (logo + QR-code naar de website) en de Lions. */
function Footer({ info }: { info: FooterInfo }) {
  const hasCause = Boolean(info.causeName || info.causeLogoUrl);
  return (
    <div className="mt-auto flex items-center gap-[3cqw] border-t-[0.4cqw] border-neutral-200 pt-[2.5cqw]">
      {hasCause ? (
        <>
          <div className="flex min-w-0 flex-1 items-center gap-[2.5cqw]">
            <p className="w-[17cqw] shrink-0 text-[3cqw] leading-tight font-bold text-blue-800">
              De opbrengst gaat naar
            </p>
            {info.causeLogoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={info.causeLogoUrl} alt={info.causeName} className="h-[14cqw] w-auto min-w-0 object-contain" />
            ) : (
              <p className="text-[4.4cqw] leading-tight font-black">{info.causeName}</p>
            )}
          </div>
          {info.causeQr && (
            <div className="flex flex-col items-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={info.causeQr} alt={`QR-code naar ${info.causeSite}`} className="size-[12cqw]" />
              <p className="text-[1.9cqw] leading-tight text-neutral-600">{info.causeSite}</p>
            </div>
          )}
          {info.lionsLogoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={info.lionsLogoUrl} alt="Lionsclub Voorschoten" className="h-[9cqw] w-auto object-contain" />
          )}
        </>
      ) : (
        <>
          <p className="flex-1 text-[3.2cqw] leading-tight font-bold text-blue-800">
            Opbrengst: 100% voor goede doelen
          </p>
          {info.lionsLogoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={info.lionsLogoUrl} alt="Lionsclub Voorschoten" className="h-[9cqw] w-auto object-contain" />
          )}
        </>
      )}
    </div>
  );
}

function Photo({ p, size }: { p: PosterProduct; size: string }) {
  return p.imageUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={p.imageUrl}
      alt={p.name}
      className="aspect-square rounded-full border-[1cqw] border-white object-cover shadow-lg"
      style={{ width: size }}
    />
  ) : (
    <div className="aspect-square rounded-full bg-neutral-200" style={{ width: size }} />
  );
}

/** Eén productgroep (bv. Oliebollen): grote foto's, prijs per stuk en de korting. */
function GroupPoster({ poster, eventName, footer }: { poster: Poster; eventName: string; footer: FooterInfo }) {
  const size = poster.products.length > 1 ? "22cqw" : "26cqw";
  return (
    <>
      <div className="-mx-[7cqw] -mt-[7cqw] mb-[3.5cqw] bg-blue-800 px-[7cqw] pt-[5cqw] pb-[3.5cqw] text-white">
        <p className="text-[3.2cqw] leading-tight font-semibold uppercase tracking-[0.4cqw] text-amber-300">
          {eventName}
        </p>
        <p className="text-[11cqw] leading-none font-black">{poster.title}</p>
      </div>
      <div className="flex justify-center gap-[6cqw]">
        {poster.products.map((p) => (
          <div key={p.id} className="flex w-[40cqw] flex-col items-center text-center">
            <Photo p={p} size={size} />
            <p className="mt-[1.5cqw] text-[4.4cqw] leading-tight font-bold">{p.name}</p>
            <p className="mt-[0.8cqw] text-[8.5cqw] leading-none font-black text-blue-800 tabular-nums">
              {euro(p.priceCents)}
            </p>
            <p className="text-[3cqw] leading-tight text-neutral-600">per stuk</p>
          </div>
        ))}
      </div>
      {poster.group && (
        <div className="mt-[4cqw]">
          <DiscountBlock group={poster.group} products={poster.products} />
        </div>
      )}
      <Footer info={footer} />
    </>
  );
}

/** Alles op één poster: per product foto, naam en prijs, met de korting per groep. */
function OverviewPoster({ posters, eventName, footer }: { posters: Poster[]; eventName: string; footer: FooterInfo }) {
  return (
    <>
      <div className="-mx-[7cqw] -mt-[7cqw] mb-[4cqw] bg-blue-800 px-[7cqw] pt-[6cqw] pb-[4cqw] text-white">
        <p className="text-[3.2cqw] leading-tight font-semibold uppercase tracking-[0.4cqw] text-amber-300">
          {eventName}
        </p>
        <p className="text-[12.5cqw] leading-none font-black">Prijslijst</p>
      </div>
      <div className="flex flex-col gap-[3.5cqw]">
        {posters.map((g) => {
          const { unit } = unitNames(g.group?.name ?? g.title);
          return (
            <div key={g.key} className="flex flex-col gap-[2cqw]">
              {g.products.map((p) => (
                <div key={p.id} className="flex items-center gap-[4cqw]">
                  <Photo p={p} size="18cqw" />
                  <p className="flex-1 text-[5.2cqw] leading-tight font-bold">{p.name}</p>
                  <p className="text-[8cqw] font-black text-blue-800 tabular-nums">{euro(p.priceCents)}</p>
                </div>
              ))}
              {g.group && (
                <p className="rounded-[2cqw] bg-amber-400 px-[4cqw] py-[1.8cqw] text-[4cqw] leading-tight font-black">
                  {discountHeadline(g.group, unit, g.title.toLowerCase())}
                  {(() => {
                    const unitPrice = Math.min(...g.products.map((p) => p.priceCents));
                    const q = exampleQuantities(g.group!)[0];
                    return q ? (
                      <span className="font-bold">
                        {" "}
                        · {q} voor {euro(dealTotal(g.group!, unitPrice, q))}
                      </span>
                    ) : null;
                  })()}
                </p>
              )}
            </div>
          );
        })}
      </div>
      <Footer info={footer} />
    </>
  );
}

/** Prijsposters voor de kraam: per productgroep één poster plus een overzicht, met live prijzen,
 * staffelkorting en productfoto's. */
export default async function PostersPage({
  params,
  searchParams,
}: {
  params: Promise<{ eventId: string }>;
  searchParams: PrintSearch;
}) {
  const { eventId } = await params;
  const event = await loadPrintEvent(eventId);
  const sp = await searchParams;
  const size = sp.size === "A3" ? "A3" : "A4";
  const [products, groups] = await Promise.all([
    prisma.product.findMany({
      where: { eventId, kind: "MERCHANDISE", isActive: true, availableInStall: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, priceCents: true, imageUrl: true, priceTierGroupId: true },
    }),
    prisma.priceTierGroup.findMany({ where: { eventId }, include: { tiers: true }, orderBy: { createdAt: "asc" } }),
  ]);
  const posters: Poster[] = [];
  for (const g of groups) {
    const members = products.filter((p) => p.priceTierGroupId === g.id);
    if (members.length === 0) continue;
    posters.push({
      key: g.id,
      title: g.name,
      products: members,
      group: {
        id: g.id,
        name: g.name,
        mode: g.mode,
        freeEvery: g.freeEvery,
        discountCents: g.discountCents,
        tiers: g.tiers.map((t) => ({ quantity: t.quantity, totalCents: t.totalCents })),
      },
    });
  }
  for (const p of products.filter((x) => !x.priceTierGroupId || !groups.some((g) => g.id === x.priceTierGroupId)))
    posters.push({ key: p.id, title: p.name, products: [p], group: null });
  const cause = await loadPosterCause(event);
  const footer: FooterInfo = {
    lionsLogoUrl: event.domain ? `https://${event.domain}/brand/lions-voorschoten.png` : null,
    causeName: cause.name,
    causeLogoUrl: cause.logoUrl || null,
    causeQr: cause.url ? await qrCodeDataUrl(cause.url) : null,
    causeSite: cause.url.replace(/^https?:\/\//i, "").replace(/\/$/, ""),
  };
  const pageSize = size === "A3" ? { w: "297mm", h: "420mm" } : { w: "210mm", h: "297mm" };

  return (
    <main className="mx-auto p-6 print:p-0" style={{ maxWidth: pageSize.w }}>
      <style>{`
        @page { size: ${size}; margin: 0; }
        .poster { width: ${pageSize.w}; height: ${pageSize.h}; container-type: inline-size; break-after: page; overflow: hidden; box-sizing: border-box; background: white; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        .poster-inner { height: 100%; box-sizing: border-box; padding: 7cqw 7cqw 5cqw; display: flex; flex-direction: column; }
        @media screen { .poster { border: 1px solid #ddd; margin-bottom: 16px; box-shadow: 0 2px 8px rgb(0 0 0 / .08); } }
      `}</style>
      <PrintBar
        title={`Prijsposters — ${event.name} (${size})`}
        backHref={backHref(event.id)}
        tip={`Zet in het afdrukvenster de marges op "Geen", de schaal op 100% en "Achtergrondafbeeldingen" aan. Elke poster is één ${size}; kies bij "Pagina's" welke je wilt.`}
      />
      {posters.length === 0 && <p className="text-neutral-600">Geen producten voor de kraam.</p>}
      {posters.map((p) => (
        <section key={p.key} className="poster">
          <div className="poster-inner">
            <GroupPoster poster={p} eventName={event.name} footer={footer} />
          </div>
        </section>
      ))}
      {posters.length > 1 && (
        <section className="poster">
          <div className="poster-inner">
            <OverviewPoster posters={posters} eventName={event.name} footer={footer} />
          </div>
        </section>
      )}
    </main>
  );
}
