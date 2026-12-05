import { describe, expect, it } from "vitest";
import { QualityReport } from "../src/lib/pipeline/quality";
import { cleanDate, cleanDomain, cleanInt, cleanIntent, cleanKeyword, cleanNumber, cleanText, cleanUrl } from "../src/lib/pipeline/primitives";

describe("cleanKeyword", () => {
  it("normalise casse, espaces, caractères invisibles et Unicode", () => {
    const q = new QualityReport("t");
    // "é" décomposé (e + accent combinant) + espace insécable + zero-width
    expect(cleanKeyword("  Vélo​   ÉLECTRIQUE  ", q)).toBe("vélo électrique");
    expect(q.fixed.keyword).toBe(1);
  });
  it("rejette les valeurs inexploitables", () => {
    expect(cleanKeyword("")).toBeNull();
    expect(cleanKeyword("   ")).toBeNull();
    expect(cleanKeyword("!!! ---")).toBeNull();
    expect(cleanKeyword(42)).toBeNull();
    expect(cleanKeyword("a".repeat(201))).toBeNull();
  });
});

describe("cleanDomain", () => {
  it("extrait l'hôte et retire www", () => {
    expect(cleanDomain("https://WWW.Decathlon.fr/velos?x=1")).toBe("decathlon.fr");
    expect(cleanDomain("www2.example.com:8080")).toBe("example.com");
    expect(cleanDomain("shop.example.co.uk.")).toBe("shop.example.co.uk");
  });
  it("convertit les IDN et rejette les invalides", () => {
    expect(cleanDomain("café.fr")).toBe("xn--caf-dma.fr");
    expect(cleanDomain("localhost")).toBeNull();
    expect(cleanDomain("pas un domaine")).toBeNull();
    expect(cleanDomain("")).toBeNull();
  });
});

describe("cleanUrl", () => {
  it("retire fragment et tracking, refuse les protocoles non web", () => {
    expect(cleanUrl("https://Ex.com/p?a=1&utm_source=x&gclid=y#top")).toBe("https://ex.com/p?a=1");
    expect(cleanUrl("javascript:alert(1)")).toBeNull();
    expect(cleanUrl("ftp://ex.com/f")).toBeNull();
    expect(cleanUrl("not a url")).toBeNull();
  });
});

describe("nombres", () => {
  it("convertit, borne et écarte les aberrations", () => {
    const q = new QualityReport("t");
    expect(cleanNumber("1,25", { decimals: 2 }, q, "cpc")).toBe(1.25);
    expect(cleanInt(130, { min: 0, max: 100 }, q, "kd")).toBe(100);
    expect(cleanInt(-5, { min: 0 }, q, "vol")).toBe(0);
    expect(cleanNumber(5000, { outlier: 1000 }, q, "cpc")).toBeNull();
    expect(cleanNumber(NaN)).toBeNull();
    expect(cleanNumber(null)).toBeNull();
    expect(cleanInt(12.6)).toBe(13);
    expect(q.fixed["kd.clamped"]).toBe(1);
    expect(q.fixed["cpc.outlier"]).toBe(1);
  });
});

describe("cleanDate", () => {
  it("lit le format DataForSEO et les timestamps", () => {
    expect(cleanDate("2021-03-15 10:20:30 +02:00")).toBe("2021-03-15T08:20:30.000Z");
    expect(cleanDate("2021-03-15 00:00:00 +00:00")).toBe("2021-03-15T00:00:00.000Z");
    expect(cleanDate(1615766400)).toBe("2021-03-15T00:00:00.000Z");
  });
  it("rejette les dates absurdes", () => {
    expect(cleanDate("1970-01-01 00:00:00 +00:00")).toBeNull();
    expect(cleanDate("2999-01-01")).toBeNull();
    expect(cleanDate("n'importe quoi")).toBeNull();
  });
});

describe("texte et intention", () => {
  it("retire le HTML et décode les entités", () => {
    expect(cleanText("<b>Prix</b> &amp; avis &#8211; <em>2026</em>")).toBe("Prix & avis – 2026");
    expect(cleanText("x".repeat(20), 10)).toBe("xxxxxxxxx…");
  });
  it("ne garde que les intentions connues", () => {
    expect(cleanIntent("Commercial")).toBe("commercial");
    expect(cleanIntent("autre")).toBeNull();
  });
});
