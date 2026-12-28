import { describe, expect, it } from "vitest";
import { Q, ceilToPack } from "./rational";
import { computeForecast, momentWarnings, placedFromMoments, shareFromCurve, type ProductActuals } from "./model";
import { collectActuals, countWebUnits, hourlySales, webCurveFromOrders, type OrderLike } from "./data";
import { defaultForecastSettings, normalizeForecastSettings, type ForecastSettings } from "./settings";
import { orderListRows, orderListText, serializeForecast } from "./snapshot";

const MET = "p-met";
const ZONDER = "p-zonder";
const APPEL = "p-appel";

function settings(overrides: Partial<ForecastSettings> = {}): ForecastSettings {
  const base = defaultForecastSettings(
    { startsAt: new Date("2026-12-30T09:00:00Z"), onlineOrdersCloseAt: new Date("2026-12-29T15:00:00Z") },
    [
      { id: MET, name: "Oliebol met krenten" },
      { id: ZONDER, name: "Oliebol zonder krenten" },
      { id: APPEL, name: "Appelbeignet" },
    ],
  );
  return { ...base, ...overrides };
}

// Na sluiting webshop (29-12 16:00), vóór sluiting kraam dag 1 (30-12 16:00).
const ON_DAY1 = new Date("2026-12-30T10:00:00Z");
// Na sluiting kraam dag 1, vóór sluiting kraam dag 2.
const ON_DAY2 = new Date("2026-12-31T08:00:00Z");

const lastYearWeb: Record<string, ProductActuals> = {
  [MET]: { web: 474, stall1: 0, stall2: 0 },
  [ZONDER]: { web: 153, stall1: 0, stall2: 0 },
  [APPEL]: { web: 253, stall1: 0, stall2: 0 },
};

const byId = (result: ReturnType<typeof computeForecast>, id: string) =>
  result.products.find((p) => p.productId === id)!;

describe("rekenen zonder afrondingsfouten", () => {
  it("0,1 + 0,2 is precies 0,3 en afronden gebeurt pas aan het eind", () => {
    expect(Q.parse("0,1")!.add(Q.parse("0.2")!).cmp(Q.parse("0.3")!)).toBe(0);
    expect(Q.parse("1238.4")!.ceil()).toBe(1239);
    expect(Q.int(1239).ceil()).toBe(1239);
    expect(ceilToPack(Q.parse("1238.4")!, 10)).toBe(1240);
    expect(ceilToPack(Q.int(20), 10)).toBe(20);
    expect(ceilToPack(Q.ZERO, 10)).toBe(0);
  });
});

describe("A: web-eindstand gelijk aan vorig jaar, scenario 1,40, nog geen kraamverkoop", () => {
  const result = computeForecast({ now: ON_DAY1, settings: settings(), actuals: lastYearWeb, placed: {} });

  it("levering 30-12 = met 440, zonder 120, appel 200", () => {
    expect(byId(result, MET).delivery1.advice).toBe(440);
    expect(byId(result, ZONDER).delivery1.advice).toBe(120);
    expect(byId(result, APPEL).delivery1.advice).toBe(200);
  });

  it("levering 31-12 inclusief web = met 1239, zonder 359, appel 689", () => {
    expect(byId(result, MET).delivery2.advice.advice).toBe(1239);
    expect(byId(result, ZONDER).delivery2.advice.advice).toBe(359);
    expect(byId(result, APPEL).delivery2.advice.advice).toBe(689);
  });

  it("webbestellingen worden nooit opgehoogd en apart getoond", () => {
    const met = byId(result, MET).delivery2;
    expect(met.advice.web!.value.cmp(Q.int(474))).toBe(0);
    expect(met.advice.web!.kind).toBe("actual");
    expect(met.careful.web!.value.cmp(Q.int(474))).toBe(0);
    expect(met.generous.web!.value.cmp(Q.int(474))).toBe(0);
    // kraam 31-12 = 546 × 1,40 = 764,4 → totaal 1238,4 → 1239
    expect(met.advice.stall.value.cmp(Q.parse("764.4")!)).toBe(0);
  });

  it("de drie scenario's 1,20 / 1,40 / 1,60", () => {
    const met = byId(result, MET).delivery2;
    expect(met.careful.advice).toBe(1130); // 474 + 655,2 → 1129,2 → 1130
    expect(met.generous.advice).toBe(1348); // 474 + 873,6 → 1347,6 → 1348
  });
});

