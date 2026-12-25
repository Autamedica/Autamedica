package com.autamedica.android.presentation.doctors.prescriptions

import com.autamedica.android.R
import com.autamedica.android.domain.model.CURATED_DRUG_CATALOG
import com.autamedica.android.domain.model.CURATED_DRUG_CATALOG_COVERAGE
import com.autamedica.android.domain.model.ClinicalSeverity
import com.autamedica.android.domain.model.DrugSearchMatchKind
import com.autamedica.android.domain.model.GuardiaPatientContextInput
import com.autamedica.android.domain.model.VademecumCatalogItem
import com.autamedica.android.domain.model.VademecumIngredientSuggestion
import com.google.common.truth.Truth.assertThat
import java.util.Locale
import org.junit.Test

class DoctorDailyUxHelpersTest {

    @Test
    fun `only CONTRAINDICATED and MAJOR cards default to expanded`() {
        assertThat(SafetyAlertKind.CONTRAINDICATED.isDefaultExpandedAlert()).isTrue()
        assertThat(SafetyAlertKind.MAJOR.isDefaultExpandedAlert()).isTrue()
        assertThat(SafetyAlertKind.MODERATE.isDefaultExpandedAlert()).isFalse()
        assertThat(SafetyAlertKind.DUPLICATION.isDefaultExpandedAlert()).isFalse()
        assertThat(SafetyAlertKind.ADR.isDefaultExpandedAlert()).isFalse()
    }

    @Test
    fun `only ADR alerts render as compact single-line rows when collapsed`() {
        assertThat(SafetyAlertKind.ADR.isCompactRowAlert()).isTrue()
        assertThat(SafetyAlertKind.CONTRAINDICATED.isCompactRowAlert()).isFalse()
        assertThat(SafetyAlertKind.MAJOR.isCompactRowAlert()).isFalse()
        assertThat(SafetyAlertKind.MODERATE.isCompactRowAlert()).isFalse()
        assertThat(SafetyAlertKind.DUPLICATION.isCompactRowAlert()).isFalse()
    }

    @Test
    fun `buildClinicalContextSummaryParts returns empty list when no context is configured`() {
        val parts = buildClinicalContextSummaryParts(
            context = GuardiaPatientContextInput(),
            comedicationCount = 0,
            pregnantLabel = "Gestação",
            lactatingLabel = "Lactação",
            hepaticLabel = "Insuf. Hepática",
            egfrFormatter = { "TFG $it" },
            comedCountFormatter = { "$it medicações" },
        )

        assertThat(parts).isEmpty()
    }

    @Test
    fun `buildClinicalContextSummaryParts formats active flags renal clearance and comedications in order`() {
        val parts = buildClinicalContextSummaryParts(
            context = GuardiaPatientContextInput(
                isPregnant = true,
                isLactating = true,
                hepaticChildPugh = "severe",
                egfrMlMin = 42.0,
            ),
            comedicationCount = 2,
            pregnantLabel = "Embarazo",
            lactatingLabel = "Lactancia",
            hepaticLabel = "Insuf. Hepática",
            egfrFormatter = { "TFG $it" },
            comedCountFormatter = { "$it medicaciones" },
        )

        assertThat(parts).containsExactly(
            "Embarazo",
            "Lactancia",
            "Insuf. Hepática",
            "TFG 42",
            "2 medicaciones",
        ).inOrder()
    }

    @Test
    fun `clinicalSeverityLabelRes maps every severity value to a localized resource`() {
        val expected = mapOf(
            ClinicalSeverity.CONTRAINDICATED to R.string.rx_vademecum_severity_contraindicated,
            ClinicalSeverity.HIGH to R.string.rx_vademecum_severity_high,
            ClinicalSeverity.MODERATE to R.string.rx_vademecum_severity_moderate,
            ClinicalSeverity.LOW to R.string.rx_vademecum_severity_low,
            ClinicalSeverity.NONE to R.string.rx_vademecum_severity_none,
        )

        ClinicalSeverity.entries.forEach { severity ->
            assertThat(clinicalSeverityLabelRes(severity)).isEqualTo(expected[severity])
        }
    }

