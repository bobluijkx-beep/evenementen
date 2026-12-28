import { describe, expect, it } from "vitest";
import { mapsRouteLinks, planRoute, type GeoPoint } from "./route";

const start: GeoPoint = { lat: 52.0, lon: 4.0 };
// Vier punten op een rij oostwaarts, door elkaar aangeleverd.
const p = (lon: number): GeoPoint => ({ lat: 52.0, lon });

describe("bezorgroute", () => {
  it("van dichtbij naar ver: oplopend op afstand tot de start", () => {
    const r = planRoute(
      start,
      [
        { item: "c", point: p(4.03) },
        { item: "a", point: p(4.01) },
        { item: "d", point: p(4.04) },
        { item: "b", point: p(4.02) },
      ],
      "nearFar",
    );
    expect(r.stops.map((s) => s.item)).toEqual(["a", "b", "c", "d"]);
    expect(r.stops.map((s) => s.stop)).toEqual([1, 2, 3, 4]);
    expect(r.returnKm).toBeCloseTo(r.stops[3].fromStartKm);
  });

  it("rondje: geen kriskras, en korter dan de volgorde van aanleveren", () => {
    // Vierkant rond de start: de kortste ronde gaat de hoeken één voor één langs.
    const corners = [
      { item: "NO", point: { lat: 52.01, lon: 4.01 } },
      { item: "ZW", point: { lat: 51.99, lon: 3.99 } },
      { item: "NW", point: { lat: 52.01, lon: 3.99 } },
      { item: "ZO", point: { lat: 51.99, lon: 4.01 } },
    ];
    const r = planRoute({ lat: 52.0, lon: 3.98 }, corners, "loop");
    const order = r.stops.map((s) => s.item).join(" ");
    expect(["NW NO ZO ZW", "ZW ZO NO NW"]).toContain(order);
    const asGiven = planRoute({ lat: 52.0, lon: 3.98 }, corners, "nearFar");
    expect(r.totalKm).toBeLessThanOrEqual(asGiven.totalKm + asGiven.returnKm + 1e-9);
  });

  it("adressen zonder coördinaten komen apart", () => {
    const r = planRoute(
      start,
      [
        { item: "x", point: null },
        { item: "a", point: p(4.01) },
      ],
      "loop",
    );
    expect(r.unlocated).toEqual(["x"]);
    expect(r.stops).toHaveLength(1);
    expect(r.totalKm).toBeCloseTo(2 * r.stops[0].legKm);
  });

  it("leeg: geen stops, 0 km", () => {
    const r = planRoute(start, [], "loop");
    expect(r.stops).toEqual([]);
    expect(r.totalKm).toBe(0);
  });

  it("Google Maps-links in stukken die op elkaar aansluiten", () => {
    const stops = Array.from({ length: 12 }, (_, i) => p(4 + (i + 1) / 100));
    const links = mapsRouteLinks(start, stops, { returnToStart: true });
    expect(links.map((l) => [l.from, l.to])).toEqual([
      [1, 10],
      [11, 12],
    ]);
    const second = new URL(links[1].url);
    expect(second.searchParams.get("origin")).toBe("52.000000,4.100000");
    expect(second.searchParams.get("destination")).toBe("52.000000,4.000000"); // terug naar de start
    expect(second.searchParams.get("waypoints")).toBe("52.000000,4.110000|52.000000,4.120000");
  });
});
