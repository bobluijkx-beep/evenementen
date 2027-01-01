import { describe, expect, it } from "vitest";
import {
  DEFAULT_PICKUP_SLOT_CONFIG,
  assignSlots,
  bookableSlots,
  buyerKeys,
  slotLabel,
  slotStarts,
  type PickupSlotConfig,
} from "./slots";

const config: PickupSlotConfig = { ...DEFAULT_PICKUP_SLOT_CONFIG, enabled: true, date: "2026-12-31", capacity: 3 };
const order = (n: number, iso = `2026-12-2${Math.min(n, 8)}T08:00:0${n % 10}Z`) => ({
  id: `o${String(n).padStart(2, "0")}`,
  createdAt: new Date(iso),
});
const label = (d: Date | undefined) => (d ? slotLabel(d, 30).slice(0, 5) : "-");

describe("afhaal-tijdslots", () => {
  it("8 slots van 30 minuten tussen 10:00 en 14:00 (Amsterdamse tijd)", () => {
    const s = slotStarts(config);
    expect(s).toHaveLength(8);
    expect(s[0].toISOString()).toBe("2026-12-31T09:00:00.000Z");
    expect(slotLabel(s[7], 30)).toBe("13:30–14:00");
  });

  it("in volgorde van bestellen, per slot tot de capaciteit", () => {
    const orders = [order(5), order(1), order(2), order(3), order(4)];
    const r = assignSlots({ config, orders, existing: new Map() });
    expect(["o01", "o02", "o03", "o04", "o05"].map((id) => label(r.get(id)))).toEqual([
      "10:00",
      "10:00",
      "10:00",
      "10:30",
      "10:30",
    ]);
  });

  it("bestaande toewijzingen blijven staan en tellen mee", () => {
    const s = slotStarts(config);
    const existing = new Map([
      ["o01", s[0].getTime()],
      ["o02", s[0].getTime()],
      ["o03", s[0].getTime()],
    ]);
    const r = assignSlots({ config, orders: [order(1), order(2), order(3), order(4)], existing });
    expect(r.size).toBe(1);
    expect(label(r.get("o04"))).toBe("10:30");
  });

  it("nieuwe bestellingen (na laterSince) beginnen bij laterFrom", () => {
    const c = { ...config, laterSince: "2026-12-29T00:00:00Z" };
    const r = assignSlots({
      config: c,
      orders: [order(1), { id: "nieuw", createdAt: new Date("2026-12-29T10:00:00Z") }],
      existing: new Map(),
    });
    expect(label(r.get("o01"))).toBe("10:00");
    expect(label(r.get("nieuw"))).toBe("12:00");
  });

  it("alles vol: het minst volle slot (capaciteit is een richtlijn)", () => {
    const c = { ...config, capacity: 1, start: "10:00", end: "11:00" };
    const r = assignSlots({ config: c, orders: [order(1), order(2), order(3)], existing: new Map() });
    expect([...r.values()].map(label)).toEqual(["10:00", "10:30", "10:00"]);
  });

  it("geen geldige datum: geen slots", () => {
    expect(slotStarts({ ...config, date: "" })).toEqual([]);
    expect(assignSlots({ config: { ...config, date: "" }, orders: [order(1)], existing: new Map() }).size).toBe(0);
  });
});

describe("bookableSlots (klant kiest bij afrekenen)", () => {
  const config = {
    ...DEFAULT_PICKUP_SLOT_CONFIG,
    enabled: true,
    mode: "customer" as const,
    date: "2027-12-31",
    start: "10:00",
    end: "12:00",
    minutes: 30,
    capacity: 2,
  };
  const at = (hm: string) => new Date(`2027-12-31T${hm}:00+01:00`);

  it("volle slots en afgelopen slots worden niet aangeboden", () => {
    const taken = new Map([
      [at("10:00").getTime(), 2],
      [at("10:30").getTime(), 1],
    ]);
    const open = bookableSlots(config, taken, at("08:00"));
    expect(open.map((s) => [s.label, s.remaining])).toEqual([
      ["10:30–11:00", 1],
      ["11:00–11:30", 2],
      ["11:30–12:00", 2],
    ]);
    // Om 11:05 is het slot van 10:30 voorbij; dat van 11:00 loopt nog.
    expect(bookableSlots(config, taken, at("11:05")).map((s) => s.label)).toEqual(["11:00–11:30", "11:30–12:00"]);
  });

  it("uit, of slots in volgorde van bestellen = niets te kiezen", () => {
    expect(bookableSlots({ ...config, enabled: false }, new Map(), at("08:00"))).toEqual([]);
    expect(bookableSlots({ ...config, mode: "order" }, new Map(), at("08:00"))).toEqual([]);
  });
});

describe("extra bestelling van dezelfde koper", () => {
  const cfg: PickupSlotConfig = {
    ...DEFAULT_PICKUP_SLOT_CONFIG,
    enabled: true,
    date: "2026-12-31",
    capacity: 1,
    laterFrom: "",
  };
  const o = (id: string, iso: string, buyerEmail: string, buyerPhone: string | null = null) => ({
    id,
    createdAt: new Date(iso),
    buyerEmail,
    buyerPhone,
  });

  it("komt in hetzelfde slot, ook als dat vol is; herkend aan e-mail of telefoon", () => {
    const slots = slotStarts(cfg);
    const orders = [
      o("a", "2026-12-20T10:00:00Z", "Jan@Example.nl", "06 12345678"),
      o("b", "2026-12-21T10:00:00Z", "piet@example.nl"),
      o("c", "2026-12-22T10:00:00Z", "jan@example.nl"),
      o("d", "2026-12-23T10:00:00Z", "ander@example.nl", "+31612345678"),
      o("e", "2026-12-24T10:00:00Z", "nieuw@example.nl"),
    ];
    const got = assignSlots({ config: cfg, orders, existing: new Map() });
    expect(got.get("a")).toEqual(slots[0]);
    expect(got.get("b")).toEqual(slots[1]);
    expect(got.get("c")).toEqual(slots[0]);
    expect(got.get("d")).toEqual(slots[0]);
    expect(got.get("e")).toEqual(slots[2]);
  });

  it("volgt een al vastgelegd slot (bv. zelf gekozen)", () => {
    const slots = slotStarts(cfg);
    const orders = [o("a", "2026-12-20T10:00:00Z", "jan@example.nl"), o("b", "2026-12-21T10:00:00Z", "jan@example.nl")];
    const got = assignSlots({ config: cfg, orders, existing: new Map([["a", slots[3].getTime()]]) });
    expect(got.get("b")).toEqual(slots[3]);
  });

  it("buyerKeys: e-mail zonder hoofdletters, 06 = +316", () => {
    expect(buyerKeys({ buyerEmail: " Jan@X.nl ", buyerPhone: "+31 6 1234 5678" })).toEqual([
      "e:jan@x.nl",
      "p:0612345678",
    ]);
    expect(buyerKeys({ buyerEmail: "", buyerPhone: null })).toEqual([]);
  });
});