    @Test
    fun `filterDrugSuggestionsFuzzy matches accents typos and transpositions`() {
        val catalog = listOf(
            "Amoxicilina 500 mg",
            "Ibuprofeno 400 mg",
            "Losartán 50 mg",
            "Paracetamol 500 mg",
        )

        assertThat(filterDrugSuggestionsFuzzy("losartan", catalog)).contains("Losartán 50 mg")
        assertThat(filterDrugSuggestionsFuzzy("amoxiclina", catalog).first()).isEqualTo("Amoxicilina 500 mg")
        assertThat(filterDrugSuggestionsFuzzy("ibuprofeon", catalog).first()).isEqualTo("Ibuprofeno 400 mg")
        assertThat(filterDrugSuggestionsFuzzy("paracetmol", catalog).first()).isEqualTo("Paracetamol 500 mg")
    }

    @Test
    fun `suggestTypoCorrectedQuery recovers misspelled drug stem without altering valid queries`() {
        assertThat(suggestTypoCorrectedQuery("amoxiclina")).isEqualTo("Amoxicilina")
        assertThat(suggestTypoCorrectedQuery("ibuprofeon")).isEqualTo("Ibuprofeno")
        assertThat(suggestTypoCorrectedQuery("amoxicilina")).isNull()
        assertThat(suggestTypoCorrectedQuery("ab")).isNull()
    }

    @Test
    fun `toggleRecommendationInInstructions adds removes and detects recommendations cleanly`() {
        val added = toggleRecommendationInInstructions("", "Con comidas")
        assertThat(added).isEqualTo("Con comidas")
        assertThat(hasRecommendationSelected(added, "con comidas")).isTrue()

        val withSecond = toggleRecommendationInInstructions(added, "Con abundante agua")
        assertThat(withSecond).isEqualTo("Con comidas · Con abundante agua")

        val removed = toggleRecommendationInInstructions(withSecond, "Con comidas")
        assertThat(removed).isEqualTo("Con abundante agua")
        assertThat(hasRecommendationSelected(removed, "Con comidas")).isFalse()
    }

    @Test
    fun `formatPosologyPreview joins only non blank segments`() {
        assertThat(
            formatPosologyPreview(
                dosage = "500 mg",
                frequency = "Cada 8 horas",
                duration = "Por 7 días",
                instructions = "Con comidas",
            ),
        ).isEqualTo("500 mg · Cada 8 horas · Por 7 días · Con comidas")

        assertThat(formatPosologyPreview("500 mg", "", "Por 5 días", "")).isEqualTo("500 mg · Por 5 días")
    }

    @Test
    fun `curated drug catalog measures AR brand coverage denominator without duplicates and declares honest non-totality`() {
        val withBrands = CURATED_DRUG_CATALOG.filter { it.brandNames.isNotEmpty() }
        val normalizedBrands = CURATED_DRUG_CATALOG
            .flatMap { it.brandNames }
            .map { normalizeDrugSearchText(it) }

        assertThat(CURATED_DRUG_CATALOG).hasSize(28)
        assertThat(withBrands).hasSize(28)
        assertThat(normalizedBrands).hasSize(50)
        assertThat(normalizedBrands.toSet()).hasSize(50)
        assertThat(CURATED_DRUG_CATALOG.all { it.defaultDosage.isNotBlank() }).isTrue()

        assertThat(CURATED_DRUG_CATALOG_COVERAGE.activeIngredientsCount).isEqualTo(28)
        assertThat(CURATED_DRUG_CATALOG_COVERAGE.activeIngredientsWithBrandsCount).isEqualTo(28)
        assertThat(CURATED_DRUG_CATALOG_COVERAGE.distinctBrandsCount).isEqualTo(50)
        assertThat(CURATED_DRUG_CATALOG_COVERAGE.internalBrandCoveragePercent).isWithin(0.01).of(100.0)
        assertThat(CURATED_DRUG_CATALOG_COVERAGE.regulatoryPresentationsWithProductCodeCount).isEqualTo(0)
        assertThat(CURATED_DRUG_CATALOG_COVERAGE.isLiteralTotalArCoverage).isFalse()
    }