describe("B: als A, maar werkelijke verkoop 'met' op 30-12 is 500", () => {
  const actuals = { ...lastYearWeb, [MET]: { web: 474, stall1: 500, stall2: 0 } };
  const result = computeForecast({ now: ON_DAY2, settings: settings(), actuals, placed: {} });

  it("levering 31-12 'met' = 1289", () => {
    expect(byId(result, MET).stall1.kind).toBe("actual");
    expect(byId(result, MET).delivery2.advice.advice).toBe(1289);
  });

  it("zolang dag 1 loopt telt de voorspelling, niet de verkoop tot nu", () => {
    const during = computeForecast({
      now: ON_DAY1,
      settings: settings(),
      actuals: { ...lastYearWeb, [MET]: { web: 474, stall1: 100, stall2: 0 } },
      placed: {},
    });
    expect(byId(during, MET).stall1.kind).toBe("forecast");
    expect(byId(during, MET).delivery2.advice.advice).toBe(1239);
  });
});

describe("C en D: al besteld", () => {
  const actuals = { ...lastYearWeb, [MET]: { web: 474, stall1: 500, stall2: 0 } };

  it("C: al 1239 'met' besteld, dan situatie B → extra 50", () => {
    const result = computeForecast({ now: ON_DAY2, settings: settings(), actuals, placed: { [MET]: { DAY2: 1239 } } });
    const met = byId(result, MET).delivery2.advice;
    expect(met.placed).toBe(1239);
    expect(met.toOrder).toBe(50);
    expect(met.over).toBe(0);
  });

  it("D: nieuw advies lager dan al besteld → extra 0 plus waarschuwing", () => {
    const result = computeForecast({ now: ON_DAY2, settings: settings(), actuals, placed: { [MET]: { DAY2: 1400 } } });
    const met = byId(result, MET);
    expect(met.delivery2.advice.toOrder).toBe(0);
    expect(met.delivery2.advice.over).toBe(111);
    expect(met.warnings.some((w) => w.includes("meer besteld"))).toBe(true);
  });

  it("extra wordt op de verpakkingseenheid naar boven afgerond", () => {
    const s = settings();
    s.products = s.products.map((p) => (p.productId === MET ? { ...p, packSize: 20 } : p));
    const result = computeForecast({ now: ON_DAY2, settings: s, actuals, placed: { [MET]: { DAY2: 1239 } } });
    expect(byId(result, MET).delivery2.advice.advice).toBe(1300);
    expect(byId(result, MET).delivery2.advice.toOrder).toBe(60); // 49,58 → 60
  });
});

describe("E: geannuleerde en onbetaalde bestellingen tellen niet mee", () => {
  const at = new Date("2026-12-20T10:00:00Z");
  const order = (status: string, quantity: number, isVisible = true): OrderLike => ({
    status,
    isVisible,
    createdAt: at,
    items: [{ productId: MET, quantity }],
  });
  const orders = [
    order("PAID", 10),
    order("PENDING", 100),
    order("CANCELLED", 200),
    order("EXPIRED", 300),
    order("FAILED", 400),
    order("REFUNDED", 500),
    order("PAID", 600, false), // testbestelling (inactief)
    order("PAID", 5),
  ];

  it("alleen betaalde, zichtbare bestellingen", () => {
    expect(countWebUnits(orders)[MET]).toBe(15);
  });

  it("tot en met een peilmoment", () => {
    const later: OrderLike = {
      status: "PAID",
      isVisible: true,
      createdAt: new Date("2026-12-28T10:00:00Z"),
      items: [{ productId: MET, quantity: 7 }],
    };
    expect(countWebUnits([...orders, later], new Date("2026-12-25T00:00:00Z"))[MET]).toBe(15);
    expect(countWebUnits([...orders, later])[MET]).toBe(22);
  });

  it("kraamverkopen per Amsterdamse dag; ongedaan en inactief tellen niet", () => {
    const s = settings();
    const sale = (soldAt: string, quantity: number, extra: { voidedAt?: Date; isVisible?: boolean } = {}) => ({
      soldAt: new Date(soldAt),
      voidedAt: extra.voidedAt ?? null,
      isVisible: extra.isVisible ?? true,
      items: [{ productId: MET, quantity }],
    });
    const actuals = collectActuals(s, orders, [
      sale("2026-12-30T08:00:00Z", 3),
      sale("2026-12-30T22:59:00Z", 2), // 23:59 Amsterdam → nog dag 1
      sale("2026-12-30T23:01:00Z", 4), // 00:01 Amsterdam → dag 2
      sale("2026-12-30T09:00:00Z", 50, { voidedAt: new Date("2026-12-30T09:01:00Z") }),
      sale("2026-12-30T09:00:00Z", 60, { isVisible: false }),
    ]);
    expect(actuals[MET]).toEqual({ web: 15, stall1: 5, stall2: 4 });
  });
});

