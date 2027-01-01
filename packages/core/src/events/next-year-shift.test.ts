import { describe, expect, it } from "vitest";
import { amsterdamYear, nextName, nextSlug, shiftJson, shiftText, shiftYear } from "./next-year-shift";

describe("Zet volgend jaar klaar: datums en id's", () => {
  it("jaar in Nederlandse tijd", () => {
    expect(amsterdamYear(new Date("2026-12-31T22:30:00Z"))).toBe(2026);
    expect(amsterdamYear(new Date("2026-12-31T23:30:00Z"))).toBe(2027);
  });

  it("moment een jaar later", () => {
    expect(shiftYear(new Date("2026-12-30T09:00:00.000Z")).toISOString()).toBe("2027-12-30T09:00:00.000Z");
    expect(shiftYear(null)).toBeNull();
  });

  it("datums in tekst een jaar later, losse jaartallen niet", () => {
    expect(shiftText('{"date":"2026-12-30","at":"2026-12-30T14:00:00.000Z"}')).toBe(
      '{"date":"2027-12-30","at":"2027-12-30T14:00:00.000Z"}',
    );
    expect(shiftText("Sinds 1926, editie 2026")).toBe("Sinds 1926, editie 2026");
    expect(shiftText("2028-02-29")).toBe("2029-03-01");
  });

  it("id's vervangen door die van de kopie", () => {
    const ids = new Map([["cmoud111", "cmnieuw222"]]);
    expect(shiftJson({ products: [{ productId: "cmoud111" }], days: ["2026-12-31"] }, ids)).toEqual({
      products: [{ productId: "cmnieuw222" }],
      days: ["2027-12-31"],
    });
    expect(shiftJson(null)).toBeNull();
  });

  it("webadressen (foto's) blijven ongewijzigd, ook met een id of datum erin", () => {
    const ids = new Map([["cmoud111", "cmnieuw222"]]);
    const url = "https://x.supabase.co/storage/v1/object/public/event-images/cmoud111/pagina-2026-12-30.jpg";
    expect(shiftJson({ image: url, eventId: "cmoud111", html: `<img src="${url}">` }, ids)).toEqual({
      image: url,
      eventId: "cmnieuw222",
      html: `<img src="${url}">`,
    });
  });

  it("slug en naam met het nieuwe jaar", () => {
    expect(nextSlug("oliebol", 2027)).toBe("oliebol-2027");
    expect(nextSlug("oliebol-2027", 2028)).toBe("oliebol-2028");
    expect(nextName("Oliebollenverkoop", 2027)).toBe("Oliebollenverkoop");
    expect(nextName("Oliebollen 2026", 2027)).toBe("Oliebollen 2027");
  });
});
