import { describe, expect, it } from "vitest";
import {
  WEB_DRUG_CATALOG,
  COUNTRY_DRUG_CATALOGS,
  VADEMECUM_CATALOG_META,
  buildVademecumReference,
  formatPosologySummary,
  formatSaleConditionLabel,
  hasRecommendation,
  normalizeDrugText,
  searchCountryDrugMatches,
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

  it("measures WEB_DRUG_CATALOG brand coverage denominator without duplicates", () => {
    const withBrands = WEB_DRUG_CATALOG.filter((option) => (option.brandNames?.length ?? 0) > 0);
    const allNormalizedBrands = WEB_DRUG_CATALOG.flatMap((option) =>
      (option.brandNames ?? []).map((brand) => normalizeDrugText(brand)),
    );
    const distinctNormalizedBrands = new Set(allNormalizedBrands);

    expect(WEB_DRUG_CATALOG).toHaveLength(28);
    expect(withBrands).toHaveLength(28);
    expect(allNormalizedBrands).toHaveLength(50);
    expect(distinctNormalizedBrands.size).toBe(50);
    expect(WEB_DRUG_CATALOG.every((option) => option.defaultDosage.trim().length > 0)).toBe(true);
  });

  it("documents QA cases for partial alphabetical brand/generic search and non-total AR coverage", () => {
    const queryDi = searchDrugMatches("di", undefined, 10);
    expect(queryDi.map((match) => match.option.name)).toEqual([
      "Diclofenaco",
      "Dipirona",
      "Amlodipino",
      "Loratadina",
      "Hidroclorotiazida",
    ]);
    expect(queryDi.slice(0, 4).every((match) => match.matchKind === "generic")).toBe(true);
    expect(queryDi[4]).toMatchObject({
      option: { name: "Hidroclorotiazida" },
      matchKind: "brand",
      matchedBrand: "Diurex",
    });

    const queryAmox = searchDrugMatches("amox", undefined, 10);
    expect(queryAmox.map((match) => match.option.name)).toEqual([
      "Amoxicilina",
      "Amoxicilina + Ácido Clavulánico",
    ]);
    expect(queryAmox.every((match) => match.matchKind === "generic")).toBe(true);

    const queryOptam = searchDrugMatches("optam", undefined, 10);
    expect(
      queryOptam.map((match) => ({
        name: match.option.name,
        matchKind: match.matchKind,
        matchedBrand: match.matchedBrand,
      })),
    ).toEqual([
      { name: "Amoxicilina", matchKind: "brand", matchedBrand: "Optamox" },
      {
        name: "Amoxicilina + Ácido Clavulánico",
        matchKind: "brand",
        matchedBrand: "Optamox Duo",
      },
    ]);

    expect(searchDrugMatches("ulco")[0]).toMatchObject({
      option: { name: "Omeprazol" },
      matchKind: "brand",
      matchedBrand: "Ulcozol",
    });
    expect(searchDrugMatches("dioxa")[0]).toMatchObject({
      option: { name: "Diclofenaco" },
      matchKind: "brand",
      matchedBrand: "Dioxaflex",
    });
    expect(searchDrugMatches("ciria")[0]).toMatchObject({
      option: { name: "Ciprofloxacino" },
      matchKind: "brand",
      matchedBrand: "Ciriax",
    });
    expect(searchDrugMatches("LOSARTAN")[0]).toMatchObject({
      option: { name: "Losartán" },
      matchKind: "generic",
    });

    // Honest non-totality proof: AR commercial brands outside the 28-drug UI subset return empty.
    expect(searchDrugMatches("buscapina")).toEqual([]);
    expect(searchDrugMatches("alplax")).toEqual([]);
  });

  it("localizes vademecum search by country (AR vs BR) with sale conditions and structured references", () => {
    expect(COUNTRY_DRUG_CATALOGS.AR).toHaveLength(28);
    expect(COUNTRY_DRUG_CATALOGS.BR).toHaveLength(28);
    expect(VADEMECUM_CATALOG_META.AR.source).toContain("ANMAT");
    expect(VADEMECUM_CATALOG_META.BR.source).toContain("ANVISA");

    expect(searchCountryDrugMatches("tafirol", "AR")[0]?.entry.country).toBe("AR");
    expect(searchCountryDrugMatches("tafirol", "BR")).toEqual([]);
    expect(searchCountryDrugMatches("tylenol", "BR")[0]?.entry.country).toBe("BR");
    expect(searchCountryDrugMatches("tylenol", "AR")).toEqual([]);

    const brClonazepam = searchCountryDrugMatches("clonazepam", "BR")[0];
    expect(brClonazepam?.entry.isControlled).toBe(true);
    expect(formatSaleConditionLabel("controlled_psychotropic", "BR", "pt")).toContain("Lista B1");

    const ref = buildVademecumReference(
      {
        id: "test-custom",
        name: "Medicamento Manipulado",
        dosage: "20 mg",
        frequency: "1x ao dia",
        duration: "30 dias",
        instructions: "",
        isCustomEntry: true,
      },
      "BR",
    );
    expect(ref?.free_text_exception).toBe(true);
    expect(ref?.catalog_item_id).toBeNull();
  });
});
