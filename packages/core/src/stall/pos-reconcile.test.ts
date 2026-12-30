import { describe, expect, it } from "vitest";
import { bucketPosPayments, euroToCents, type PosPaymentLike } from "./pos-reconcile";

const p = (
  createdAt: string,
  status: string,
  amountCents: number,
  method = "pointofsale",
  refundedCents = 0,
): PosPaymentLike => ({
  createdAt,
  status,
  method,
  amountCents,
  refundedCents,
});

describe("bucketPosPayments", () => {
  it("telt alleen geslaagde kraambetalingen per Nederlandse dag, zonder webshopbetalingen", () => {
    const r = bucketPosPayments(
      [
        p("2026-12-30T09:15:00Z", "paid", 750),
        p("2026-12-30T22:59:00Z", "paid", 1650), // 23:59 NL → 30 dec
        p("2026-12-30T23:01:00Z", "paid", 275), // 00:01 NL → 31 dec
        p("2026-12-30T10:00:00Z", "failed", 500),
        p("2026-12-30T10:05:00Z", "open", 500),
        p("2026-12-30T11:00:00Z", "paid", 9999, "ideal"),
        p("2026-12-28T11:00:00Z", "paid", 100),
      ],
      ["2026-12-30", "2026-12-31"],
    );
    expect(r["2026-12-30"]).toEqual({ paidCents: 2400, paidCount: 2, refundedCents: 0, failedCount: 1, openCount: 1 });
    expect(r["2026-12-31"].paidCents).toBe(275);
  });
  it("trekt terugbetalingen af", () => {
    const r = bucketPosPayments([p("2026-12-30T09:00:00Z", "paid", 1000, "pointofsale", 250)], ["2026-12-30"]);
    expect(r["2026-12-30"].paidCents).toBe(750);
    expect(r["2026-12-30"].refundedCents).toBe(250);
  });
  it("euroToCents", () => {
    expect(euroToCents("16.50")).toBe(1650);
    expect(euroToCents(undefined)).toBe(0);
  });
});
