import { describe, expect, it } from "vitest";
import {
  formatPosologySummary,
  hasRecommendation,
  normalizeDrugText,
  searchDrugMatches,
  searchDrugSuggestions,
  toggleRecommendation,
} from "./drug-selector-fuzzy";

describe("drug-selector-fuzzy", () => {
  it("normalizes accents and whitespace", () => {
    expect(normalizeDrugText("  Losartán  50 mg ")).toBe("losartan 50 mg");
  });

  it("matches typos, transpositions, and PT/ES aliases", () => {
    expect(searchDrugSuggestions("amoxiclina")[0]?.name).toBe("Amoxicilina");
    expect(searchDrugSuggestions("ibuprofeon")[0]?.name).toBe("Ibuprofeno");
    expect(searchDrugSuggestions("paracetmol")[0]?.name).toBe("Paracetamol");
    expect(searchDrugSuggestions("losartana")[0]?.name).toBe("Losartán");
    expect(searchDrugSuggestions("metamizol")[0]?.name).toBe("Dipirona");
  });

  it("matches partial commercial brands and resolves generic active ingredient first", () => {
    expect(searchDrugMatches("amoxid")[0]).toMatchObject({
      option: { name: "Amoxicilina" },
      matchKind: "brand",
      matchedBrand: "Amoxidal",
    });
    expect(searchDrugMatches("tafi")[0]).toMatchObject({
      option: { name: "Paracetamol" },
      matchKind: "brand",
      matchedBrand: "Tafirol",
    });
    expect(searchDrugMatches("actr")[0]).toMatchObject({
      option: { name: "Ibuprofeno" },
      matchKind: "brand",
      matchedBrand: "Actron",
    });
    expect(searchDrugMatches("lotr")[0]).toMatchObject({
      option: { name: "Enalapril" },
      matchKind: "brand",
      matchedBrand: "Lotrial",
    });
    expect(searchDrugMatches("rivot")[0]).toMatchObject({
      option: { name: "Clonazepam" },
      matchKind: "brand",
      matchedBrand: "Rivotril",
    });
  });

  it("ranks generic active ingredients ahead of brand matches and orders ties alphabetically", () => {
    const matches = searchDrugMatches("lo", undefined, 10);
    const firstBrandIndex = matches.findIndex((match) => match.matchKind === "brand");

    expect(matches[0]?.option.name).toBe("Loratadina");
    expect(matches[1]?.option.name).toBe("Losartán");
    expect(firstBrandIndex).toBeGreaterThan(1);
    expect(matches.slice(0, firstBrandIndex).every((match) => match.matchKind === "generic")).toBe(true);
    expect(matches.slice(firstBrandIndex).map((match) => match.option.name)).toEqual([
      "Enalapril",
      "Omeprazol",
      "Sertralina",
    ]);

    const prefixCe = searchDrugMatches("ce", undefined, 6);
    expect(prefixCe.slice(0, 2).map((match) => match.option.name)).toEqual([
      "Cefalexina",
      "Cetirizina",
    ]);
  });

  it("returns empty list for queries shorter than 2 characters", () => {
    expect(searchDrugSuggestions("")).toEqual([]);
    expect(searchDrugSuggestions("a")).toEqual([]);
  });

  it("toggles recommendations cleanly without duplicating", () => {
    const first = toggleRecommendation("", "Con comidas");
    expect(first).toBe("Con comidas");
    expect(hasRecommendation(first, "con comidas")).toBe(true);

    const both = toggleRecommendation(first, "Evitar alcohol");
    expect(both).toBe("Con comidas · Evitar alcohol");

    const removed = toggleRecommendation(both, "Con comidas");
    expect(removed).toBe("Evitar alcohol");
    expect(hasRecommendation(removed, "Con comidas")).toBe(false);
  });

  it("formats compact posology summary", () => {
    expect(
      formatPosologySummary({
        dosage: "500 mg",
        frequency: "Cada 8 horas",
        duration: "7 días",
        instructions: "Con comidas",
      }),
    ).toBe("500 mg · Cada 8 horas · 7 días · Con comidas");
  });
});
