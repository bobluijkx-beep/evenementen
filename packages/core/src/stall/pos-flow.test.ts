import { describe, expect, it } from "vitest";
import { posPhase, posSafeToLeave, posShouldAutoCancel, POS_AUTO_CANCEL_OPEN_MS } from "./pos-flow";

describe("pinbetaling via de koppeling", () => {
  it("bepaalt wat de kassa toont", () => {
    expect(posPhase("queued", false, 0)).toBe("queued");
    expect(posPhase("creating", false, 0)).toBe("sending");
    expect(posPhase("open", false, 5)).toBe("waiting");
    expect(posPhase("open", false, 20)).toBe("notArriving");
    expect(posPhase("pending", false, 60)).toBe("customerPaying");
    expect(posPhase("authorized", false, 60)).toBe("customerPaying");
    expect(posPhase("paid", true, 0)).toBe("paid");
    expect(posPhase("paid", false, 0)).toBe("paidProblem");
    expect(posPhase("mismatch", false, 0)).toBe("paidProblem");
    for (const s of ["failed", "canceled", "expired", "error"]) expect(posPhase(s, false, 0)).toBe("failed");
  });

  it("laat de betaling alleen los als vaststaat dat er niet betaald is", () => {
    for (const s of ["failed", "canceled", "expired", "error"]) expect(posSafeToLeave(s)).toBe(true);
    for (const s of ["queued", "creating", "open", "pending", "authorized", "paid", "mismatch"])
      expect(posSafeToLeave(s)).toBe(false);
  });

  it("breekt alleen een lang openstaande betaling zelf af", () => {
    const now = new Date("2027-12-31T10:00:00Z");
    const old = new Date(now.getTime() - POS_AUTO_CANCEL_OPEN_MS);
    const fresh = new Date(now.getTime() - 30_000);
    expect(posShouldAutoCancel("open", old, now)).toBe(true);
    expect(posShouldAutoCancel("open", fresh, now)).toBe(false);
    expect(posShouldAutoCancel("pending", old, now)).toBe(false);
    expect(posShouldAutoCancel("authorized", old, now)).toBe(false);
  });
});
