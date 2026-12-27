import { describe, expect, it } from "vitest";
import {
  buildLiveTimeline,
  compareStallDay,
  compareWebUnits,
  cumulativeSeries,
  webUnitsAt,
  type YearTimeline,
} from "./timeline";

const item = (quantity: number, costCents = 84, isDonation = false) => ({ quantity, costCents, isDonation });
const order = (at: string, totalCents: number, items = [item(10)], status = "PAID") => ({
  status,
  isVisible: true,
  createdAt: new Date(at),
  totalCents,
  items,
});

const live = buildLiveTimeline({
  year: 2026,
  closeAt: new Date("2026-12-30T14:00:00Z"),
  orders: [
    order("2026-12-20T10:15:00Z", 1500),
    order("2026-12-20T10:45:00Z", 3000, [item(20), item(1, 0, true)]),
    order("2026-12-28T09:00:00Z", 1500),
    order("2026-12-28T09:30:00Z", 9999, [item(99)], "CANCELLED"),
    order("2025-12-28T09:30:00Z", 1500), // vorig seizoen in hetzelfde evenement
  ],
  sales: [
    {
      soldAt: new Date("2026-12-30T10:10:00Z"),
      voidedAt: null,
      isVisible: true,
      totalCents: 825,
      items: [item(5)],
    },
    {
      soldAt: new Date("2026-12-30T10:20:00Z"),
      voidedAt: new Date("2026-12-30T10:21:00Z"),
      isVisible: true,
      totalCents: 825,
      items: [item(5)],
    },
  ],
  from: new Date("2026-09-01T00:00:00Z"),
});

/** Vorig jaar uit Mollie: alleen bedragen, eindtotaal webstuks bekend. */
const mollie: YearTimeline = {
  year: 2025,
  closeAt: "2025-12-30T14:00:00.000Z",
  source: "Mollie-export",
  webUnitsTotal: 100,
  webCostTotalCents: 8400,
  stallCardOnly: true,
  points: [
    {
      at: "2025-12-20T10:00:00.000Z",
      webCents: 2500,
      webUnits: null,
      webCostCents: null,
      stallCents: 0,
      stallUnits: null,
      stallCostCents: null,
    },
    {
      at: "2025-12-29T10:00:00.000Z",
      webCents: 7500,
      webUnits: null,
      webCostCents: null,
      stallCents: 0,
      stallUnits: null,
      stallCostCents: null,
    },
    {
      at: "2025-12-30T10:00:00.000Z",
      webCents: 0,
      webUnits: null,
      webCostCents: null,
      stallCents: 2000,
      stallUnits: null,
      stallCostCents: null,
    },
  ],
};