describe("web-eindstand voor sluiting", () => {
  const before = new Date("2026-12-28T15:00:00Z"); // 24 uur voor sluiting
  const actuals = { [MET]: { web: 300, stall1: 0, stall2: 0 } };

  it("zonder tijdgegevens en zonder percentage: huidige stand als ondergrens met waarschuwing", () => {
    const result = computeForecast({ now: before, settings: settings(), actuals, placed: {} });
    expect(byId(result, MET).web.kind).toBe("lowerBound");
    expect(byId(result, MET).web.value.cmp(Q.int(300))).toBe(0);
    expect(result.warnings.some((w) => w.includes("ondergrens"))).toBe(true);
  });

  it("met '% al binnen': huidige stand ÷ percentage", () => {
    const result = computeForecast({
      now: before,
      settings: settings({ alreadyInPercent: "75" }),
      actuals,
      placed: {},
    });
    expect(byId(result, MET).web.kind).toBe("forecast");
    expect(byId(result, MET).web.value.cmp(Q.int(400))).toBe(0);
  });

  it("met tijdgegevens van vorig jaar: aandeel op hetzelfde aantal uren voor sluiting", () => {
    const curve = [
      { hoursBeforeClose: 0, share: "1" },
      { hoursBeforeClose: 12, share: "0.8" },
      { hoursBeforeClose: 48, share: "0.5" },
    ];
    expect(shareFromCurve(curve, Q.int(24))!.cmp(Q.parse("0.7")!)).toBe(0);
    const result = computeForecast({
      now: before,
      settings: settings({ webCurve: curve, alreadyInPercent: "10" }),
      actuals,
      placed: {},
    });
    // 300 ÷ 0,7 = 428,57… (de curve gaat voor op het percentage)
    expect(byId(result, MET).web.value.cmp(new Q(3000n, 7n))).toBe(0);
  });

  it("verloop van de webverkoop vastleggen voor volgend jaar", () => {
    const close = new Date("2026-12-29T15:00:00Z");
    const o = (iso: string, qty: number): OrderLike => ({
      status: "PAID",
      isVisible: true,
      createdAt: new Date(iso),
      items: [{ productId: MET, quantity: qty }],
    });
    const curve = webCurveFromOrders([o("2026-12-27T15:00:00Z", 25), o("2026-12-29T14:30:00Z", 75)], close, [MET]);
    expect(curve.find((p) => p.hoursBeforeClose === 0)!.share).toBe("1.0000");
    expect(curve.find((p) => p.hoursBeforeClose === 24)!.share).toBe("0.2500");
  });
});

