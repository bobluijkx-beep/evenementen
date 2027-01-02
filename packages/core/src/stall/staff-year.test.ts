import { describe, expect, it } from "vitest";
import { pickStaffForYear, staffYearProblem } from "./staff-year";

const s = (iso: string, id: string) => ({ id, event: { startsAt: new Date(iso) } });
const chain = [s("2026-12-30T08:00:00Z", "2026"), s("2027-12-30T08:00:00Z", "2027"), s("2028-12-30T08:00:00Z", "2028")];

describe("verkoper van het goede jaar", () => {
  it("kiest het evenement van het kalenderjaar, ook als een later jaar al klaarstaat", () => {
    expect(pickStaffForYear(chain, 2027)?.id).toBe("2027");
    expect(pickStaffForYear(chain, 2026)?.id).toBe("2026");
  });
  it("valt terug op het laatste eerdere jaar als het jaar nog niet is klaargezet", () => {
    expect(pickStaffForYear(chain.slice(0, 2), 2028)?.id).toBe("2027");
    expect(pickStaffForYear([], 2027)).toBeNull();
  });
  it("een evenement op 31 december om 23:30 hoort bij dat jaar", () => {
    const late = s("2026-12-31T22:30:00Z", "oud");
    expect(pickStaffForYear([late], 2026)?.id).toBe("oud");
  });
  it("legt niets vast op een ander jaar", () => {
    expect(staffYearProblem(chain[0], new Date("2026-12-31T22:59:00Z"))).toBeNull();
    expect(staffYearProblem(chain[0], new Date("2027-01-02T10:00:00Z"))).toMatch(/2027 klaar/);
    expect(staffYearProblem(chain[2], new Date("2027-06-01T10:00:00Z"))).toMatch(/van 2028/);
  });
});