    @Test
    fun `searchDrugMatches ranks generic active ingredients before brand matches with alphabetical tie-breaking`() {
        val queryDi = searchDrugMatches("di", limit = 10)
        assertThat(queryDi.map { it.option.name }).containsExactly(
            "Diclofenaco",
            "Dipirona",
            "Amlodipino",
            "Loratadina",
            "Hidroclorotiazida",
        ).inOrder()
        assertThat(queryDi.take(4).all { it.matchKind == DrugSearchMatchKind.GENERIC }).isTrue()
        assertThat(queryDi[4].matchKind).isEqualTo(DrugSearchMatchKind.BRAND)
        assertThat(queryDi[4].matchedBrand).isEqualTo("Diurex")

        val queryLo = searchDrugMatches("lo", limit = 10)
        val firstBrandIdx = queryLo.indexOfFirst { it.matchKind == DrugSearchMatchKind.BRAND }
        assertThat(queryLo[0].option.name).isEqualTo("Loratadina")
        assertThat(queryLo[1].option.name).isEqualTo("Losartán")
        assertThat(firstBrandIdx).isGreaterThan(1)
        assertThat(queryLo.take(firstBrandIdx).all { it.matchKind == DrugSearchMatchKind.GENERIC }).isTrue()
        assertThat(queryLo.drop(firstBrandIdx).map { it.option.name }).containsExactly(
            "Enalapril",
            "Omeprazol",
            "Sertralina",
        ).inOrder()

        val queryAmox = searchDrugMatches("amox", limit = 10)
        assertThat(queryAmox.map { it.option.name }).containsExactly(
            "Amoxicilina",
            "Amoxicilina + Ácido Clavulánico",
        ).inOrder()
        assertThat(queryAmox.all { it.matchKind == DrugSearchMatchKind.GENERIC }).isTrue()

        val queryCe = searchDrugMatches("ce", limit = 6)
        assertThat(queryCe.take(2).map { it.option.name }).containsExactly(
            "Cefalexina",
            "Cetirizina",
        ).inOrder()

        assertThat(searchDrugMatches("")).isEmpty()
        assertThat(searchDrugMatches("a")).isEmpty()
    }

    @Test
    fun `searchDrugMatches resolves partial AR brands normalizes accents and proves honest non-totality`() {
        val queryOptam = searchDrugMatches("optam", limit = 10)
        assertThat(queryOptam.map { Triple(it.option.name, it.matchKind, it.matchedBrand) }).containsExactly(
            Triple("Amoxicilina", DrugSearchMatchKind.BRAND, "Optamox"),
            Triple("Amoxicilina + Ácido Clavulánico", DrugSearchMatchKind.BRAND, "Optamox Duo"),
        ).inOrder()

        val expectedBrandMappings = listOf(
            "amoxid" to ("Amoxicilina" to "Amoxidal"),
            "tafi" to ("Paracetamol" to "Tafirol"),
            "actr" to ("Ibuprofeno" to "Actron"),
            "lotr" to ("Enalapril" to "Lotrial"),
            "rivot" to ("Clonazepam" to "Rivotril"),
            "ulco" to ("Omeprazol" to "Ulcozol"),
            "dioxa" to ("Diclofenaco" to "Dioxaflex"),
            "ciria" to ("Ciprofloxacino" to "Ciriax"),
        )
        expectedBrandMappings.forEach { (query, expected) ->
            val top = searchDrugMatches(query).first()
            assertThat(top.option.name).isEqualTo(expected.first)
            assertThat(top.matchKind).isEqualTo(DrugSearchMatchKind.BRAND)
            assertThat(top.matchedBrand).isEqualTo(expected.second)
        }

        val losartanUpper = searchDrugMatches("LOSARTAN").first()
        assertThat(losartanUpper.option.name).isEqualTo("Losartán")
        assertThat(losartanUpper.matchKind).isEqualTo(DrugSearchMatchKind.GENERIC)

        // Honest non-totality proof: unmapped AR commercial brands return empty rather than fabricating matches
        assertThat(searchDrugMatches("buscapina")).isEmpty()
        assertThat(searchDrugMatches("alplax")).isEmpty()
    }

    @Test
    fun `rankCatalogItemsFuzzy puts generic listings before commercial brands and orders ties alphabetically`() {
        val input = listOf(
            VademecumCatalogItem("DRG-IBUPIRAC", "Ibupirac 400 mg", activeIngredients = listOf("Ibuprofeno")),
            VademecumCatalogItem("DRG-IBU-600", "Ibuprofeno 600 mg", activeIngredients = listOf("Ibuprofeno")),
            VademecumCatalogItem("DRG-ACTRON", "Actron 400 mg", activeIngredients = listOf("Ibuprofeno")),
            VademecumCatalogItem("DRG-IBU-400", "Ibuprofeno 400 mg", activeIngredients = listOf("Ibuprofeno")),
        )

        val ranked = rankCatalogItemsFuzzy("ibu", input)
        assertThat(ranked.map { it.displayName }).containsExactly(
            "Ibuprofeno 400 mg",
            "Ibuprofeno 600 mg",
            "Actron 400 mg",
            "Ibupirac 400 mg",
        ).inOrder()
    }