describe("uitverkocht en restant", () => {
  it("uitverkocht op dag 1: rekenen met de geschatte vraag", () => {
    const s = settings();
    s.stallStatus = { [MET]: { DAY1: { soldOutAt: "2026-12-30T12:00:00Z", estimatedDemand: 600 } } };
    const actuals = { ...lastYearWeb, [MET]: { web: 474, stall1: 500, stall2: 0 } };
    const result = computeForecast({ now: ON_DAY2, settings: s, actuals, placed: {} });
    expect(byId(result, MET).stall1Basis.kind).toBe("estimate");
    // 474 + (474 + 600) × 546/914 × 1,4 = 474 + 898,21… → 1373
    expect(byId(result, MET).delivery2.advice.advice).toBe(1373);
  });

  it("uitverkocht zonder schatting: waarschuwing", () => {
    const s = settings();
    s.stallStatus = { [MET]: { DAY1: { soldOutAt: "2026-12-30T12:00:00Z", estimatedDemand: null } } };
    const result = computeForecast({ now: ON_DAY2, settings: s, actuals: lastYearWeb, placed: {} });
    expect(byId(result, MET).warnings.some((w) => w.includes("geschatte vraag"))).toBe(true);
  });

  it("restant dag 1 gaat alleen van de kraamvoorraad dag 2 af, nooit van web", () => {
    const s = settings({ carryOverLeftover: true });
    const actuals = { ...lastYearWeb, [MET]: { web: 474, stall1: 400, stall2: 0 } };
    const result = computeForecast({ now: ON_DAY2, settings: s, actuals, placed: { [MET]: { DAY1: 440 } } });
    const met = byId(result, MET);
    expect(met.leftover1!.value.cmp(Q.int(40))).toBe(0);
    expect(met.delivery2.advice.web!.value.cmp(Q.int(474))).toBe(0);
    const without = computeForecast({ now: ON_DAY2, settings: settings(), actuals, placed: { [MET]: { DAY1: 440 } } });
    expect(byId(without, MET).delivery2.advice.stall.value.sub(met.delivery2.advice.stall.value).cmp(Q.int(40))).toBe(
      0,
    );
  });
});

describe("bestelmomenten", () => {
  it("alleen definitieve momenten met 'Besteld' tellen als besteld", () => {
    const placed = placedFromMoments([
      { delivery: "DAY2", isFinal: true, orderedAt: new Date(), orderedQuantities: { [MET]: 1000 } },
      { delivery: "DAY2", isFinal: true, orderedAt: new Date(), orderedQuantities: { [MET]: 239 } },
      { delivery: "DAY2", isFinal: false, orderedAt: new Date(), orderedQuantities: { [MET]: 5000 } },
      { delivery: "DAY2", isFinal: true, orderedAt: null, orderedQuantities: { [MET]: 7000 } },
      { delivery: "DAY1", isFinal: true, orderedAt: new Date(), orderedQuantities: { [MET]: 440 } },
    ]);
    expect(placed[MET]).toEqual({ DAY2: 1239, DAY1: 440 });
  });

  it("waarschuwing bij een definitieve bestelling voor 31-12 vóór de websluiting", () => {
    const s = settings();
    expect(
      momentWarnings({ scheduledAt: new Date("2026-12-29T10:00:00Z"), delivery: "DAY2", isFinal: true }, s),
    ).toHaveLength(1);
    expect(
      momentWarnings({ scheduledAt: new Date("2026-12-29T10:00:00Z"), delivery: "DAY2", isFinal: false }, s),
    ).toHaveLength(0);
    expect(
      momentWarnings({ scheduledAt: new Date("2026-12-29T16:00:00Z"), delivery: "DAY2", isFinal: true }, s),
    ).toHaveLength(0);
  });
});

describe("verkoop per uur", () => {
  it("telt per Amsterdams uur, web en kraam apart", () => {
    const buckets = hourlySales(
      [
        {
          status: "PAID",
          isVisible: true,
          createdAt: new Date("2026-12-29T08:30:00Z"),
          items: [{ productId: MET, quantity: 3 }],
        },
      ],
      [
        {
          soldAt: new Date("2026-12-30T09:10:00Z"),
          voidedAt: null,
          isVisible: true,
          items: [{ productId: MET, quantity: 2 }],
        },
      ],
    );
    expect(buckets).toEqual([
      { date: "2026-12-29", hour: 9, web: { [MET]: 3 }, stall: {} },
      { date: "2026-12-30", hour: 10, web: {}, stall: { [MET]: 2 } },
    ]);
  });
});

