import { describe, expect, it } from "vitest";
import {
  beaufort,
  findAddressInPage,
  knmiHourStart,
  knmiRange,
  mapKnmiRow,
  nearestStations,
  parseKnmiStations,
  precipitationKind,
} from "./weather";

const HEADER = `# STN         LON(east)   LAT(north)  ALT(m)      NAME
# 209         4.518       52.465      0.00        IJmond
# 210         4.430       52.171      -0.20       VALKENBURG VK
# 215         4.437       52.141      -1.10       Voorschoten
# 260         5.180       52.100      1.90        De Bilt
# YYYYMMDD  : datum (YYYY=jaar;MM=maand;DD=dag)`;

describe("KNMI-weer", () => {
  it("leest de stations en kiest het dichtstbijzijnde (Schoolstraat 140 → Voorschoten 215)", () => {
    const stations = parseKnmiStations(HEADER);
    expect(stations.map((s) => s.code)).toEqual([209, 210, 215, 260]);
    const near = nearestStations({ lat: 52.12522842, lon: 4.44601167 }, stations);
    expect(near[0]!.code).toBe(215);
    expect(near[0]!.name).toBe("Voorschoten");
    expect(near[0]!.distanceKm).toBeCloseTo(1.9, 0);
  });

  it("uurvak 10 op 30-12 = 09:00–10:00 UT = 10:00–11:00 in Nederland (wintertijd)", () => {
    expect(knmiHourStart({ date: "2025-12-30T00:00:00.000Z", hour: 10 }).toISOString()).toBe(
      "2025-12-30T09:00:00.000Z",
    );
    expect(knmiHourStart({ date: "2025-12-30T00:00:00.000Z", hour: 24 }).toISOString()).toBe(
      "2025-12-30T23:00:00.000Z",
    );
  });

  it("aanvraagbereik terug naar uurvakken", () => {
    expect(knmiRange(new Date("2025-12-30T07:00:00Z"), new Date("2025-12-31T23:00:00Z"))).toEqual({
      start: "2025123008",
      end: "2025123124",
    });
  });

  it("Beaufort-grenzen", () => {
    expect(beaufort(0)).toBe(0);
    expect(beaufort(3.0)).toBe(2);
    expect(beaufort(4.0)).toBe(3);
    expect(beaufort(9)).toBe(5);
    expect(beaufort(40)).toBe(12);
  });

  it("soort neerslag", () => {
    expect(precipitationKind({ RH: 0, DR: 0, T: 50 })).toBe("DROOG");
    expect(precipitationKind({ RH: -1, DR: 1, T: 50 })).toBe("DROOG");
    expect(precipitationKind({ RH: 2, DR: 8, T: 60 })).toBe("MOTREGEN");
    expect(precipitationKind({ RH: 15, DR: 3, T: 60 })).toBe("BUIEN");
    expect(precipitationKind({ RH: 15, DR: 10, T: 60 })).toBe("REGEN");
    expect(precipitationKind({ RH: 5, DR: 10, T: 3 })).toBe("SNEEUW");
    expect(precipitationKind({ RH: 5, DR: 10, T: 60, WW: 81 })).toBe("BUIEN");
    expect(precipitationKind({ RH: null })).toBeNull();
  });

  it("zet een KNMI-regel om naar gewone eenheden", () => {
    const w = mapKnmiRow({
      station_code: 215,
      date: "2025-12-30T00:00:00.000Z",
      hour: 11,
      T: 53,
      RH: 0,
      FH: 40,
      DR: 0,
      N: 2,
      SQ: 10,
    });
    expect(w).toEqual({
      hourStart: new Date("2025-12-30T10:00:00Z"),
      temperatureC: 5.3,
      precipitationMm: 0,
      precipitation: "DROOG",
      windBft: 3,
      sunshineMin: 60,
      cloudOctas: 2,
    });
  });

  it("vindt het adres met postcode in de pagina", () => {
    const page = {
      content: [
        { type: "StatsBar", props: { items: [{ label: "Ophalen", value: "Bij de HEMA" }] } },
        { type: "Info", props: { address: "Bij de ingang van de HEMA  Schoolstraat 140, 2251 BK Voorschoten" } },
      ],
    };
    expect(findAddressInPage(page)).toBe("Bij de ingang van de HEMA Schoolstraat 140, 2251 BK Voorschoten");
    expect(findAddressInPage({})).toBeNull();
  });
});