describe("verloop per jaar", () => {
  it("telt alleen betaalde bestellingen van dit seizoen per uur; donaties niet in de stuks", () => {
    expect(live.points.map((p) => [p.at, p.webCents, p.webUnits, p.stallCents, p.stallUnits])).toEqual([
      ["2026-12-20T10:00:00.000Z", 4500, 30, 0, 0],
      ["2026-12-28T09:00:00.000Z", 1500, 10, 0, 0],
      ["2026-12-30T10:00:00.000Z", 0, 0, 825, 5],
    ]);
  });

  it("cumulatieve omzet, uitgelijnd op de sluiting", () => {
    const s = cumulativeSeries(mollie, "revenue", "web", new Date("2026-12-30T14:00:00Z"))!;
    expect(s.points.map((p) => [new Date(p.t).toISOString(), p.v])).toEqual([
      ["2026-12-20T11:00:00.000Z", 2500],
      ["2026-12-29T11:00:00.000Z", 10000],
      ["2026-12-30T11:00:00.000Z", 10000],
    ]);
    expect(s.estimated).toBe(false);
  });

  it("stuks en resultaat van vorig jaar worden geschat naar rato van de omzet", () => {
    const units = cumulativeSeries(mollie, "units", "web", new Date("2026-12-30T14:00:00Z"))!;
    expect(units.points.at(-1)!.v).toBe(100);
    expect(units.points[0]!.v).toBe(25);
    expect(units.estimated).toBe(true);
    const result = cumulativeSeries(mollie, "result", "web", new Date("2026-12-30T14:00:00Z"))!;
    expect(result.points.at(-1)!.v).toBe(10000 - 8400);
  });

  it("kraam van vorig jaar: omzet alleen pin (onvolledig), stuks onbekend", () => {
    expect(cumulativeSeries(mollie, "revenue", "stall", new Date("2026-12-30T14:00:00Z"))!.partial).toBe(true);
    expect(cumulativeSeries(mollie, "units", "stall", new Date("2026-12-30T14:00:00Z"))).toBeNull();
  });

  it("webstuks op een moment vóór de sluiting (lopend uur naar rato)", () => {
    // 2 dagen vóór sluiting (28-12 14:00): het uur van 20-12 telt, 29-12 nog niet.
    expect(webUnitsAt(mollie, 48 * 3_600_000)).toEqual({ units: 25, total: 100, estimated: true });
    // 29-12 10:30: halverwege het uur van 29-12 10:00.
    expect(webUnitsAt(mollie, (27 * 60 + 30) * 60_000)!.units).toBe(25 + 38);
  });

  it("stand t.o.v. vorig jaar op hetzelfde moment", () => {
    const c = compareWebUnits(live, mollie, new Date("2026-12-28T14:00:00Z"))!;
    expect(c.nowUnits).toBe(40);
    expect(c.lastYearUnitsThen).toBe(25);
    expect(c.lastYearTotal).toBe(100);
    expect(c.lastYearShareThen).toBe(0.25);
    expect(c.ratio).toBe(1.6);
    expect(c.estimated).toBe(true);
  });
});

describe("kraamdag t.o.v. vorig jaar", () => {
  const pt = (at: string, stallCents: number, stallUnits: number | null) => ({
    at,
    webCents: 0,
    webUnits: 0,
    webCostCents: 0,
    stallCents,
    stallUnits,
    stallCostCents: null,
  });
  // 2025: kraam 30-12 van 10–12 uur NL (09–11 UTC), alleen pin; 31-12 ook wat omzet (telt niet mee).
  const previous: YearTimeline = {
    year: 2025,
    closeAt: "2025-12-30T14:00:00.000Z",
    source: "Mollie-export",
    stallCardOnly: true,
    points: [
      pt("2025-12-30T09:00:00.000Z", 10000, null),
      pt("2025-12-30T10:00:00.000Z", 30000, null),
      pt("2025-12-31T09:00:00.000Z", 50000, null),
    ],
  };
  const current: YearTimeline = {
    year: 2026,
    closeAt: "2026-12-30T14:00:00.000Z",
    source: "live",
    points: [pt("2026-12-30T09:00:00.000Z", 5000, 30), pt("2026-12-31T09:00:00.000Z", 5000, 99)],
  };

  it("telt alleen de stuks van die dag en schat hoe ver vorig jaar toen was", () => {
    const c = compareStallDay({
      current,
      previous,
      date: "2026-12-30",
      lastYear: 2025,
      lastYearTotal: 760,
      now: new Date("2026-12-30T10:30:00.000Z"),
    });
    expect(c.nowUnits).toBe(30);
    // Eerste uur helemaal (100) + half tweede uur (150) van 400 = 62,5%.
    expect(c.lastYearShareThen).toBeCloseTo(0.625);
    expect(c.estimated).toBe(true);
    expect(c.started).toBe(true);
  });

  it("vóór de kraamdag: niets binnen, nog niet begonnen", () => {
    const c = compareStallDay({
      current,
      previous,
      date: "2026-12-31",
      lastYear: 2025,
      lastYearTotal: 1004,
      now: new Date("2026-12-27T12:00:00.000Z"),
    });
    expect(c.nowUnits).toBe(0);
    expect(c.lastYearShareThen).toBe(0);
    expect(c.started).toBe(false);
  });

  it("zonder verloop van vorig jaar is het aandeel onbekend", () => {
    const c = compareStallDay({
      current,
      previous: null,
      date: "2026-12-30",
      lastYear: 2025,
      lastYearTotal: 760,
      now: new Date("2026-12-30T16:00:00.000Z"),
    });
    expect(c.lastYearShareThen).toBeNull();
    expect(c.nowUnits).toBe(30);
  });
});
