import { describe, expect, it } from "vitest";
import {
  formatPosologySummary,
  hasRecommendation,
  normalizeDrugText,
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
