import { describe, expect, it } from "vitest";
import {
  formatDutchName,
  formatPhone,
  isValidEmail,
  normalizeCustomerPhone,
  normalizeDutchPhone,
  normalizeEmail,
  suggestEmailFix,
} from "./customer-format";

describe("formatDutchName", () => {
  it("voornaam en achternaam met een hoofdletter, tussenvoegsels klein", () => {
    expect(formatDutchName("jan jansen")).toBe("Jan Jansen");
    expect(formatDutchName("  PIET   VAN DER BERG ")).toBe("Piet van der Berg");
    expect(formatDutchName("Piet De Vries")).toBe("Piet de Vries");
    expect(formatDutchName("karin van 't hof")).toBe("Karin van 't Hof");
    expect(formatDutchName("els ter horst")).toBe("Els ter Horst");
  });

  it("tussenvoegsel als eerste woord wel met een hoofdletter", () => {
    expect(formatDutchName("van dijk")).toBe("Van Dijk");
    expect(formatDutchName("de jong")).toBe("De Jong");
  });

  it("dubbele namen, ij, initialen en apostrof", () => {
    expect(formatDutchName("anne-marie de vries-smit")).toBe("Anne-Marie de Vries-Smit");
    expect(formatDutchName("ijsbrand ijzerman")).toBe("IJsbrand IJzerman");
    expect(formatDutchName("j.p. balkenende")).toBe("J.P. Balkenende");
    expect(formatDutchName("sean o'brien")).toBe("Sean O'Brien");
  });

  it("gemengd geschreven blijft staan", () => {
    expect(formatDutchName("Ronald McDonald")).toBe("Ronald McDonald");
  });

  it("straat en plaats", () => {
    expect(formatDutchName("burgemeester de vrieslaan")).toBe("Burgemeester de Vrieslaan");
    expect(formatDutchName("alphen aan den rijn")).toBe("Alphen aan den Rijn");
    expect(formatDutchName("'s-gravenhage")).toBe("'s-Gravenhage");
    expect(formatDutchName("den haag")).toBe("Den Haag");
  });
});

describe("e-mail", () => {
  it("kleine letters, zonder spaties", () => {
    expect(normalizeEmail("  Jan.Jansen@Gmail.COM ")).toBe("jan.jansen@gmail.com");
  });
  it("geldig formaat: iets @ domein met punt", () => {
    expect(isValidEmail("jan@voorbeeld.nl")).toBe(true);
    expect(isValidEmail("Jan@Voorbeeld.NL")).toBe(true);
    expect(isValidEmail("jan@voorbeeld")).toBe(false);
    expect(isValidEmail("jan.voorbeeld.nl")).toBe(false);
    expect(isValidEmail("jan@@voorbeeld.nl")).toBe(false);
    expect(isValidEmail("jan @voorbeeld.nl")).toBe(true); // spatie wordt verwijderd
  });
  it("suggestie bij een tikfout in het domein", () => {
    expect(suggestEmailFix("jan@gmial.com")).toBe("jan@gmail.com");
    expect(suggestEmailFix("jan@hotmail.con")).toBe("jan@hotmail.com");
    expect(suggestEmailFix("jan@ziggo.nll")).toBe("jan@ziggo.nl");
    expect(suggestEmailFix("jan@gmail.com")).toBeNull();
    expect(suggestEmailFix("jan@lionsvoorschoten.nl")).toBeNull();
  });
});

describe("telefoon", () => {
  it("10 cijfers beginnend met 0, zonder streepjes", () => {
    expect(normalizeDutchPhone("06-12 34 56 78")).toBe("0612345678");
    expect(normalizeDutchPhone("+31 6 12345678")).toBe("0612345678");
    expect(normalizeDutchPhone("+31 (0)6 12345678")).toBe("0612345678");
    expect(normalizeDutchPhone("0031612345678")).toBe("0612345678");
    expect(normalizeDutchPhone("071-5123456")).toBe("0715123456");
    expect(normalizeDutchPhone("061234567")).toBeNull();
    expect(normalizeDutchPhone("+32 470 12 34 56")).toBeNull();
    expect(normalizeDutchPhone("")).toBeNull();
  });
  it("buitenlandse nummers met + en landcode mogen ook", () => {
    expect(normalizeCustomerPhone("+32 470 12 34 56")).toBe("+32470123456");
    expect(normalizeCustomerPhone("0049 151 23456789")).toBe("+4915123456789");
    expect(normalizeCustomerPhone("+31 6 12345678")).toBe("0612345678");
    expect(normalizeCustomerPhone("+31 6 1234")).toBeNull();
    expect(normalizeCustomerPhone("12345")).toBeNull();
    expect(normalizeCustomerPhone("0612345")).toBeNull();
  });

  it("tonen met een streepje na het netnummer", () => {
    expect(formatPhone("0612345678")).toBe("06-12345678");
    expect(formatPhone("0715123456")).toBe("071-5123456");
    expect(formatPhone("0252123456")).toBe("0252-123456");
    expect(formatPhone("+31612345678")).toBe("06-12345678");
    expect(formatPhone(null)).toBe("");
    expect(formatPhone("+3247012345")).toBe("+3247012345");
  });
});
