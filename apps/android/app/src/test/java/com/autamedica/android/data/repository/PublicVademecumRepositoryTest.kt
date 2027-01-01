package com.autamedica.android.data.repository

import com.google.common.truth.Truth.assertThat
import kotlinx.serialization.json.Json
import org.junit.Assert.assertThrows
import org.junit.Test

class PublicVademecumRepositoryTest {
    private val json = Json { ignoreUnknownKeys = true }
    private val drug = json.decodeFromString<IngredientRow>(
        """
        {
          "id":"DRG-A", "inn_es":"Ácido Alfa", "inn_en":"Alpha", "dcb_pt":"Alfa PT", "synonyms":["Alias"],
          "publication_status":"approved_published", "validation_status":"validated",
          "monograph_status":"validated_monograph", "guardia_adult_dosing":"Ejemplo 2,5 mg cada 8 h.",
          "dosing_source":"Goodman 14e", "as_source":[{"id":"AB"},{"id":"AF"}]
        }
        """,
    )
    private val target = drug.copy(
        id = "DRG-B", name = "Beta", innEn = "Beta", dcbPt = null, synonyms = emptyList(),
        source = null, dosing = null, outgoing = emptyList(),
    )
    private val dataset = json.decodeFromString<InteractionDataset>(
        """
        {
          "dataset_status":"approved_published_only", "total_items":2,
          "denominator":{"published_interactions_live":2},
          "items":[
            {
              "id":"AB", "drug_a":{"id":"DRG-A","name_es":"Ácido Alfa"},
              "target":{"id":"DRG-B","name_es":"Beta","type":"drug"},
              "severity_tier":"contraindicated","clinical_consequence":"Consecuencia de prueba",
              "action_now":"No administrar juntos."
            },
            {
              "id":"AF", "drug_a":{"id":"DRG-A"},
              "target":{"type":"family","id":"FAM-Z","name_es":"Familia Z"},
              "severity_tier":"major_action_required","clinical_consequence":"Otra consecuencia",
              "action_now":"Separar horarios."
            }
          ]
        }
        """,
    )

    @Test
    fun searchIndexesBothEndpointsAndIncludesFamilyOnlyForSource() {
        val catalog = dataset.toCatalog(listOf(drug, target))
        val a = catalog.search("  ACIDO   ALF ").single()
        assertThat(a.interactions.map { it.target }).containsExactly("Beta", "Familia Z").inOrder()
        assertThat(catalog.search("alias").single()).isSameInstanceAs(a)
        assertThat(catalog.search("alfa pt").single()).isSameInstanceAs(a)
        assertThat(catalog.search("beta").single().interactions.single()).isEqualTo(a.interactions.first())
        assertThat(catalog.search("Familia Z")).isEmpty()
        assertThat(catalog.search("Consecuencia")).isEmpty()
    }

    @Test
    fun coverageUsesUniquePublishedMonographsIncludingThoseWithoutInteractions() {
        val trigger = target.copy(id = "T", name = "Sustancia", monograph = "interaction_trigger")
        val extra = target.copy(id = "C", name = "Gamma")
        val catalog = dataset.toCatalog(listOf(drug, target, trigger, extra, drug))
        assertThat(catalog.totalIngredients).isEqualTo(3)
        assertThat(catalog.withDose).isEqualTo(1)
        assertThat(catalog.withoutDose).isEqualTo(2)
        assertThat(catalog.triggers).isEqualTo(1)
        assertThat(catalog.search("gamma").single().interactions).isEmpty()
        assertThat(catalog.search("alpha").single().dose?.text).isEqualTo(drug.dosing)
        assertThat(catalog.search("alpha").single().dose?.source).isEqualTo(drug.source)
    }

    @Test
    fun doseRequiresPublicationValidationSourceAndNumericUnitAndPreservesFullText() {
        listOf(
            drug.copy(publication = "pending_clinical_approval"),
            drug.copy(validation = "extracted_pending_review"),
            drug.copy(monograph = "stub_from_cross_reference"),
            drug.copy(monograph = "interaction_trigger"),
            drug.copy(dosing = null),
            drug.copy(dosing = "Cada 8 h. Ver página 35."),
            drug.copy(dosing = "Pendiente de revisión 10 mg"),
            drug.copy(dosing = "1 mgTexto"),
            drug.copy(source = null),
        ).forEach { assertThat(it.adultDose()).isNull() }

        for (sample in listOf("1 gota", "2 inhalaciones", "0,5 μg/kg", "1–2 comprimidos", "10 UI")) {
            assertThat(drug.copy(dosing = sample).adultDose()?.text).isEqualTo(sample)
        }
    }

    @Test
    fun heldEndpointsAndWithdrawnInteractionIdsAreNeverReturnedEvenIfCached() {
        val held = dataset.toCatalog(listOf(drug, target.copy(publication = "pending_clinical_approval")))
        assertThat(held.search("beta")).isEmpty()
        assertThat(held.search("alpha").single().interactions.map { it.id }).containsExactly("AF")

        val removed = dataset.toCatalog(listOf(drug.copy(outgoing = emptyList()), target))
        assertThat(removed.search("").flatMap { it.interactions }).isEmpty()

        val unvalidated = dataset.toCatalog(listOf(drug.copy(validation = "extracted_pending_review"), target))
        assertThat(unvalidated.search("alpha")).isEmpty()
        assertThat(unvalidated.search("beta").single().interactions).isEmpty()
    }

    @Test
    fun rejectsUnapprovedOrIncompleteDatasetsInsteadOfReportingNoInteractions() {
        listOf(
            dataset.copy(status = "draft"),
            dataset.copy(items = dataset.items.take(1)),
            dataset.copy(items = List(2) { dataset.items.first() }),
            dataset.copy(denominator = InteractionDataset.Denominator(3)),
        ).forEach { invalid ->
            assertThrows(IllegalStateException::class.java) { invalid.toCatalog(listOf(drug, target)) }
        }
    }
}