    @Test
    fun `rankVademecumIngredientSuggestions puts Furosemida first for fu and excludes salt synonym noise`() {
        val ptBr = Locale.forLanguageTag("pt-BR")
        val rawFromBackend = listOf(
            VademecumIngredientSuggestion(
                id = "DRG-FORMOTEROL",
                innEs = "Formoterol",
                innEn = "Formoterol",
                dcbPt = "Formoterol",
                category = "Agonista beta2 adrenergico de accion prolongada e inicio rapido (LABA)",
            ),
            VademecumIngredientSuggestion(
                id = "DRG-NITROFURANTOINA",
                innEs = "Nitrofurantoína",
                innEn = "Nitrofurantoin",
                dcbPt = "Nitrofurantoína",
                category = "Antiséptico urinario nitrofurano",
            ),
            VademecumIngredientSuggestion(
                id = "DRG-FUROSEMIDA",
                innEs = "Furosemida",
                innEn = "Furosemide",
                dcbPt = "Furosemida",
                category = "Diurético de asa (inhibidor NKCC2)",
            ),
            VademecumIngredientSuggestion(
                id = "DRG-CEFUROXIMA",
                innEs = "Cefuroxima",
                innEn = "Cefuroxime",
                dcbPt = "Cefuroxima",
                category = "Cefalosporina de segunda generación oral",
            ),
        )

        val ranked = rankVademecumIngredientSuggestions("fu", rawFromBackend, locale = ptBr)
        assertThat(ranked.map { it.id }).containsExactly(
            "DRG-FUROSEMIDA",
            "DRG-CEFUROXIMA",
            "DRG-NITROFURANTOINA",
        ).inOrder()
        assertThat(ranked.map { it.id }).doesNotContain("DRG-FORMOTEROL")
    }

    @Test
    fun `rankVademecumIngredientSuggestions handles typos and preserves brand lookup for 3 plus chars`() {
        val ptBr = Locale.forLanguageTag("pt-BR")
        val candidates = listOf(
            VademecumIngredientSuggestion(id = "DRG-FORMOTEROL", innEs = "Formoterol", dcbPt = "Formoterol"),
            VademecumIngredientSuggestion(id = "DRG-FUROSEMIDA", innEs = "Furosemida", dcbPt = "Furosemida"),
            VademecumIngredientSuggestion(id = "DRG-ENALAPRIL", innEs = "Enalapril", dcbPt = "Maleato de enalapril"),
        )

        assertThat(rankVademecumIngredientSuggestions("furocemida", candidates, ptBr).first().id)
            .isEqualTo("DRG-FUROSEMIDA")
        assertThat(rankVademecumIngredientSuggestions("furosmida", candidates, ptBr).first().id)
            .isEqualTo("DRG-FUROSEMIDA")
        assertThat(rankVademecumIngredientSuggestions("fuorsemida", candidates, ptBr).first().id)
            .isEqualTo("DRG-FUROSEMIDA")
        assertThat(rankVademecumIngredientSuggestions("enlapril", candidates, ptBr).first().id)
            .isEqualTo("DRG-ENALAPRIL")

        // Brand / synonym match returned by backend for >= 3 char query stays available
        val lasixResult = listOf(
            VademecumIngredientSuggestion(id = "DRG-FUROSEMIDA", innEs = "Furosemida", dcbPt = "Furosemida"),
        )
        assertThat(rankVademecumIngredientSuggestions("lasix", lasixResult, ptBr).map { it.id })
            .containsExactly("DRG-FUROSEMIDA")

        // Orthographic typo helper recovers Furosemida stem
        assertThat(suggestTypoCorrectedQuery("furocemida")).isEqualTo("Furosemida")
        assertThat(suggestTypoCorrectedQuery("furosmida")).isEqualTo("Furosemida")
    }
}