describe("bestellijst uit een momentopname", () => {
  it("rekent 'nu te bestellen' opnieuw uit tegen wat er nu al besteld is", () => {
    const s = settings();
    const actuals = { ...lastYearWeb, [MET]: { web: 474, stall1: 500, stall2: 0 } };
    const result = computeForecast({ now: ON_DAY2, settings: s, actuals, placed: {} });
    const snap = serializeForecast({ asOf: ON_DAY2, settings: s, actuals, placed: {}, result });
    const rows = orderListRows(snap, "DAY2", { placed: { [MET]: { DAY2: 1239 } } });
    const met = rows.find((r) => r.productId === MET)!;
    expect(met.total).toBe(1289);
    expect(met.placed).toBe(1239);
    expect(met.toOrder).toBe(50);
    const text = orderListText({
      title: "Lions",
      deliveryLabel: "31-12",
      rows: [{ label: "Met", quantity: 50 }],
      isExtra: true,
    });
    expect(text).toContain("Extra bovenop de eerdere bestelling");
    expect(text).toContain("- Met: 50");
  });
});

describe("opgeslagen instellingen", () => {
  it("een gedeeltelijk opgeslagen instelling vult de rest aan met de standaardwaarden", () => {
    const defaults = settings();
    const s = normalizeForecastSettings({ alreadyInPercent: "60" }, defaults);
    expect(s.alreadyInPercent).toBe("60");
    expect(s.webCloseAt).toBe(defaults.webCloseAt);
    expect(s.stallDays).toEqual(defaults.stallDays);
    expect(s.products).toEqual(defaults.products);
    const result = computeForecast({
      now: new Date("2026-12-28T15:00:00Z"),
      settings: s,
      actuals: { [MET]: { web: 300, stall1: 0, stall2: 0 } },
      placed: {},
    });
    expect(byId(result, MET).web.value.cmp(Q.int(500))).toBe(0);
  });
});

describe("kraam los van de webverkoop (stallBasis = lastYear)", () => {
  const s = () => settings({ stallBasis: "lastYear" });
  const bigWeb = { [MET]: { web: 737, stall1: 0, stall2: 0 } };

  it("kraam dag 1 = kraam vorig jaar × factor, ongeacht de webverkoop", () => {
    const result = computeForecast({ now: ON_DAY1, settings: s(), actuals: bigWeb, placed: {} });
    expect(byId(result, MET).delivery1.advice).toBe(440);
    // 31-12 = alle web (737) + 546 × 1,40 = 764,4 → 1501,4 → 1502
    expect(byId(result, MET).delivery2.advice.advice).toBe(1502);
    expect(byId(result, MET).delivery2.careful.advice).toBe(737 + 656); // 546 × 1,20 = 655,2
  });

  it("na sluiting dag 1 volgt dag 2 de werkelijke kraamverkoop van dag 1", () => {
    const result = computeForecast({
      now: ON_DAY2,
      settings: s(),
      actuals: { [MET]: { web: 737, stall1: 500, stall2: 0 } },
      placed: {},
    });
    // 500 × 546/440 × 1,40 = 868,636… → 737 + 868,64 = 1605,6 → 1606
    expect(byId(result, MET).delivery2.advice.advice).toBe(1606);
  });

  it("eigen %: 0% = kraam dag 2 gelijk aan vorig jaar, ook negatief of met decimalen", () => {
    const at = (customPercent: string) =>
      byId(computeForecast({ now: ON_DAY1, settings: { ...s(), customPercent }, actuals: bigWeb, placed: {} }), MET)
        .delivery2.custom.advice;
    expect(at("0")).toBe(737 + 546);
    expect(at("10")).toBe(737 + 601); // 546 × 1,10 = 600,6
    expect(at("-10")).toBe(737 + 492); // 546 × 0,90 = 491,4
    expect(at("12.5")).toBe(737 + 615); // 546 × 1,125 = 614,25
  });

  it("eigen % als gekozen scenario: standaard 0%", () => {
    expect(settings().customPercent).toBe("0");
    const result = computeForecast({
      now: ON_DAY1,
      settings: { ...s(), scenario: "custom" },
      actuals: bigWeb,
      placed: {},
    });
    expect(result.scenario).toBe("custom");
    expect(byId(result, MET).delivery2.custom.advice).toBe(737 + 546);
  });

  it("de standaard blijft meegroeien met web (test A ongewijzigd)", () => {
    expect(settings().stallBasis).toBe("web");
  });
});
